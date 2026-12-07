<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/stores';
	import { app, ui } from '$lib/store.svelte';
	import { NAV_REGISTRY, mobileNavItems, sidebarSections } from '$lib/navigation';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import Logo from './Logo.svelte';
	import Toast from './Toast.svelte';
	import CommandPalette from './CommandPalette.svelte';
	import PlanGate from './PlanGate.svelte';
	import ThemeToggle from './ThemeToggle.svelte';

	type Props = { children: Snippet };
	let { children }: Props = $props();

	const pathname = $derived($page.url.pathname);
	const plan = $derived(app.workspace.plan);
	const viewer = $derived({ authenticated: ui.authenticated, admin: ui.admin });
	const sections = $derived(sidebarSections(viewer));
	const mobile = $derived(mobileNavItems(viewer));
	const planLocked = $derived(!ui.admin && !ui.planActive);
	const current = $derived(
		NAV_REGISTRY.find((item) => (item.href === '/app' ? pathname === '/app' : pathname.startsWith(item.href))) ??
			NAV_REGISTRY[0]
	);
	const currentSection = $derived(sections.find((section) => section.items.some((item) => item.href === current.href))?.title ?? 'Workspace');

	let notifOpen = $state(false);
	let workspaceOpen = $state(false);

	function active(href: string): boolean {
		return href === '/app' ? pathname === '/app' : pathname.startsWith(href);
	}

	function renewalLabel(): string {
		if (!plan.renewal) return 'Not activated';
		const date = new Date(plan.renewal);
		return Number.isNaN(date.getTime()) ? 'Not activated' : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
	}
</script>

