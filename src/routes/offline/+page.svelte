<script lang="ts">
	import Logo from '$lib/components/Logo.svelte';
	import Icon from '$lib/components/Icon.svelte';

	function retry() {
		if (navigator.onLine) location.reload();
	}
</script>

<svelte:head>
	<title>Offline · LinkedinPark</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="relative flex min-h-[100svh] flex-col overflow-hidden bg-canvas">
	<div class="pointer-events-none absolute inset-0 mesh"></div>
	<div class="pointer-events-none absolute inset-0 grid-lines opacity-20"></div>
	<header class="relative z-10 mx-auto flex min-h-[68px] w-full max-w-[880px] items-center px-5 py-4 sm:px-6">
		<a href="/" aria-label="LinkedinPark home"><Logo size={34} /></a>
	</header>

	<main class="relative z-10 mx-auto flex w-full max-w-[560px] flex-1 flex-col justify-center px-5 pb-16 sm:px-6">
		<div class="card-raised p-6 text-center sm:p-8">
			<span class="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-mint/25 bg-mint/10 text-mint shadow-[0_0_40px_-12px_var(--color-mint)]">
				<Icon name="wifiOff" size={24} />
			</span>
			<div class="mt-5 font-mono text-[9px] uppercase tracking-[0.18em] text-faint">Connection paused</div>
			<h1 class="mt-2 text-[26px] font-semibold tracking-[-0.03em] sm:text-[30px]">Your workspace is still here.</h1>
			<p class="mx-auto mt-3 max-w-sm text-[12.5px] leading-relaxed text-muted">
				LinkedinPark needs a connection for fresh research, publishing and wallet settlement. Reconnect and retry — your saved drafts and settings stay on this device.
			</p>
			<div class="mt-6 grid gap-2 sm:grid-cols-2">
				<a href="/app" class="btn btn-primary w-full">Try workspace <Icon name="arrowRight" size={14} /></a>
				<button class="btn btn-secondary w-full" onclick={retry}>Retry connection</button>
			</div>
			<div class="mt-5 flex items-center justify-center gap-2 text-[10px] text-faint">
				<Icon name="shieldCheck" size={11} class="text-mint" /> Cached app shell · no unsynced data is lost
			</div>
		</div>
	</main>
</div>