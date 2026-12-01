<script lang="ts">
	import { onMount } from 'svelte';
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
	onMount(() => {
		email = data.adminEmail ?? '';
	});
	let signingIn = $state(false);
	const formError = $derived(($page.form as { message?: string } | null)?.message ?? '');

	type Workspace = { id?: string; name?: string; plan?: string; planStatus?: string; ownerEmail?: string; posts?: number; published?: number; onboarded?: boolean; lastSeen?: number };
	type Audit = { actor?: string; action?: string; detail?: string; at?: number };
	type Commission = { id?: string; sponsorEmail?: string; buyerEmail?: string; grossKobo?: number; commissionKobo?: number; percent?: number; status?: string; createdAt?: number };
	const workspaces = $derived((data.workspaces ?? []) as Workspace[]);
	const audits = $derived((data.audits ?? []) as Audit[]);
	const commissions = $derived((data.commissions ?? []) as Commission[]);
	const stats = $derived(data.stats ?? { accounts: 0, admins: 0, workspaces: 0, onboarded: 0, posts: 0, published: 0 });
	const naira = (kobo = 0) => '₦' + Math.round(kobo / 100).toLocaleString('en-NG');
	const statLabel = (key: string) =>
		key
			.replace(/([A-Z])/g, ' $1')
			.replace(/Naira/gi, ' (₦)')
			.trim();
	const statValue = (key: string, value: unknown) =>
		key.toLowerCase().includes('naira') ? '₦' + Number(value ?? 0).toLocaleString('en-NG') : Number(value ?? 0).toLocaleString('en-NG');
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
						<label class="block"><span class="label">Super admin email</span><input class="input" type="email" bind:value={email} autocomplete="username" /></label>
						<label class="block"><span class="label">Password</span><input class="input" type="password" bind:value={password} autocomplete="current-password" /></label>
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
				<p class="mt-1.5 text-[12.5px] text-muted">{data.adminName} · live accounts, workspaces and audit trail from the R2 control plane.</p>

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
							<div class="text-[12.5px] font-semibold">Affiliate wallet ledger</div>
							<div class="mt-0.5 text-[9.5px] text-faint">25% lifetime commission · direct sponsor · integer-kobo ledger · idempotent payments</div>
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
								<div class="hidden text-[10px] text-muted sm:block">sale {naira(entry.grossKobo)}</div>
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
