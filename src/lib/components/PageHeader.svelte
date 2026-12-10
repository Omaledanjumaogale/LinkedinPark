<script lang="ts">
	import type { Snippet } from 'svelte';
	type Props = {
		eyebrow?: string;
		title: string;
		description?: string;
		actions?: Snippet;
		children?: Snippet;
	};
	let { eyebrow, title, description, actions, children }: Props = $props();
</script>

<!-- A div, not a header: the app shell already owns the single header landmark,
     and a second one reads as a duplicated header bar. -->
<div class="mb-7 flex flex-col gap-5 border-b border-line pb-6 md:flex-row md:items-end md:justify-between">
	<div class="min-w-0">
		{#if eyebrow}
			<div class="eyebrow mb-2.5">{eyebrow}</div>
		{/if}
		<h1 class="text-[27px] font-semibold leading-[1.08] tracking-[-0.035em] text-ink md:text-[34px]">{title}</h1>
		{#if description}
			<p class="mt-2.5 max-w-2xl text-[13px] leading-relaxed text-muted md:text-[13.5px]">{description}</p>
		{/if}
		{#if children}{@render children()}{/if}
	</div>
	{#if actions}
		<div class="flex shrink-0 flex-wrap items-center gap-2">{@render actions()}</div>
	{/if}
</div>
