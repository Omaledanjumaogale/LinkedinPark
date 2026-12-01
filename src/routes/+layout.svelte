<script lang="ts">
	import '../app.css';
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { hydrate } from '$lib/store.svelte';
	import { registerPwa } from '$lib/pwa';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';

	let { children }: { children: Snippet } = $props();

	const path = $derived($page.url.pathname);
	// Marketing and the app shell render their own toggle in the header. Pages
	// without a header get a floating control so the theme is always reachable.
	const floating = $derived(path !== '/' && !path.startsWith('/app') && !path.startsWith('/admin'));

	onMount(() => {
		void hydrate();
		registerPwa();
	});
</script>

{#if floating}
	<div class="fixed right-4 top-4 z-[60]">
		<ThemeToggle />
	</div>
{/if}
{@render children()}
