<script lang="ts">
	import { page } from '$app/state';
	import Logo from '$lib/components/Logo.svelte';

	const home = page.status === 404 ? '/' : '/app';
	const title = page.status === 404 ? 'Page not found' : 'Service temporarily limited';
	const copy =
		page.status === 404
			? 'The page you were looking for does not exist. Everything else is one click away.'
			: 'The application backend is temporarily unavailable, so this page could not be rendered. Your workspace data is safe — the public pages below are served from static files and always load.';
</script>

<svelte:head>
	<title>{page.status} · LinkedinPark</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="flex min-h-screen flex-col items-center justify-center px-6 text-center">
	<div class="mb-8"><Logo /></div>
	<div class="font-mono text-[10px] uppercase tracking-[0.3em] text-mint">LinkedinPark</div>
	<h1 class="mt-3 text-4xl font-semibold tracking-tight">{title}</h1>
	<p class="mt-3 max-w-md text-sm leading-relaxed text-muted">{copy}</p>
	<p class="mt-1 font-mono text-[11px] text-faint">Error {page.status}{page.status === 404 ? '' : ' — retry shortly'}</p>
	<div class="mt-8 flex flex-wrap items-center justify-center gap-3">
		<a class="rounded-lg bg-mint px-5 py-2.5 text-sm font-medium text-ink hover:brightness-110" href={home}>Back to LinkedinPark</a>
		<a class="rounded-lg border border-line px-5 py-2.5 text-sm text-muted hover:border-mint hover:text-foreground" href="/login?demo=1">Open the demo workspace</a>
		<a class="rounded-lg border border-line px-5 py-2.5 text-sm text-muted hover:border-mint hover:text-foreground" href="/checkout">View the ₦5,000 plan</a>
	</div>
</div>
