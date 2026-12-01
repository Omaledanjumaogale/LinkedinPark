<script lang="ts">
	import { goto } from '$app/navigation';
	import { browser } from '$app/environment';
	import Logo from '$lib/components/Logo.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { ui } from '$lib/store.svelte';

	const params = browser ? new URLSearchParams(location.search) : null;
	let oauthError = $state(params?.get('error') ?? '');
	const next = params?.get('next') || '/app';
	const ref = params?.get('ref') || '';
	const refQuery = ref ? '?ref=' + encodeURIComponent(ref) : '';

	$effect(() => {
		if (ui.ready && ui.authenticated) goto(next, { replaceState: true });
	});
</script>

<svelte:head><title>Sign in · LinkedinPark</title></svelte:head>

<div class="grid min-h-screen bg-canvas lg:grid-cols-2">
	<div class="relative hidden overflow-hidden border-r border-line p-10 lg:flex lg:flex-col lg:justify-between">
		<div class="pointer-events-none absolute inset-0 mesh"></div>
		<div class="pointer-events-none absolute inset-0 grid-lines opacity-25"></div>
		<a href="/" class="relative"><Logo size={38} /></a>
		<div class="relative max-w-md">
			<div class="font-mono text-[10px] uppercase tracking-[0.18em] text-mint">The growth operating system</div>
			<h1 class="mt-4 text-[42px] font-semibold leading-[0.98] tracking-[-0.045em]">
				Every idea has<br />a decision behind it.
			</h1>
			<p class="mt-4 text-[13px] leading-relaxed text-muted">
				Your own workspace, your own LinkedIn Company Page, your own framework. Sign in and run research, drafting, review and publishing in one place.
			</p>
			<div class="mt-8 space-y-2.5">
				{#each [['Private workspace', 'Scoped to your signed-in account'], ['Company Page publishing', 'Organization posts via LinkedIn'], ['Measured performance', 'Titles ranked by real outcomes']] as [label, detail]}
					<div class="flex items-center gap-3 rounded-lg border border-line bg-panel/60 px-3 py-2.5">
						<span class="grid h-6 w-6 place-items-center rounded-md bg-mint/10 text-mint"><Icon name="check" size={12} /></span>
						<div class="flex-1">
							<div class="text-[11.5px] font-medium">{label}</div>
							<div class="text-[10px] text-faint">{detail}</div>
						</div>
					</div>
				{/each}
			</div>
		</div>
		<div class="relative flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.12em] text-faint">
			<Icon name="shieldCheck" size={12} class="text-mint" /> HMAC-signed sessions · owner-scoped R2 state
		</div>
	</div>

	<div class="flex items-center justify-center px-4 py-10 sm:px-5 sm:py-12">
		<div class="w-full max-w-sm">
			<a href="/" class="mb-8 flex lg:hidden"><Logo size={34} /></a>
			<h2 class="text-[26px] font-semibold tracking-[-0.03em]">Welcome to your workspace</h2>
			<p class="mt-1.5 text-[12.5px] leading-relaxed text-muted">Sign in with the identity you want linked to your workspace.</p>

			{#if oauthError}
				<div class="mt-4 flex items-start gap-2 rounded-lg border border-rose/30 bg-rose/8 px-3 py-2.5 text-[10.5px] leading-relaxed text-rose" role="alert">
					<Icon name="alert" size={12} class="mt-0.5 shrink-0" />
					<span>{oauthError}</span>
				</div>
			{/if}

			<div class="mt-7 space-y-2">
				<a href={`/api/auth/google/start${refQuery}`} class="btn btn-secondary w-full !py-3"><Icon name="globe" size={15} /> Continue with Google <Icon name="arrowRight" size={14} class="ml-auto" /></a>
				<a href={`/api/auth/github/start${refQuery}`} class="btn btn-secondary w-full !py-3"><Icon name="source" size={15} /> Continue with GitHub <Icon name="arrowRight" size={14} class="ml-auto" /></a>
			</div>

			<p class="mt-3 text-center text-[10px] leading-relaxed text-faint">No password to remember. We only use your verified name, email and avatar.</p>

			<div class="mt-8 rounded-xl border border-line bg-panel/50 p-3.5">
				<div class="flex items-center justify-between gap-2">
					<span class="text-[11px] font-medium">No workspace yet?</span>
					<a href="/checkout" class="text-[11px] text-mint hover:underline">Activate Full Access</a>
				</div>
				<p class="mt-1 text-[10.5px] leading-relaxed text-faint">₦5,000 for 14 days · every module included · one-time pass.</p>
			</div>

			<div class="mt-6 text-center">
				<a href="/admin" class="font-mono text-[9px] uppercase tracking-[0.14em] text-faint hover:text-mint">Super-admin console</a>
			</div>
		</div>
	</div>
</div>
