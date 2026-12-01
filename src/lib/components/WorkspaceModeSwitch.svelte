<script lang="ts">
	import Icon from './Icon.svelte';
	let { mode }: { mode: 'app' | 'admin' } = $props();
</script>

<div class="inline-flex min-w-0 items-center rounded-xl border border-line bg-panel/80 p-0.5 shadow-[0_1px_0_rgba(255,255,255,.06)_inset]" role="group" aria-label="Workspace mode">
	<a
		href="/app"
		aria-current={mode === 'app' ? 'page' : undefined}
		class={['inline-flex min-h-[30px] items-center gap-1.5 rounded-[9px] px-2.5 text-[10px] font-medium transition press-3d', mode === 'app' ? 'bg-mint/15 text-mint shadow-[0_0_18px_-8px_var(--color-mint)]' : 'text-muted hover:bg-ink/5 hover:text-ink']}
	>
		<Icon name="grid" size={11} /> <span class="hidden sm:inline">Dashboard</span><span class="sm:hidden">App</span>
	</a>
	<a
		href="/admin"
		aria-current={mode === 'admin' ? 'page' : undefined}
		class={['inline-flex min-h-[30px] items-center gap-1.5 rounded-[9px] px-2.5 text-[10px] font-medium transition press-3d', mode === 'admin' ? 'bg-mint/15 text-mint shadow-[0_0_18px_-8px_var(--color-mint)]' : 'text-muted hover:bg-ink/5 hover:text-ink']}
	>
		<Icon name="shield" size={11} /> <span>Admin</span>
	</a>
</div>