<div class="min-h-screen bg-canvas">
	{#if ui.sidebarOpen}
		<button class="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden" onclick={() => (ui.sidebarOpen = false)} aria-label="Close navigation"></button>
	{/if}

	<aside
		class="fixed inset-y-0 left-0 z-50 flex w-[264px] flex-col border-r border-line bg-canvas-2/95 backdrop-blur-xl transition-transform duration-300 lg:translate-x-0"
		class:-translate-x-full={!ui.sidebarOpen}
		aria-label="Workspace navigation"
	>
		<div class="flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
			<a href="/app" class="rounded-lg" aria-label="LinkedinPark home"><Logo size={30} /></a>
			<button class="btn btn-ghost btn-sm !px-1.5 lg:hidden" onclick={() => (ui.sidebarOpen = false)} aria-label="Close menu">
				<Icon name="x" size={16} />
			</button>
		</div>

		<div class="px-2.5 pt-2.5">
			<button
				class="flex w-full items-center gap-2.5 rounded-xl border border-line bg-panel/70 p-2 text-left transition hover:border-line-strong hover:bg-panel-2"
				onclick={() => (workspaceOpen = !workspaceOpen)}
				aria-expanded={workspaceOpen}
			>
				<span class="brand-mark h-8 w-8 text-[12px]">{(app.workspace.logo || app.user.initials || 'L').slice(0, 2)}</span>
				<span class="min-w-0 flex-1">
					<span class="block truncate text-[12.5px] font-semibold text-ink">{app.workspace.name}</span>
					<span class="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-faint">
						<span class={['inline-block h-1.5 w-1.5 rounded-full', planLocked ? 'bg-amber' : 'bg-mint']}></span>
						{plan.plan} · {planLocked ? 'locked' : 'active'}
					</span>
				</span>
				<Icon name="chevronDown" size={13} class="text-faint" />
			</button>
			{#if workspaceOpen}
				<div class="mt-1 overflow-hidden rounded-xl border border-line bg-panel shadow-xl route-enter">
					<a href="/app/settings" class="flex items-center gap-2 px-3 py-2 text-[11.5px] text-muted hover:bg-ink/5 hover:text-ink" onclick={() => (workspaceOpen = false)}>
						<Icon name="settings" size={13} /> Workspace settings
					</a>
					<a href="/app/billing" class="flex items-center gap-2 px-3 py-2 text-[11.5px] text-muted hover:bg-ink/5 hover:text-ink" onclick={() => (workspaceOpen = false)}>
						<Icon name="billing" size={13} /> Plan & billing
					</a>
					<button class="flex w-full items-center gap-2 px-3 py-2 text-[11.5px] text-muted hover:bg-ink/5 hover:text-ink" onclick={() => { workspaceOpen = false; ui.commandOpen = true; }}>
						<Icon name="command" size={13} /> Command menu
					</button>
				</div>
			{/if}
		</div>

		<nav class="mt-2 flex-1 overflow-y-auto px-2.5 pb-2 [scrollbar-gutter:stable] scroll-thin" aria-label="Workspace navigation">
			{#each sections as section}
				<div class="mb-2">
					<div class="mb-0.5 flex items-baseline justify-between px-2">
						<span class="font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-faint">{section.title}</span>
						<span class="hidden text-[9px] text-faint/70 xl:inline">{section.caption}</span>
					</div>
					<div class="space-y-0.5">
						{#each section.items as item}
							<a
								href={item.href}
								class={['nav-item', active(item.href) ? 'active' : '']}
								aria-current={active(item.href) ? 'page' : undefined}
								onclick={() => (ui.sidebarOpen = false)}
							>
								<span class="nav-emoji" aria-hidden="true">{item.emoji}</span>
								<span class="flex-1 truncate">{item.label}</span>
								{#if active(item.href)}<span class="h-1.5 w-1.5 rounded-full bg-mint"></span>{/if}
							</a>
						{/each}
					</div>
				</div>
			{/each}

			{#if ui.admin}
				<div class="mb-1 rounded-xl border border-mint/25 bg-mint/5 p-1">
					<a href="/admin" class="nav-item !text-ink" onclick={() => (ui.sidebarOpen = false)}>
						<span class="nav-emoji">🛡️</span>
						<span class="flex-1">Super-admin console</span>
						<Icon name="arrowRight" size={12} class="text-mint" />
					</a>
				</div>
			{/if}
		</nav>

		<div class="shrink-0 border-t border-line p-2.5">
			<div class="rounded-xl border border-line bg-gradient-to-b from-panel-2 to-panel px-3 py-2.5">
				{#if ui.admin}
					<div class="flex items-center justify-between">
						<span class="font-mono text-[9px] uppercase tracking-[0.14em] text-mint">Super admin</span>
						<span class="chip chip-mint !py-0 text-[8.5px]">Unlimited</span>
					</div>
					<a href="/admin" class="mt-1.5 flex items-center justify-between text-[10.5px] text-muted hover:text-ink">
						<span><span class="metric-value text-[14px] text-ink">∞</span> AI runs · no plan gate</span>
						<Icon name="arrowRight" size={12} />
					</a>
				{:else if planLocked}
					<div class="flex items-center justify-between">
						<span class="font-mono text-[9px] uppercase tracking-[0.14em] text-amber">Pass not active</span>
						<span class="text-[10px] text-faint">₦{plan.price.toLocaleString()}</span>
					</div>
					<a href="/checkout" class="btn btn-primary btn-sm mt-2 w-full">Activate Full Access</a>
				{:else}
					<div class="flex items-center justify-between">
						<span class="font-mono text-[9.5px] uppercase tracking-[0.14em] text-mint">{plan.plan}</span>
						<span class="text-[10px] text-faint">₦{plan.price.toLocaleString()} · 14d</span>
					</div>
					<div class="mt-2 flex items-baseline gap-1">
						<span class="metric-value text-[18px]">{plan.usage[0]?.used.toLocaleString() ?? 0}</span>
						<span class="text-[10.5px] text-faint">/ {plan.usage[0]?.limit.toLocaleString() ?? 0} AI runs</span>
					</div>
					<div class="mt-2 h-1 overflow-hidden rounded-full bg-ink/8">
						<div class="h-full rounded-full bg-gradient-to-r from-mint to-blue" style={`width:${Math.min(100, ((plan.usage[0]?.used ?? 0) / Math.max(1, plan.usage[0]?.limit ?? 1)) * 100)}%`}></div>
					</div>
					<a href="/app/billing" class="mt-2.5 flex items-center justify-between text-[10.5px] text-muted hover:text-ink">
						<span>Expires {renewalLabel()}</span>
						<Icon name="arrowRight" size={12} />
					</a>
				{/if}
			</div>
			<div class="mt-1.5 flex items-center gap-1">
				<a href="/app/settings" class="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1.5 hover:bg-ink/4">
					<Avatar name={app.user.name} hue={app.user.hue} size={28} />
					<span class="min-w-0 flex-1">
						<span class="block truncate text-[11.5px] font-medium text-ink">{app.user.name || 'Your account'}</span>
						<span class="block truncate text-[9.5px] text-faint">{app.user.email}</span>
					</span>
				</a>
				<a href="https://ewinproject.org" target="_blank" rel="noreferrer" class="rounded-lg px-2 py-1.5 text-[11px] text-faint hover:bg-ink/4 hover:text-muted" title="E-WIN Project ecosystem" aria-label="E-WIN Project ecosystem">↗</a>
			</div>
		</div>
	</aside>

	<div class="lg:pl-[264px]">
		<header class="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-canvas/80 px-4 backdrop-blur-xl md:px-6">
			<button class="btn btn-ghost btn-sm !px-2 lg:hidden" onclick={() => (ui.sidebarOpen = true)} aria-label="Open navigation">
				<Icon name="menu" size={18} />
			</button>
			<div class="hidden min-w-0 items-center gap-2 text-[12px] md:flex">
				<span class="font-mono text-[9.5px] uppercase tracking-[0.14em] text-faint">{currentSection}</span>
				<Icon name="chevronRight" size={11} class="text-faint" />
				<span class="truncate font-medium text-ink">{current.label}</span>
			</div>

			<div class="flex flex-1 items-center justify-end gap-1.5">
				<button
					class="hidden h-9 w-[248px] items-center gap-2 rounded-lg border border-line bg-panel/60 px-3 text-left text-[11.5px] text-faint transition hover:border-line-strong hover:text-muted md:flex"
					onclick={() => (ui.commandOpen = true)}
					aria-label="Search or jump to a destination"
				>
					<Icon name="search" size={14} />
					<span class="flex-1">Search or jump to…</span>
					<span class="kbd">⌘K</span>
				</button>
				<button class="btn btn-ghost btn-sm !px-2 md:hidden" onclick={() => (ui.commandOpen = true)} aria-label="Search">
					<Icon name="search" size={17} />
				</button>
				<a href="/app/studio" class="btn btn-primary btn-sm">
					<Icon name="plus" size={14} /> <span class="hidden sm:inline">New post</span>
				</a>
				{#if ui.admin}
					<a href="/admin" class="btn btn-secondary btn-sm" title="Open super-admin console" aria-label="Switch to Admin Console">
						<Icon name="shield" size={13} /> <span class="hidden md:inline">Admin</span>
					</a>
				{/if}
				<ThemeToggle class="ml-0.5" />
				<div class="relative">
					<button class="btn btn-ghost btn-sm relative !px-2" onclick={() => (notifOpen = !notifOpen)} aria-label="Notifications" aria-expanded={notifOpen}>
						<Icon name="bell" size={17} />
						{#if app.activity.length > 0}
							<span class="absolute right-1.5 top-2 h-1.5 w-1.5 rounded-full bg-mint pulse-dot"></span>
						{/if}
					</button>
					{#if notifOpen}
						<div class="absolute right-0 top-11 w-80 overflow-hidden rounded-xl border border-line bg-panel shadow-2xl route-enter">
							<div class="flex items-center justify-between border-b border-line px-4 py-3">
								<span class="text-[12px] font-semibold">Activity</span>
								<span class="chip !py-0.5 text-[9.5px]">{app.activity.length} events</span>
							</div>
							{#if app.activity.length === 0}
								<div class="px-4 py-8 text-center">
									<p class="text-[12px] font-medium text-ink">Nothing here yet</p>
									<p class="mt-1 text-[10.5px] leading-relaxed text-muted">Publish your first post or run an agent to start the learning loop.</p>
									<a href="/app/studio" class="btn btn-secondary btn-sm mt-3">Open Content Studio</a>
								</div>
							{:else}
								<div class="max-h-80 overflow-y-auto">
									{#each app.activity.slice(0, 6) as item}
										<div class="flex gap-2.5 border-b border-line px-4 py-3 last:border-0">
											<span class="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md bg-ink/5 text-mint"><Icon name={item.icon} size={12} /></span>
											<div class="min-w-0">
												<div class="text-[11.5px] font-medium text-ink">{item.title}</div>
												<div class="mt-0.5 line-clamp-2 text-[10.5px] leading-relaxed text-muted">{item.detail}</div>
												<div class="mt-1 font-mono text-[9px] text-faint">{item.time}</div>
											</div>
										</div>
									{/each}
								</div>
								<a href="/app/analytics" class="block border-t border-line px-4 py-2.5 text-center text-[11px] text-mint hover:bg-ink/4">View the analytics loop</a>
							{/if}
						</div>
					{/if}
				</div>
				<a href="/app/settings" class="ml-0.5 hidden sm:block" aria-label="Account settings">
					<Avatar name={app.user.name} hue={app.user.hue} size={30} ring />
				</a>
			</div>
		</header>

		<main class="mx-auto w-full max-w-[1440px] px-4 pb-24 pt-5 sm:px-6 md:py-7 lg:pb-8">
			<div class="route-enter">
				{#if !ui.ready}
					<div class="space-y-3" aria-label="Loading workspace">
						<div class="h-8 w-2/3 animate-pulse rounded-lg bg-ink/6"></div>
						<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
							{#each Array(4) as _}<div class="h-24 animate-pulse rounded-xl bg-ink/5"></div>{/each}
						</div>
						<div class="h-64 animate-pulse rounded-xl bg-ink/4"></div>
					</div>
				{:else if !ui.authenticated}
					<div class="card mx-auto mt-16 max-w-sm p-6 text-center">
						<div class="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-mint/10 text-mint"><Icon name="lock" size={19} /></div>
						<h1 class="mt-4 text-[18px] font-semibold">Sign in to open this workspace</h1>
						<p class="mt-1.5 text-[12px] leading-relaxed text-muted">Your workspace is private to your verified account.</p>
						<a href="/login" class="btn btn-primary mt-5 w-full">Sign in</a>
					</div>
				{:else if !planLocked || pathname === '/app/billing' || pathname === '/app/settings'}
					{@render children()}
				{:else}
					<PlanGate />
				{/if}
			</div>
		</main>

		<nav class="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas-2/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden" aria-label="Mobile navigation">
			<div class="mx-auto grid max-w-md grid-cols-5">
				{#each mobile as item}
					<a href={item.href} class={['flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 text-[9.5px] transition', active(item.href) ? 'text-mint' : 'text-faint']} aria-current={active(item.href) ? 'page' : undefined}>
						<span class="text-[16px] leading-none" aria-hidden="true">{item.emoji}</span>
						<span>{item.label.split(' ')[0]}</span>
					</a>
				{/each}
				<button class="flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 text-[9.5px] text-faint" onclick={() => (ui.sidebarOpen = true)} aria-label="Open all navigation">
					<Icon name="menu" size={18} />
					<span>Menu</span>
				</button>
			</div>
		</nav>
	</div>

	<CommandPalette />
	<Toast />
</div>
