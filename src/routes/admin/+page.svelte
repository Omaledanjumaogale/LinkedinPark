<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/stores';
	import Logo from '$lib/components/Logo.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';
	import WorkspaceModeSwitch from '$lib/components/WorkspaceModeSwitch.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let email = $state('');
	let password = $state('');
	let signingIn = $state(false);
	const formError = $derived(($page.form as { message?: string } | null)?.message ?? '');

	type Workspace = { id?: string; name?: string; plan?: string; planStatus?: string; ownerEmail?: string; posts?: number; published?: number; onboarded?: boolean; lastSeen?: number };
	type Audit = { actor?: string; action?: string; detail?: string; at?: number };
	type Commission = { id?: string; sponsorEmail?: string; buyerEmail?: string; grossKobo?: number; commissionKobo?: number; percent?: number; status?: string; createdAt?: number };
	const workspaces = $derived((data.workspaces ?? []) as Workspace[]);
	const audits = $derived((data.audits ?? []) as Audit[]);
	const commissions = $derived((data.commissions ?? []) as Commission[]);
	const users = $derived((data.users ?? []) as UserRow[]);
	const stats = $derived(data.stats ?? { accounts: 0, admins: 0, workspaces: 0, onboarded: 0, posts: 0, published: 0 });
	const naira = (kobo = 0) => '₦' + Math.round(kobo / 100).toLocaleString('en-NG');
	const statLabel = (key: string) =>
		key
			.replace(/([A-Z])/g, ' $1')
			.replace(/Naira/gi, ' (₦)')
			.trim();
	const statValue = (key: string, value: unknown) =>
		key.toLowerCase().includes('naira') ? '₦' + Number(value ?? 0).toLocaleString('en-NG') : Number(value ?? 0).toLocaleString('en-NG');

	// Live user-state management — grant / extend / revoke Full Access and
	// reset workspace snapshots, straight from the console.
	type UserRow = { id?: string; email?: string; name?: string; role?: string; provider?: string; referralCode?: string; referredByCode?: string | null; planStatus?: string; lastLoginAt?: number; createdAt?: number; entitlement?: { status: string; expiresAt: number; renewals: number; paymentId: string } | null; workspaceName?: string | null; hasWorkspaceState?: boolean };
	let liveUsers = $state<UserRow[]>([]);
	let usersBusy = $state('');
	let usersError = $state('');

	async function loadUsers() {
		usersError = '';
		try {
			const response = await fetch('/api/admin/users', { credentials: 'same-origin' });
			const data = (await response.json().catch(() => ({}))) as { ok?: boolean; users?: UserRow[]; error?: string };
			if (!response.ok || !data.ok) {
				usersError = data.error ?? `Could not load users (HTTP ${response.status})`;
				return;
			}
			liveUsers = data.users ?? [];
		} catch (error) {
			usersError = String(error).slice(0, 140);
		}
	}

	async function userAction(userId: string | undefined, action: 'grant' | 'revoke' | 'resetWorkspace', days?: number) {
		if (!userId) return;
		usersBusy = `${userId}:${action}`;
		usersError = '';
		try {
			const response = await fetch('/api/admin/users', {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				credentials: 'same-origin',
				body: JSON.stringify({ userId, action, days })
			});
			const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
			if (!response.ok || !data.ok) usersError = data.error ?? `Action failed (HTTP ${response.status})`;
		} catch (error) {
			usersError = String(error).slice(0, 140);
		}
		usersBusy = '';
		void loadUsers();
	}

	// Model Hub (§28.4) — registry, health, routing preview and controls.
	type ModelRow = {
		id: string; provider: string; label: string; apiModel: string; status: string;
		pinned: boolean; capabilities: string[]; credentialRef: string;
		health: { lastLatencyMs: number | null; lastCheckAt: number | null; consecutiveFailures: number; circuitOpenUntil: number };
		usage: { calls: number; failures: number; latencyTotalMs: number; lastUsedAt: number };
	};
	type Hub = { policyVersion: string; durableStore: boolean; models: ModelRow[] };
	let hub = $state<Hub | null>(null);
	let hubError = $state('');
	let hubBusy = $state('');

	async function loadHub() {
		hubError = '';
		try {
			const response = await fetch('/api/admin/models', { headers: { accept: 'application/json' } });
			const data = (await response.json()) as Partial<Hub> & { ok?: boolean; error?: string };
			if (!data.ok) hubError = data.error ?? 'Model Hub unavailable';
			else hub = { policyVersion: data.policyVersion ?? 'routing-v1', durableStore: Boolean(data.durableStore), models: (data.models ?? []) as ModelRow[] };
		} catch (error) {
			hubError = String(error).slice(0, 120);
		}
	}

	async function modelAction(id: string, action: 'enable' | 'disable' | 'pin' | 'unpin') {
		hubBusy = `${id}:${action}`;
		try {
			const response = await fetch('/api/admin/models', {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ id, action })
			});
			if (!response.ok) hubError = `Action failed (HTTP ${response.status})`;
		} catch (error) {
			hubError = String(error).slice(0, 120);
		}
		hubBusy = '';
		void loadHub();
	}

	// Integration truth table — every flag comes from the live deployment.
	type Integrations = {
		checkedAt: number;
		deployment: { branch: string | null; commit: string | null; url: string | null; environment: string };
		store: { r2: boolean; authoritative: string };
		convex: { configured: boolean; host: string | null; health: boolean; disabled: boolean; error: string | null; outbox: { queued: number; oldest: number | null } };
		hub: { url: string; configured: boolean; channel: string; pendingInstructions: number; latest: { title: string; status: string; receivedAt: number } | null };
		gurubot: { configured: boolean; endpointHost: string | null; agentId: string; workspaceId: string | null; missing: string[]; inbound: { configured: boolean }; lastHandoff: { at: number; ok: boolean; status: number | null; error: string | null } | null };
		linkedin: { composioConfigured: boolean; webhookConfigured: boolean; cronConfigured: boolean; apiVersion: string };
		payments: { webhookConfigured: boolean; commissionPercent: number; centralWalletConfigured: boolean; centralIdentityConfigured: boolean };
		auth: { google: boolean; github: boolean; sessionSecretConfigured: boolean; superAdminConfigured: boolean };
	};
	let integrations = $state<Integrations | null>(null);
	let integrationsError = $state('');
	let integrationsBusy = $state(false);
	let handoffBrief = $state('');
	let handoffMessage = $state('');

	async function loadIntegrations() {
		integrationsBusy = true;
		integrationsError = '';
		try {
			const response = await fetch('/api/admin/integrations', { headers: { accept: 'application/json' } });
			const payload = (await response.json().catch(() => ({}))) as Integrations & { ok?: boolean; error?: string };
			if (!response.ok || !payload.ok) integrationsError = payload.error ?? `Integration status failed (HTTP ${response.status})`;
			else integrations = payload;
		} catch (error) {
			integrationsError = String(error).slice(0, 140);
		} finally {
			integrationsBusy = false;
		}
	}

	async function sendHandoff() {
		if (!handoffBrief.trim()) return;
		integrationsBusy = true;
		handoffMessage = '';
		try {
			const response = await fetch('/api/gurubot/handoff', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ brief: handoffBrief.trim(), context: { source: 'admin-console', workspace: data.adminEmail } })
			});
			const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; briefId?: string; status?: number | null };
			handoffMessage = payload.ok
				? `Handoff accepted · ${payload.briefId ?? 'brief'} · HTTP ${payload.status ?? 202}`
				: payload.error ?? `Handoff failed (HTTP ${response.status})`;
			if (payload.ok) handoffBrief = '';
			void loadIntegrations();
		} catch (error) {
			handoffMessage = String(error).slice(0, 140);
		} finally {
			integrationsBusy = false;
		}
	}

	const integrationRows = $derived.by(() => {
		const i = integrations;
		if (!i) return [];
		return [
			{ label: 'R2 data plane', ok: i.store.r2, detail: i.store.r2 ? 'Authoritative store bound · snapshots, sessions, ledger' : 'Binding linkedinpark_state missing — memory fallback only' },
			{
				label: 'Convex mirror',
				ok: i.convex.health,
				detail: i.convex.configured
					? `${i.convex.host ?? 'deployment'} · ${i.convex.health ? 'reachable' : i.convex.disabled ? 'plan-disabled' : i.convex.error ?? 'unreachable'} · outbox ${i.convex.outbox.queued}`
					: 'PUBLIC_CONVEX_URL not set'
			},
			{
				label: 'E-WIN central hub',
				ok: i.hub.configured,
				detail: i.hub.configured ? `${i.hub.pendingInstructions} instruction(s) awaiting review · ${i.hub.channel}` : `Intake disabled — set HUB_INSTRUCTION_SECRET · ${i.hub.channel} reports configured:false`
			},
			{
				label: 'GuruBot agent OS',
				ok: i.gurubot.configured,
				detail: i.gurubot.configured ? `Outbound handoff → ${i.gurubot.endpointHost} · agent ${i.gurubot.agentId}` : `Not configured — missing ${i.gurubot.missing.join(', ')}`
			},
			{ label: 'LinkedIn publishing', ok: i.linkedin.composioConfigured, detail: i.linkedin.composioConfigured ? `Composio · API ${i.linkedin.apiVersion} · webhook ${i.linkedin.webhookConfigured ? 'on' : 'off'}` : 'COMPOSIO_API_KEY / auth config not set' },
			{ label: 'Payments & affiliate', ok: i.payments.webhookConfigured, detail: `${i.payments.commissionPercent}% commission · webhook ${i.payments.webhookConfigured ? 'on' : 'off'} · central wallet ${i.payments.centralWalletConfigured ? 'linked' : 'off'}` },
			{ label: 'Auth providers', ok: i.auth.google || i.auth.github, detail: `Google ${i.auth.google ? 'on' : 'off'} · GitHub ${i.auth.github ? 'on' : 'off'} · session secret ${i.auth.sessionSecretConfigured ? 'set' : 'fallback'}` },
			{ label: 'Deployment', ok: true, detail: `${i.deployment.environment} · ${i.deployment.branch ?? 'local'} · ${i.deployment.commit ?? 'no commit'}` }
		];
	});

	// Reload the hub whenever the console transitions to authenticated — the
	// first fetch (pre-sign-in) is expected to be unauthorized.
	$effect(() => {
		if (data.authed) {
			void loadHub();
			void loadUsers();
			void loadIntegrations();
		}
	});
	$effect(() => {
		if (!email && data.adminEmail) email = data.adminEmail;
	});
