<script lang="ts">
	import Icon from './Icon.svelte';
	import Avatar from './Avatar.svelte';
	import { compact } from '$lib/engine';
	type Props = {
		body: string;
		author?: string;
		role?: string;
		time?: string;
		media?: 'none' | 'image' | 'carousel' | 'document';
		stats?: { impressions?: number; reactions: number; comments: number; reposts: number };
		hashtags?: string[];
		showFooter?: boolean;
		expandable?: boolean;
	};
	let {
		body,
		author = 'Your profile',
		role = 'Your headline · set it in Profile Lab',
		time = '2h',
		media = 'none',
		stats = { reactions: 0, comments: 0, reposts: 0 },
		hashtags = [],
		showFooter = true,
		expandable = true
	}: Props = $props();
	let expanded = $state(false);
	$effect(() => {
		expanded = !expandable;
	});

	// Preview-local interactions: the ⋯ menu and reaction row must respond to
	// clicks instead of being inert decoration.
	let menuOpen = $state(false);
	let copied = $state(false);
	let liked = $state(false);
	let reposted = $state(false);
	let commented = $state(false);
	let sent = $state(false);

	async function copyPostText() {
		try {
			await navigator.clipboard.writeText(body + (hashtags.length ? '\n\n' + hashtags.join(' ') : ''));
			copied = true;
			setTimeout(() => (copied = false), 1600);
		} catch {
			copied = false;
		}
		menuOpen = false;
	}

	function toggleReaction(which: 'like' | 'repost' | 'comment' | 'send') {
		if (which === 'like') liked = !liked;
		else if (which === 'repost') reposted = !reposted;
		else if (which === 'comment') commented = !commented;
		else {
			sent = true;
			void copyPostText();
			setTimeout(() => (sent = false), 1600);
		}
	}
</script>

