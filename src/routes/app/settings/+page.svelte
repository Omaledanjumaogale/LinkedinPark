<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import InstallApp from '$lib/components/InstallApp.svelte';
	import { app, notify, persist, resetWorkspace, updateVoice } from '$lib/store.svelte';
	import {
		disconnectLinkedIn,
		fetchLinkedInStatus,
		refreshLinkedInPages,
		selectLinkedInPage,
		startLinkedInConnect,
		type LinkedInStatus
	} from '$lib/linkedin-client';

	let inviteOpen = $state(false);
	let inviteEmail = $state('');
	let inviteRole = $state<'Owner' | 'Admin' | 'Editor' | 'Analyst'>('Editor');

	const integrations = [
		{ name: 'OpenAI', desc: 'Research + scoring models', status: 'Connected', tone: 'mint', icon: 'brain' },
		{ name: 'Anthropic', desc: 'Voice-locked writing', status: 'Connected', tone: 'mint', icon: 'brain' },
		{ name: 'Google Gemini', desc: 'Strategy + packaging', status: 'Connected', tone: 'mint', icon: 'brain' },
		{ name: 'Serper', desc: 'News research', status: 'Ready', tone: 'blue', icon: 'globe' },
		{ name: 'Exa', desc: 'Semantic trend search', status: 'Ready', tone: 'blue', icon: 'radar' },
		{ name: 'Tavily', desc: 'Fact-checking', status: 'Ready', tone: 'blue', icon: 'shieldCheck' },
		{ name: 'GitHub', desc: 'Repository analysis + OAuth sign-in', status: 'Connected', tone: 'mint', icon: 'source' },
		{ name: 'EWIN Ecosystem', desc: 'Central identity + app registry', status: 'Connected', tone: 'violet', icon: 'layers' }
	];

	const audit = [
		{ actor: 'Reviewer Agent', action: 'scored "The 3-question customer interview" at 94', time: '12m ago' },
		{ actor: 'Maya Okafor', action: 'approved publishing gate for "Positioning is a decision"', time: '4h ago' },
		{ actor: 'Lead Scorer', action: 're-scored 318 profiles against the ICP', time: '6h ago' },
		{ actor: 'Cleaning Agent', action: 'flagged 2 unverified claims in "Churn is a research problem"', time: 'Yesterday' },
		{ actor: 'Automation · Signal digest', action: 'created 6 ideas from 14 sources', time: 'Yesterday' }
	];


	let linkedin = $state<LinkedInStatus | null>(null);
	let linkedinBusy = $state('');
	let linkedinNotice = $state<{ tone: 'ok' | 'error'; text: string } | null>(null);
	let selectedPage = $state('');

	function describeError(error: unknown): string {
		return error instanceof Error ? error.message : String(error);
	}

	async function loadLinkedIn() {
		try {
			linkedin = await fetchLinkedInStatus();
			selectedPage = linkedin.activeOrganizationId ?? linkedin.organizations?.[0]?.id ?? '';
			if (linkedin.error) linkedinNotice = { tone: 'error', text: linkedin.error };
		} catch (error) {
			linkedinNotice = { tone: 'error', text: describeError(error) };
		}
	}

	onMount(() => {
		const message = $page.url.searchParams.get('linkedin');
		if (message) linkedinNotice = { tone: $page.url.searchParams.get('tone') === 'ok' ? 'ok' : 'error', text: message };
		void loadLinkedIn();
	});

	async function connectLinkedInAction() {
		linkedinBusy = 'connect';
		linkedinNotice = null;
		try {
			const { redirectUrl } = await startLinkedInConnect();
			window.location.assign(redirectUrl);
		} catch (error) {
			linkedinNotice = { tone: 'error', text: describeError(error) };
			linkedinBusy = '';
		}
	}

	async function refreshPagesAction() {
		linkedinBusy = 'pages';
		linkedinNotice = null;
		try {
			const result = await refreshLinkedInPages();
			linkedin = linkedin ? { ...linkedin, organizations: result.organizations, activeOrganizationId: result.activeOrganizationId } : linkedin;
			selectedPage = result.activeOrganizationId ?? result.organizations[0]?.id ?? '';
			notify(`${result.organizations.length} Company Page(s) loaded`, 'blue');
		} catch (error) {
			linkedinNotice = { tone: 'error', text: describeError(error) };
		} finally {
			linkedinBusy = '';
		}
	}

	async function selectPageAction() {
		if (!selectedPage) return;
		linkedinBusy = 'select';
		linkedinNotice = null;
		try {
			await selectLinkedInPage(selectedPage);
			linkedin = linkedin ? { ...linkedin, activeOrganizationId: selectedPage } : linkedin;
			notify('Publishing page updated', 'mint');
		} catch (error) {
			linkedinNotice = { tone: 'error', text: describeError(error) };
		} finally {
			linkedinBusy = '';
		}
	}

	async function disconnectAction() {
		if (!confirm('Disconnect LinkedIn? Scheduled posts will stop publishing until you reconnect.')) return;
		linkedinBusy = 'disconnect';
		linkedinNotice = null;
		try {
			await disconnectLinkedIn();
			notify('LinkedIn disconnected', 'amber');
			await loadLinkedIn();
		} catch (error) {
			linkedinNotice = { tone: 'error', text: describeError(error) };
		} finally {
			linkedinBusy = '';
		}
	}

	function formatWhen(value: number | null | undefined): string {
		if (!value) return '—';
		return new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
	}

	function quotaPercent(): number {
		const quota = linkedin?.quota;
		if (!quota || !quota.limit) return 0;
		if (quota.unlimited) return 0;
		return Math.min(100, Math.round((quota.used / quota.limit) * 100));
	}

	function linkedinTone(): string {
		if (!linkedin?.configured) return 'chip-amber';
		if (linkedin.connected) return 'chip-mint';
		if (linkedin.requiresAuth) return 'chip-blue';
		return 'chip-amber';
	}

	function linkedinLabel(): string {
		if (!linkedin) return 'Checking';
		if (!linkedin.configured) return 'Not configured';
		if (linkedin.connected) return 'Connected';
		if (linkedin.requiresAuth) return 'Sign in';
		return 'Not connected';
	}

	function invite() {
		if (!inviteEmail.trim()) return;
		notify(`Invite sent to ${inviteEmail} as ${inviteRole}`, 'blue');
		inviteEmail = '';
		inviteOpen = false;
	}
