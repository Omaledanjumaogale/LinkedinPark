<script lang="ts">
	import { goto } from '$app/navigation';
	import { ui, resetWorkspace, app } from '$lib/store.svelte';
	import { visibleNavItems, type NavItem } from '$lib/navigation';
	import Icon from './Icon.svelte';

	// §25: every navigation entry comes from the central emoji-first registry.
	// Derived (not computed once) so entries appear the moment the session
	// hydrates and the admin grant arrives.
	const routes = $derived(visibleNavItems({ authenticated: ui.authenticated, admin: ui.admin }).map((item) => ({
		label: item.label,
		href: item.href,
		icon: 'arrowRight',
		group: item.group,
		hint: item.hint,
		emoji: item.emoji
	})));

	type Item = { label: string; href?: string; icon: string; group: string; action?: () => void; hint?: string; emoji?: string };
	const actions: Item[] = [
		{ label: 'Reset my workspace', icon: 'refresh', group: 'Publish', action: () => resetWorkspace(), hint: 'Start from clean templates', emoji: '♻️' }
	];
	const items = $derived([...routes, ...actions]);

	let query = $state('');
	let selected = $state(0);
	let input: HTMLInputElement | undefined = $state();

	const filtered = $derived(
		items.filter((item) => `${item.label} ${item.group} ${item.hint ?? ''}`.toLowerCase().includes(query.toLowerCase())).slice(0, 9)
	);

	function choose(item: Item | undefined) {
		if (!item) return;
		ui.commandOpen = false;
		if (item.action) item.action();
		else if (item.href) goto(item.href);
	}

	function onkeydown(event: KeyboardEvent) {
		if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
			event.preventDefault();
			ui.commandOpen = !ui.commandOpen;
		}
		if (!ui.commandOpen) return;
		if (event.key === 'Escape') ui.commandOpen = false;
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			selected = Math.min(filtered.length - 1, selected + 1);
		}
		if (event.key === 'ArrowUp') {
			event.preventDefault();
			selected = Math.max(0, selected - 1);
		}
		if (event.key === 'Enter') {
			event.preventDefault();
			choose(filtered[selected]);
		}
	}

	$effect(() => {
		if (ui.commandOpen) {
			query = '';
			selected = 0;
			setTimeout(() => input?.focus(), 30);
		}
	});
</script>

<svelte:window onkeydown={onkeydown} />

{#if ui.commandOpen}
	<div
		class="fixed inset-0 z-[100] flex items-start justify-center bg-black/65 px-4 pt-[12vh] backdrop-blur-sm"
		role="presentation"
		onclick={() => (ui.commandOpen = false)}
		onkeydown={(event) => { if (event.key === 'Escape') ui.commandOpen = false; }}
	>
		<div
			class="glass w-full max-w-xl overflow-hidden rounded-2xl shadow-2xl route-enter"
			role="presentation"
			onclick={(e) => e.stopPropagation()}
			onkeydown={(event) => {
				if (event.key === 'Enter') {
					event.preventDefault();
					choose(filtered[selected]);
				}
			}}
		>
			<div class="flex items-center gap-3 border-b border-line px-4 py-3">
				<Icon name="search" size={17} class="text-muted" />
				<input
					bind:this={input}
					bind:value={query}
					oninput={() => (selected = 0)}
					class="w-full bg-transparent text-[14px] text-ink outline-none placeholder:text-faint"
					placeholder="Search modules, actions, people…"
				/>
				<span class="kbd">ESC</span>
			</div>
			<div class="max-h-[52vh] overflow-y-auto p-2">
				{#if filtered.length === 0}
					<div class="px-4 py-10 text-center text-[12.5px] text-faint">No results for “{query}”</div>
				{/if}
				{#each filtered as item, index}
					<button
						class={['flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left', index === selected ? 'bg-ink/7 text-ink' : 'text-muted hover:bg-ink/4']}
						onmouseenter={() => (selected = index)}
						onclick={() => choose(item)}
					>
						<span class="grid h-7 w-7 place-items-center rounded-md border border-line bg-panel-2 text-[13px]" aria-hidden="true">{item.emoji ?? ''}</span>
						<span class="flex-1 text-[12.5px]">{item.label}</span>
						<span class="font-mono text-[9px] uppercase tracking-wider text-faint">{item.hint ?? item.group}</span>
					</button>
				{/each}
			</div>
			<div class="flex items-center justify-between border-t border-line px-4 py-2.5 font-mono text-[9px] uppercase tracking-wider text-faint">
				<span>{app.workspace.name} · {app.workspace.plan.plan}</span>
				<span>↑↓ navigate · ↵ open</span>
			</div>
		</div>
	</div>
{/if}