<div class="overflow-hidden rounded-xl border border-ink/10 bg-panel-2">
	<div class="flex items-start gap-3 px-4 pt-4">
		<Avatar name={author} hue={168} size={44} />
		<div class="min-w-0 flex-1">
			<div class="flex items-center gap-1.5">
				<span class="truncate text-[13.5px] font-semibold text-ink">{author}</span>
				<span class="text-[10px] text-faint">· 1st</span>
			</div>
			<div class="mt-0.5 line-clamp-1 text-[11px] text-muted">{role}</div>
			<div class="mt-1 flex items-center gap-1 text-[10.5px] text-faint">
				<span>{time}</span>
				<span>·</span>
				<Icon name="globe" size={10} />
			</div>
		</div>
		<div class="relative shrink-0">
			<button class="text-faint hover:text-ink" aria-label="Post options" aria-expanded={menuOpen} onclick={() => (menuOpen = !menuOpen)}><Icon name="more" size={17} /></button>
			{#if menuOpen}
				<div class="absolute right-0 top-7 z-10 w-44 rounded-lg border border-line bg-panel p-1 shadow-xl" role="menu">
					<button class="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[11.5px] text-ink hover:bg-ink/5" onclick={copyPostText} role="menuitem">
						<Icon name={copied ? 'check' : 'copy'} size={12} /> {copied ? 'Copied' : 'Copy post text'}
					</button>
					{#if expandable}
						<button class="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[11.5px] text-ink hover:bg-ink/5" onclick={() => { expanded = !expanded; menuOpen = false; }} role="menuitem">
							<Icon name="plus" size={12} /> {expanded ? 'Collapse post' : 'Expand post'}
						</button>
					{/if}
				</div>
			{/if}
		</div>
	</div>

	<div class="px-4 pb-3 pt-3">
		<div class={['linkedin-body', !expanded ? 'post-clamp' : '']}>{body}</div>
		{#if hashtags.length}
			<div class="mt-2 flex flex-wrap gap-x-1.5 text-[12.5px] text-blue">
				{#each hashtags as tag}<span>{tag}</span>{/each}
			</div>
		{/if}
		{#if expandable && !expanded}
			<button class="mt-1 text-[12px] text-muted hover:text-ink" onclick={() => (expanded = true)}>…see more</button>
		{/if}
	</div>

	{#if media !== 'none'}
		<div class="border-y border-ink/8 bg-canvas-2">
			{#if media === 'image'}
				<div class="relative flex aspect-[1.91/1] items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_30%_20%,rgba(110,231,216,.18),transparent_55%),radial-gradient(ellipse_at_80%_80%,rgba(122,162,255,.16),transparent_50%)] p-6">
					<div class="text-center">
						<div class="font-mono text-[9px] uppercase tracking-[0.22em] text-mint/80">Your workspace · Research loop</div>
						<div class="mt-3 font-display text-[22px] font-semibold leading-tight text-ink">Evidence → Decision → Learning</div>
						<div class="mt-3 text-[11px] text-muted">A system, not a slide deck.</div>
					</div>
					<div class="absolute inset-0 grid-lines opacity-40"></div>
				</div>
			{:else if media === 'carousel'}
				<div class="relative flex aspect-[1.91/1] items-center justify-center overflow-hidden bg-[linear-gradient(135deg,var(--color-panel-2),var(--color-panel-3)_55%,var(--color-panel-2))] p-6">
					<div class="w-full max-w-sm rounded-lg border border-ink/10 bg-black/25 p-5">
						<div class="font-mono text-[9px] uppercase tracking-[0.2em] text-amber">Playbook · 1 of 6</div>
						<div class="mt-2 font-display text-[19px] font-semibold">The 3-question interview</div>
						<div class="mt-3 space-y-2">
							<div class="h-1.5 w-full rounded-full bg-ink/10"></div>
							<div class="h-1.5 w-4/5 rounded-full bg-ink/8"></div>
							<div class="h-1.5 w-2/3 rounded-full bg-ink/6"></div>
						</div>
					</div>
					<span class="absolute bottom-3 right-3 rounded-md bg-black/50 px-2 py-1 font-mono text-[9px] text-white/80">1 / 6</span>
				</div>
			{:else}
				<div class="flex items-center gap-3 bg-panel-2 px-4 py-4">
					<span class="grid h-10 w-10 place-items-center rounded-lg border border-ink/10 bg-ink/5 text-rose"><Icon name="source" size={18} /></span>
					<div class="min-w-0">
						<div class="truncate text-[12px] font-medium text-ink">Research-led growth playbook.pdf</div>
						<div class="text-[10.5px] text-faint">8 pages · your attachment</div>
					</div>
				</div>
			{/if}
		</div>
	{/if}

	{#if showFooter}
		<div class="flex items-center justify-between border-b border-ink/8 px-4 py-2 text-[10.5px] text-faint">
			<div class="flex items-center gap-1">
				<span class="grid h-4 w-4 place-items-center rounded-full bg-blue text-[8px] text-white">👍</span>
				<span class="grid -ml-1 h-4 w-4 place-items-center rounded-full bg-rose text-[8px] text-white">♥</span>
				<span class="ml-1">{compact((stats.reactions || 0) + (liked ? 1 : 0))}</span>
			</div>
			<div class="flex gap-2">
				<span>{compact((stats.comments || 0) + (commented ? 1 : 0))} comments</span>
				<span>·</span>
				<span>{compact((stats.reposts || 0) + (reposted ? 1 : 0))} reposts</span>
			</div>
		</div>
		<div class="grid grid-cols-4 border-b border-ink/8">
			{#each [['thumb', 'Like', 'like', liked], ['comment', 'Comment', 'comment', commented], ['repeat', 'Repost', 'repost', reposted], ['send', sent ? 'Copied' : 'Send', 'send', sent]] as [icon, label, action, active]}
				<button
					class={['flex items-center justify-center gap-1.5 py-2.5 text-[11px] font-medium transition hover:bg-ink/5', active ? 'text-blue' : 'text-muted hover:text-ink']}
					aria-pressed={Boolean(active)}
					onclick={() => toggleReaction(action as 'like' | 'repost' | 'comment' | 'send')}
				>
					<Icon name={String(icon)} size={14} /> {label}
				</button>
			{/each}
		</div>
		{#if stats.impressions}
			<div class="flex items-center justify-between px-4 py-2 text-[9.5px] text-faint">
				<span>{compact(stats.impressions)} impressions</span>
				<span>View analytics</span>
			</div>
		{/if}
	{/if}
</div>