</script>

<svelte:head><title>Super Admin · LinkedinPark</title></svelte:head>

<div class="min-h-screen bg-canvas">
	<header class="mx-auto flex min-h-[64px] max-w-[1100px] flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
		<a href="/" class="flex min-w-0 items-center gap-2.5">
			<Logo size={30} />
			<span class="chip chip-rose !py-0.5 text-[9px]">Super admin</span>
		</a>
		<div class="flex flex-wrap items-center justify-end gap-1.5">
			{#if data.authed}
				<WorkspaceModeSwitch mode="admin" />
			{/if}
			<ThemeToggle />
			{#if data.authed}
				<form action="?/signout" method="POST" use:enhance>
					<button class="btn btn-ghost btn-sm"><Icon name="logout" size={13} /> Sign out</button>
				</form>
			{:else}
				<a href="/login" class="btn btn-ghost btn-sm">Sign in</a>
			{/if}
		</div>
	</header>

	<main class="mx-auto max-w-[1100px] px-5 pb-16">
		{#if !data.configured}
			<div class="card mt-8 p-6">
				<h1 class="text-[20px] font-semibold">Console not configured</h1>
				<p class="mt-2 text-[12.5px] leading-relaxed text-muted">
					Set SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD and ADMIN_SESSION_SECRET on the deployment to enable the super-admin console.
				</p>
			</div>
		{:else if !data.authed}
			<div class="mt-12 flex justify-center">
				<div class="card-raised w-full max-w-sm p-6">
					<div class="flex items-center gap-2 text-rose"><Icon name="lock" size={16} /><h1 class="text-[18px] font-semibold">Super admin sign-in</h1></div>
					<p class="mt-2 text-[11.5px] leading-relaxed text-muted">Restricted console for {data.adminName}. Only the configured super-admin identity can enter.</p>
					<form class="mt-6 space-y-4" method="POST" action="?/signin" use:enhance={() => { signingIn = true; return async ({ update }: { update: () => Promise<void> }) => { signingIn = false; await update(); }; }}>
						<label class="block"><span class="label">Super admin email</span><input class="input" type="email" name="email" bind:value={email} autocomplete="username" /></label>
						<label class="block"><span class="label">Password</span><input class="input" type="password" name="password" bind:value={password} autocomplete="current-password" /></label>
						{#if formError}<p class="rounded-lg border border-rose/25 bg-rose/8 px-3 py-2 text-[10.5px] text-rose" role="alert">{formError}</p>{/if}
						<button class="btn btn-primary w-full" type="submit" disabled={signingIn}>
							{signingIn ? 'Verifying…' : 'Enter console'}
						</button>
					</form>
					<p class="mt-3 text-center font-mono text-[8.5px] uppercase tracking-wider text-faint">HMAC-signed session · no third-party dependency</p>
				</div>
			</div>
		{:else}
			<div class="mt-6">
				<div class="flex flex-wrap items-center gap-2">
					<h1 class="text-[22px] font-semibold tracking-[-0.03em] sm:text-[26px]">Ecosystem control plane</h1>
					<span class="chip chip-rose !py-0.5 text-[8.5px]">unlimited publishing</span>
				</div>
				<p class="mt-1.5 text-[12.5px] text-muted">{data.adminName}{#if data.adminTitle} — {data.adminTitle}{/if} · live accounts, workspaces and audit trail from the R2 control plane.</p>

				<div class="mt-6 grid gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
					{#each Object.entries(stats) as [key, value]}
						<div class="card p-4">
							<div class="font-mono text-[8.5px] uppercase tracking-[0.12em] text-faint">{statLabel(key)}</div>
							<div class="stat-number mt-1.5 text-[24px]">{statValue(key, value)}</div>
						</div>
					{/each}
				</div>

				<div class="mt-4 grid gap-3 lg:grid-cols-[1.1fr_.9fr]">
					<section class="card overflow-hidden">
						<div class="flex items-center justify-between border-b border-line px-4 py-3">
							<span class="text-[12.5px] font-semibold">Workspaces</span>
							<span class="chip !py-0.5 text-[8.5px]">{workspaces.length}</span>
						</div>
						<div class="divide-y divide-line">
							{#each workspaces.slice(0, 12) as workspace}
								<div class="flex flex-wrap items-center gap-2 px-4 py-2.5 sm:flex-nowrap sm:gap-3">
									<span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-mint/10 font-display text-[10px] font-semibold text-mint">{(workspace.name ?? '?').slice(0, 1)}</span>
									<div class="min-w-0 flex-1">
										<div class="truncate text-[11px] font-medium">{workspace.name ?? '—'}</div>
										<div class="truncate font-mono text-[9px] text-faint">{workspace.ownerEmail ?? ''}</div>
									</div>
									<span class="chip !py-0 text-[8px]" class:chip-mint={workspace.onboarded} class:chip-amber={!workspace.onboarded}>{workspace.onboarded ? 'ready' : 'setup'}</span>
									<span class="font-mono text-[9px] text-faint">{workspace.posts ?? 0}p · {workspace.published ?? 0} live</span>
								</div>
							{:else}
								<div class="px-4 py-8 text-center text-[11px] text-faint">No workspaces registered yet. Open the app once to seed the first workspace.</div>
							{/each}
						</div>
					</section>

					<section class="card overflow-hidden">
						<div class="flex items-center justify-between border-b border-line px-4 py-3">
							<span class="text-[12.5px] font-semibold">Audit trail</span>
							<a href="/api/health" class="font-mono text-[9px] text-mint hover:underline">/api/health</a>
						</div>
						<div class="divide-y divide-line">
							{#each audits.slice(0, 12) as entry}
								<div class="px-4 py-2.5">
									<div class="flex items-center justify-between gap-2">
										<span class="truncate text-[10.5px] font-medium">{entry.actor ?? 'system'}</span>
										<span class="font-mono text-[8px] text-faint">{entry.at ? new Date(entry.at).toLocaleString('en-GB') : ''}</span>
									</div>
									<div class="mt-0.5 text-[9.5px] leading-relaxed text-muted">{entry.action} · {entry.detail}</div>
								</div>
							{:else}
								<div class="px-4 py-8 text-center text-[11px] text-faint">No audit entries yet.</div>
							{/each}
						</div>
					</section>
				</div>

				<section class="card mt-3 overflow-hidden">
					<div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
						<div>
							<div class="text-[12.5px] font-semibold">Users <span class="font-mono text-[8.5px] text-faint">· super-admin only</span></div>
							<div class="mt-0.5 text-[9.5px] text-faint">Every registered account, its provider, referral chain and plan state. Only the super admin can see this view.</div>
						</div>
						<button class="btn btn-ghost btn-sm" onclick={() => void loadUsers()}><Icon name="refresh" size={12} /> Refresh</button>
					</div>
					{#if usersError}<div class="border-b border-line bg-amber/10 px-4 py-2 text-[10px] text-amber">{usersError}</div>{/if}
					<div class="divide-y divide-line">
						{#each liveUsers.slice(0, 25) as user (user.id)}
							<div class="flex flex-wrap items-center gap-2 px-4 py-2.5 sm:flex-nowrap sm:gap-3">
								<span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-ink/6 font-display text-[10px] font-semibold">{(user.name ?? '?').slice(0, 1)}</span>
								<div class="min-w-0 flex-1">
									<div class="truncate text-[11px] font-medium">{user.name ?? '—'} {#if user.role === 'admin'}<span class="chip chip-rose !py-0 text-[8px]">super admin</span>{/if}</div>
									<div class="truncate font-mono text-[9px] text-faint">{user.email} · {user.referralCode ?? '—'}{user.referredByCode ? ` · via ${user.referredByCode}` : ''}</div>
								</div>
								<span class="chip !py-0 text-[8px]">{user.provider ?? 'email'}</span>
								<span class="chip !py-0 text-[8px]" class:chip-mint={user.planStatus === 'active'} class:chip-amber={user.planStatus !== 'active'}>{user.planStatus ?? 'none'}</span>
								{#if user.entitlement}<span class="hidden font-mono text-[8px] text-faint lg:inline">until {new Date(user.entitlement.expiresAt).toLocaleDateString('en-GB')}</span>{/if}
								<div class="flex shrink-0 gap-1.5">
									<button class="btn btn-ghost btn-sm !px-2" disabled={usersBusy === `${user.id}:grant`} onclick={() => void userAction(user.id, 'grant', 14)}><Icon name="check" size={12} /> Grant 14d</button>
									<button class="btn btn-ghost btn-sm !px-2" disabled={usersBusy === `${user.id}:revoke`} onclick={() => void userAction(user.id, 'revoke')}><Icon name="slash" size={12} /> Revoke</button>
									<button class="btn btn-ghost btn-sm !px-2" disabled={usersBusy === `${user.id}:resetWorkspace`} onclick={() => void userAction(user.id, 'resetWorkspace')}><Icon name="refresh" size={12} /> Reset</button>
								</div>
							</div>
						{:else}
							<div class="px-4 py-8 text-center text-[11px] text-faint">No accounts registered yet. Accounts appear here the moment anyone signs up.</div>
						{/each}
					</div>
				</section>

				<section class="card mt-3 overflow-hidden">
					<div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
						<div>
							<div class="text-[12.5px] font-semibold">Affiliate wallet ledger</div>
							<div class="mt-0.5 text-[9.5px] text-faint">25% lifetime commission on Full Access subscription payments · direct sponsor · integer-kobo ledger · idempotent payments</div>
						</div>
						<span class="chip chip-mint !py-0.5 text-[8.5px]">{commissions.length} credits</span>
					</div>
					<div class="divide-y divide-line">
						{#each commissions.slice(0, 10) as entry}
							<div class="grid grid-cols-[1fr_auto] gap-2 px-4 py-2.5 sm:grid-cols-[1.2fr_1fr_auto_auto] sm:items-center">
								<div class="min-w-0">
									<div class="truncate text-[10.5px] font-medium">{entry.sponsorEmail ?? 'Unknown partner'}</div>
									<div class="truncate font-mono text-[8.5px] text-faint">from {entry.buyerEmail ?? 'buyer'} · {entry.id ?? ''}</div>
								</div>
								<div class="hidden text-[10px] text-muted sm:block">payment {naira(entry.grossKobo)}</div>
								<div class="text-right text-[11px] font-semibold text-mint">+{naira(entry.commissionKobo)}</div>
								<div class="flex items-center justify-end gap-2">
									<span class="chip !py-0 text-[8px]" class:chip-mint={entry.status === 'credited'} class:chip-amber={entry.status !== 'credited'}>{entry.status ?? 'local'}</span>
									<span class="hidden font-mono text-[8px] text-faint md:inline">{entry.createdAt ? new Date(entry.createdAt).toLocaleDateString('en-GB') : ''}</span>
								</div>
							</div>
						{:else}
							<div class="px-4 py-8 text-center text-[11px] text-faint">No commissions yet. Share a partner link to open the first downline.</div>
						{/each}
					</div>
				</section>

				<section class="card mt-3 overflow-hidden">
					<div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
						<div>
							<div class="text-[12.5px] font-semibold">Model Hub 🧠</div>
							<div class="mt-0.5 text-[9.5px] text-faint">
								Registry, health and routing · {hub?.policyVersion ?? 'routing-v1'} · capability-aware selection, fallback chain, circuit breaker
							</div>
						</div>
						<div class="flex items-center gap-2">
							<span class="chip chip-mint !py-0.5 text-[8.5px]">{hub?.models.length ?? 0} models</span>
							<button class="btn btn-ghost btn-sm" onclick={() => void loadHub()}><Icon name="refresh" size={12} /> Refresh</button>
						</div>
					</div>
					{#if hubError}
						<div class="border-b border-line bg-amber/10 px-4 py-2 text-[10px] text-amber">{hubError}</div>
					{/if}
					{#if !hub?.durableStore}
						<div class="border-b border-line bg-amber/10 px-4 py-2 text-[10px] text-amber">Durable store unavailable — the registry renders read-only and routing uses the deployment defaults.</div>
					{/if}
					<div class="divide-y divide-line">
						{#each hub?.models ?? [] as model (model.id)}
							<div class="grid grid-cols-1 gap-2 px-4 py-3 sm:grid-cols-[1.4fr_1fr_auto] sm:items-center">
								<div class="min-w-0">
									<div class="flex flex-wrap items-center gap-2">
										<span class="text-[11.5px] font-semibold">{model.label}</span>
										{#if model.pinned}<span class="chip chip-mint !py-0 text-[8px]">pinned</span>{/if}
										<span class="chip !py-0 text-[8px]" class:chip-mint={model.status === 'active'} class:chip-amber={model.status !== 'active'}>{model.status}</span>
										{#if model.health.circuitOpenUntil > Date.now()}
											<span class="chip chip-rose !py-0 text-[8px]">circuit open</span>
										{/if}
									</div>
									<div class="truncate font-mono text-[8.5px] text-faint">{model.provider} · {model.apiModel} · creds: {model.credentialRef}</div>
								</div>
								<div class="text-[10px] text-muted">
									{model.usage.calls} calls · {model.usage.failures} failures
									{#if model.health.lastLatencyMs !== null}· last {model.health.lastLatencyMs}ms{/if}
									{#if model.usage.calls > 0}· {(100 * (1 - model.usage.failures / model.usage.calls)).toFixed(0)}% success{/if}
								</div>
								<div class="flex flex-wrap justify-end gap-1.5">
									<button class="btn btn-ghost btn-sm !px-2" disabled={hubBusy === `${model.id}:pin`} onclick={() => void modelAction(model.id, model.pinned ? 'unpin' : 'pin')}>
										<Icon name={model.pinned ? 'star' : 'star'} size={12} /> {model.pinned ? 'Unpin' : 'Pin'}
									</button>
									{#if model.status === 'active'}
										<button class="btn btn-ghost btn-sm !px-2" disabled={hubBusy === `${model.id}:disable`} onclick={() => void modelAction(model.id, 'disable')}><Icon name="slash" size={12} /> Disable</button>
									{:else}
										<button class="btn btn-secondary btn-sm !px-2" disabled={hubBusy === `${model.id}:enable`} onclick={() => void modelAction(model.id, 'enable')}><Icon name="check" size={12} /> Enable</button>
									{/if}
								</div>
							</div>
						{:else}
							<div class="px-4 py-8 text-center text-[11px] text-faint">No models configured on this deployment. Add AGNES_API_KEY (direct) or the Convex AI action.</div>
						{/each}
					</div>
				</section>

				<section class="card mt-3 overflow-hidden">
					<div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
						<div>
							<div class="flex items-center gap-2 text-[12.5px] font-semibold"><Icon name="link" size={14} class="text-mint" /> Integrations &amp; ecosystem</div>
							<div class="mt-0.5 text-[10.5px] text-faint">Live configuration from this deployment. A channel is never shown as connected unless its credential exists and the probe succeeds.</div>
						</div>
						<div class="flex items-center gap-2">
							{#if integrations}<span class="font-mono text-[8.5px] text-faint">{new Date(integrations.checkedAt).toLocaleTimeString('en-GB')}</span>{/if}
							<button class="btn btn-ghost btn-sm" onclick={() => void loadIntegrations()} disabled={integrationsBusy}>
								<Icon name="refresh" size={12} class={integrationsBusy ? 'animate-spin' : ''} /> Probe
							</button>
						</div>
					</div>
					{#if integrationsError}<div class="border-b border-line bg-amber/10 px-4 py-2 text-[10px] text-amber">{integrationsError}</div>{/if}
					{#if !integrations && !integrationsError}
						<div class="px-4 py-8 text-center text-[11px] text-faint">Probing deployment configuration…</div>
					{:else if integrations}
						<div class="grid sm:grid-cols-2 lg:grid-cols-4">
							{#each integrationRows as row}
								<div class="border-b border-line p-3.5 sm:[&:nth-child(odd)]:border-r lg:[&:nth-child(odd)]:border-r-0 lg:[&:not(:nth-child(4n))]:border-r">
									<div class="flex items-start gap-2">
										<span class="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full {row.ok ? 'bg-mint' : 'bg-amber'}"></span>
										<span class="text-[12px] font-semibold">{row.label}</span>
										<span class="chip !py-0 text-[8px]" class:chip-mint={row.ok} class:chip-amber={!row.ok}>{row.ok ? 'live' : 'attention'}</span>
									</div>
									<p class="mt-1.5 text-[10.5px] leading-relaxed text-muted">{row.detail}</p>
								</div>
							{/each}
						</div>

						<div class="grid gap-3 p-4 lg:grid-cols-[1fr_260px]">
							<div>
								<div class="flex flex-wrap items-center gap-2">
									<span class="text-[12.5px] font-semibold">GuruBot handoff</span>
									<span class="chip !py-0 text-[8px]" class:chip-mint={integrations.gurubot.configured} class:chip-amber={!integrations.gurubot.configured}>
										{integrations.gurubot.configured ? 'outbound ready' : 'not configured'}
									</span>
									<span class="chip !py-0 text-[8px]" class:chip-mint={integrations.gurubot.inbound.configured} class:chip-amber={!integrations.gurubot.inbound.configured}>
										inbound {integrations.gurubot.inbound.configured ? 'signed intake on' : 'off'}
									</span>
								</div>
								<p class="mt-1 text-[10.5px] leading-relaxed text-muted">Send a bounded brief to the central agent OS. Inbound instructions arrive only through the HMAC-signed hub channel and queue for review — nothing executes automatically.</p>
								{#if !integrations.gurubot.configured}
									<div class="mt-2 flex flex-wrap gap-1">
										{#each integrations.gurubot.missing as variable}<span class="chip !py-0 font-mono text-[8px]">{variable}</span>{/each}
									</div>
								{/if}
								<textarea class="textarea mt-2 min-h-[68px]" bind:value={handoffBrief} maxlength={4000} placeholder="e.g. Review the Q3 publishing plan, flag policy conflicts and propose the next three experiments." disabled={!integrations.gurubot.configured}></textarea>
								<div class="mt-2 flex flex-wrap items-center gap-2">
									<button class="btn btn-primary btn-sm" onclick={() => void sendHandoff()} disabled={!integrations.gurubot.configured || integrationsBusy || !handoffBrief.trim()}>
										<Icon name="send" size={12} /> Send brief
									</button>
									{#if handoffMessage}<span class="text-[10.5px] text-muted">{handoffMessage}</span>{/if}
								</div>
							</div>
							<div class="rounded-lg border border-line bg-panel-2/60 p-3">
								<div class="font-mono text-[9.5px] uppercase tracking-[0.14em] text-faint">Last handoff</div>
								{#if integrations.gurubot.lastHandoff}
									<div class="mt-1.5 flex items-center gap-1.5 text-[10.5px] font-medium">
										<span class="h-1.5 w-1.5 rounded-full {integrations.gurubot.lastHandoff.ok ? 'bg-mint' : 'bg-rose'}"></span>
										{integrations.gurubot.lastHandoff.ok ? 'Accepted' : 'Failed'}
										<span class="font-mono text-[9.5px] text-faint">HTTP {integrations.gurubot.lastHandoff.status ?? '—'}</span>
									</div>
									<div class="mt-1 text-[9px] leading-relaxed text-muted">{new Date(integrations.gurubot.lastHandoff.at).toLocaleString('en-GB')}{#if integrations.gurubot.lastHandoff.error} · {integrations.gurubot.lastHandoff.error}{/if}</div>
								{:else}
									<p class="mt-1.5 text-[10.5px] leading-relaxed text-faint">No handoff recorded on this deployment.</p>
								{/if}
							</div>
						</div>
					{/if}
				</section>

				<div class="card mt-3 flex flex-wrap items-center justify-between gap-3 p-4">
					<div class="flex items-center gap-3">
						<span class="grid h-8 w-8 place-items-center rounded-lg bg-mint/10 text-mint"><Icon name="link" size={14} /></span>
						<div>
							<div class="text-[11.5px] font-medium">EWIN Project Ecosystem registry</div>
							<div class="font-mono text-[9px] text-faint">Omaledanjumaogale/LinkedinPark · linkedinpark.ewinproject.org</div>
						</div>
					</div>
					<a href="/api/ecosystem/manifest" class="btn btn-secondary btn-sm"><Icon name="external" size={12} /> View manifest</a>
				</div>
			</div>
		{/if}
	</main>
</div>