</script>

<svelte:head><title>Settings · LinkedinPark</title></svelte:head>

<PageHeader
	eyebrow="Settings"
	title="Configure the workspace."
	description="Members, integrations, guardrails and the audit trail that keeps every automated action accountable."
>
	{#snippet actions()}
		<button
					class="btn btn-secondary btn-sm"
					onclick={() => {
						persist();
						notify('Workspace settings saved');
					}}><Icon name="check" size={13} /> Save changes</button>
	{/snippet}
</PageHeader>

<div class="grid gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
	<div class="space-y-3">
		<section class="card p-5">
			<div class="text-[13px] font-semibold">Workspace</div>
			<div class="mt-4 grid gap-4 sm:grid-cols-2">
				<label class="block"><span class="label">Name</span><input class="input" value={app.workspace.name} oninput={(e) => (app.workspace.name = e.currentTarget.value)} /></label>
				<label class="block"><span class="label">Timezone</span>
					<select class="select" onchange={(e) => (app.workspace.timezone = e.currentTarget.value)}>
						{#each ['Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles', 'Asia/Singapore', 'Asia/Tokyo'] as tz}
							<option selected={tz === app.workspace.timezone}>{tz}</option>
						{/each}
					</select>
				</label>
			</div>
			<div class="mt-4 grid gap-4 sm:grid-cols-2">
				<label class="flex items-start gap-2.5 rounded-lg border border-line bg-panel-2/40 p-3">
					<input type="checkbox" checked class="mt-0.5 accent-mint" />
					<span>
						<span class="block text-[11px] font-medium">Require human approval to publish</span>
						<span class="mt-0.5 block text-[9px] leading-relaxed text-faint">Automations may draft and schedule, never publish without an owner’s click.</span>
					</span>
				</label>
				<label class="flex items-start gap-2.5 rounded-lg border border-line bg-panel-2/40 p-3">
					<input type="checkbox" checked class="mt-0.5 accent-mint" />
					<span>
						<span class="block text-[11px] font-medium">Block unverified evidence</span>
						<span class="mt-0.5 block text-[9px] leading-relaxed text-faint">Drafts can only cite claims marked approved in the evidence library.</span>
					</span>
				</label>
			</div>
		</section>

		<InstallApp />

		<section class="card overflow-hidden">
			<div class="flex items-center justify-between border-b border-line px-5 py-4">
				<div>
					<div class="text-[13px] font-semibold">Members</div>
					<div class="mt-0.5 text-[9.5px] text-faint">{app.workspace.seatsUsed} of {app.workspace.seats} seats used</div>
				</div>
				<button class="btn btn-primary btn-sm" onclick={() => (inviteOpen = true)}><Icon name="userPlus" size={12} /> Invite</button>
			</div>
			<div class="divide-y divide-line">
				{#each app.workspace.members as member}
					<div class="flex items-center gap-3 px-5 py-3">
						<span class="grid h-8 w-8 shrink-0 place-items-center rounded-full font-display text-[10px] font-semibold" style={`background:hsla(${member.hue},45%,25%,.9);color:hsl(${member.hue},70%,84%)`}>
							{member.name.split(' ').map((n: string) => n[0]).join('')}
						</span>
						<div class="min-w-0 flex-1">
							<div class="flex items-center gap-2">
								<span class="truncate text-[11.5px] font-medium">{member.name}</span>
								{#if member.status === 'invited'}<span class="chip chip-amber !py-0 !px-1.5 text-[7.5px]">invited</span>{/if}
							</div>
							<div class="truncate text-[9px] text-faint">{member.email}</div>
						</div>
						<select class="select !w-[104px] !py-1.5 !text-[10px]" value={member.role}>
							{#each ['Owner', 'Admin', 'Editor', 'Analyst'] as role}<option>{role}</option>{/each}
						</select>
						<button class="btn btn-ghost btn-sm !px-2" title="Remove member"><Icon name="trash" size={12} /></button>
					</div>
				{/each}
			</div>
		</section>

		<section class="card overflow-hidden">
			<div class="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
				<div class="flex items-center gap-3">
					<span class="grid h-9 w-9 place-items-center rounded-lg bg-blue/10 text-blue"><Icon name="link" size={15} /></span>
					<div>
						<div class="text-[13px] font-semibold">LinkedIn publishing</div>
						<div class="mt-0.5 text-[9.5px] text-faint">Composio connection · Company Page posts only</div>
					</div>
				</div>
				<span class={['chip !py-0.5 text-[8px]', linkedinTone()]}>{linkedinLabel()}</span>
			</div>

			<div class="space-y-3 px-5 py-4">
				{#if linkedinNotice}
					<div
						class={[
							'flex items-start gap-2 rounded-lg border px-3 py-2 text-[9.5px] leading-relaxed',
							linkedinNotice.tone === 'ok' ? 'border-mint/30 bg-mint/8 text-mint' : 'border-danger/30 bg-danger/8 text-danger'
						]}
					>
						<Icon name={linkedinNotice.tone === 'ok' ? 'check' : 'alert'} size={12} class="mt-0.5 shrink-0" />
						<span>{linkedinNotice.text}</span>
					</div>
				{/if}

				{#if !linkedin}
					<div class="text-[10px] text-faint">Checking the Composio connection…</div>
				{:else if !linkedin.configured}
					<div class="rounded-lg border border-amber/30 bg-amber/8 p-3 text-[9.5px] leading-relaxed text-muted">
						Composio is not configured on this deployment. Add <span class="font-mono text-ink">COMPOSIO_API_KEY</span> and
						<span class="font-mono text-ink">COMPOSIO_LINKEDIN_AUTH_CONFIG_ID</span> to the Pages environment, then reload.
					</div>
				{:else if linkedin.requiresAuth}
					<div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-panel-2/50 p-3">
						<div class="text-[9.5px] leading-relaxed text-muted">Sign in to connect LinkedIn and publish to your Company Page.</div>
						<a href="/login" class="btn btn-primary btn-sm">Sign in</a>
					</div>
				{:else if !linkedin.connected}
					<div class="space-y-3">
						<p class="text-[9.5px] leading-relaxed text-muted">
							Connect an administrator LinkedIn account. Composio hosts the OAuth flow and keeps the LinkedIn tokens; LinkedinPark only
							stores the connected-account id. Publishing always targets a Company Page you administer, never a personal profile.
						</p>
						<button
							class="btn btn-primary btn-sm"
							onclick={connectLinkedInAction}
							disabled={linkedinBusy === 'connect' || !linkedin.authConfig}
						>
							<Icon name="link" size={12} /> {linkedinBusy === 'connect' ? 'Opening LinkedIn…' : 'Connect LinkedIn'}
						</button>
						{#if !linkedin.authConfig}
							<div class="text-[9px] text-amber">
								LinkedIn publishing is not fully set up on this deployment. Ask the workspace owner to finish the Composio
								configuration.
							</div>
						{/if}
					</div>
				{:else}
					<div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
						<label class="block">
							<span class="label">Publishing as</span>
							<select class="select" bind:value={selectedPage}>
								{#each linkedin.organizations ?? [] as organization}
									<option value={organization.id}>{organization.name}{organization.vanityName ? ' · ' + organization.vanityName : ''}</option>
								{/each}
							</select>
						</label>
						<div class="flex flex-wrap gap-2">
							<button class="btn btn-secondary btn-sm" onclick={selectPageAction} disabled={linkedinBusy === 'select' || !selectedPage}>
								Use this page
							</button>
							<button class="btn btn-ghost btn-sm" onclick={refreshPagesAction} disabled={linkedinBusy === 'pages'}>
								<Icon name="refresh" size={11} /> Refresh pages
							</button>
						</div>
					</div>

					{#if !(linkedin.organizations?.length)}
						<div class="rounded-lg border border-amber/30 bg-amber/8 p-3 text-[9px] leading-relaxed text-muted">
							No administered Company Pages were returned. Confirm the account is a page admin and that the Composio LinkedIn app has
							<span class="font-mono text-ink">r_organization_admin</span> and <span class="font-mono text-ink">w_organization_social</span>.
						</div>
					{/if}

					<div class="rounded-lg border border-line bg-panel-2/50 p-3">
						<div class="flex items-center justify-between gap-3">
							<span class="text-[10px] font-medium">Publishing limit</span>
							<span class="font-mono text-[10px] text-muted">{linkedin.quota.unlimited ? 'Unlimited' : `${linkedin.quota.used}/${linkedin.quota.limit} used`}</span>
						</div>
						<div class="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/10">
							<div class="h-full rounded-full bg-mint transition-all" style="width:{quotaPercent()}%"></div>
						</div>
						<div class="mt-1.5 text-[8.5px] leading-relaxed text-faint">
							{#if linkedin.quota.unlimited}
								Super-admin account: publishing is not limited by the customer 3-post cap.
							{:else}
								{linkedin.quota.remaining} of {linkedin.quota.limit} posts remaining in the rolling 24-hour window.
								{#if linkedin.quota.windowEndsAt}Next slot opens {formatWhen(linkedin.quota.windowEndsAt)}.{/if}
							{/if}
						</div>
					</div>

					{#if linkedin.publications?.length}
						<div class="space-y-1.5">
							{#each linkedin.publications.slice(0, 3) as publication}
								<div class="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
									<div class="min-w-0">
										<div class="truncate text-[9.5px] text-muted">{publication.text}</div>
										<div class="mt-0.5 text-[8px] text-faint">
											{publication.status} · {formatWhen(publication.publishedAt ?? publication.scheduledFor ?? null)}{#if publication.lastError} · {publication.lastError}{/if}
										</div>
									</div>
									{#if publication.permalink}
										<a
											href={publication.permalink}
											target="_blank"
											rel="noreferrer"
											class="btn btn-ghost btn-sm !px-2"
											title="View on LinkedIn"
										>
											<Icon name="external" size={11} />
										</a>
									{/if}
								</div>
							{/each}
						</div>
					{/if}

					<div class="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
						<span class="font-mono text-[8px] text-faint">connection {linkedin.connection?.id ?? '—'} · {linkedin.connection?.status ?? 'unknown'}</span>
						<button class="btn btn-danger btn-sm" onclick={disconnectAction} disabled={linkedinBusy === 'disconnect'}>
							{linkedinBusy === 'disconnect' ? 'Disconnecting…' : 'Disconnect'}
						</button>
					</div>
				{/if}
			</div>
		</section>

		<section class="card overflow-hidden">
			<div class="border-b border-line px-5 py-4">
				<div class="text-[13px] font-semibold">Integrations</div>
				<div class="mt-0.5 text-[9.5px] text-faint">Model providers and research tools. Keys live server-side only.</div>
			</div>
			<div class="grid gap-0 sm:grid-cols-2">
				{#each integrations as integration, index}
					<div class="flex items-center gap-3 border-b border-line px-5 py-3 {index % 2 === 0 ? 'sm:border-r' : ''}">
						<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-{integration.tone}/10 text-{integration.tone}"><Icon name={integration.icon} size={14} /></span>
						<div class="min-w-0 flex-1">
							<div class="text-[11px] font-medium">{integration.name}</div>
							<div class="truncate text-[9px] text-faint">{integration.desc}</div>
						</div>
						<span class={['chip !py-0.5 text-[8px]', integration.tone === 'mint' ? 'chip-mint' : integration.tone === 'blue' ? 'chip-blue' : 'chip-amber']}>{integration.status}</span>
					</div>
				{/each}
			</div>
		</section>
	</div>

	<aside class="space-y-3">
		<section class="card overflow-hidden">
			<div class="border-b border-line px-4 py-3.5">
				<div class="text-[12.5px] font-semibold">Audit trail</div>
				<div class="mt-0.5 text-[9px] text-faint">Every agent action, attributable</div>
			</div>
			<div class="divide-y divide-line">
				{#each audit as entry}
					<div class="px-4 py-3">
						<div class="flex items-center justify-between gap-2">
							<span class="truncate text-[10.5px] font-medium">{entry.actor}</span>
							<span class="font-mono text-[8px] text-faint">{entry.time}</span>
						</div>
						<div class="mt-0.5 text-[9.5px] leading-relaxed text-muted">{entry.action}</div>
					</div>
				{/each}
			</div>
		</section>

		<section class="card p-4">
			<div class="text-[12.5px] font-semibold">Data & privacy</div>
			<div class="mt-3 space-y-2 text-[10px] leading-relaxed text-muted">
				<div class="flex items-center gap-2"><Icon name="shieldCheck" size={12} class="text-mint" /> Evidence is workspace-scoped; clients are isolated.</div>
				<div class="flex items-center gap-2"><Icon name="lock" size={12} class="text-mint" /> Provider keys never reach the browser.</div>
				<div class="flex items-center gap-2"><Icon name="download" size={12} class="text-mint" /> Export your content and evidence at any time.</div>
			</div>
			<div class="my-3 divider"></div>
			<div class="flex items-center justify-between text-[10.5px]">
				<span class="text-muted">Reset workspace</span>
				<span class="font-mono text-[9px] text-faint">v1 · seeded</span>
			</div>
			<button class="btn btn-danger btn-sm mt-3 w-full" onclick={() => resetWorkspace()}><Icon name="refresh" size={12} /> Reset my workspace</button>
			<p class="mt-2 text-center text-[8.5px] leading-relaxed text-faint">Restores the seeded Fieldnote Studio state. Your edits are lost.</p>
		</section>

		<section class="card p-4">
			<div class="flex items-center gap-2.5">
				<span class="grid h-8 w-8 place-items-center rounded-lg bg-rose/10 text-rose"><Icon name="logout" size={14} /></span>
				<div>
					<div class="text-[11.5px] font-medium">Sign out</div>
					<div class="text-[9px] text-faint">{app.user.email}</div>
				</div>
			</div>
			<a href="/" class="btn btn-ghost btn-sm mt-3 w-full">Return to marketing site</a>
		</section>
	</aside>
</div>

<Modal open={inviteOpen} title="Invite a teammate" description="Seats are included in the enterprise plan." onclose={() => (inviteOpen = false)}>
	<div class="space-y-4">
		<label class="block"><span class="label">Work email</span><input class="input" bind:value={inviteEmail} placeholder="teammate@company.com" /></label>
		<label class="block"><span class="label">Role</span>
			<select class="select" bind:value={inviteRole}>
				{#each ['Admin', 'Editor', 'Analyst'] as role}<option value={role}>{role}</option>{/each}
			</select>
		</label>
		<p class="rounded-lg border border-line bg-panel-2/40 p-3 text-[10px] leading-relaxed text-faint">
			Admins manage members and guardrails. Editors create and approve content. Analysts see analytics and leads but cannot publish.
		</p>
	</div>
	{#snippet footer()}
		<button class="btn btn-ghost btn-sm" onclick={() => (inviteOpen = false)}>Cancel</button>
		<button class="btn btn-primary btn-sm" onclick={invite}>Send invite</button>
	{/snippet}
</Modal>
