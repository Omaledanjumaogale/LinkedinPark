<script lang="ts">
	import Icon from './Icon.svelte';
	import Sparkline from './Sparkline.svelte';
	type Props = {
		label: string;
		value: string;
		delta?: string;
		positive?: boolean;
		note?: string;
		icon?: string;
		accent?: 'mint' | 'blue' | 'lime' | 'amber' | 'violet' | 'rose';
		values?: number[];
	};
	let { label, value, delta, positive = true, note, icon = 'activity', accent = 'mint', values = [] }: Props = $props();
	const colors = {
		mint: { color: 'var(--color-mint)', bg: 'color-mix(in srgb, var(--color-mint) 12%, transparent)' },
		blue: { color: 'var(--color-blue)', bg: 'color-mix(in srgb, var(--color-blue) 12%, transparent)' },
		lime: { color: 'var(--color-lime)', bg: 'color-mix(in srgb, var(--color-lime) 12%, transparent)' },
		amber: { color: 'var(--color-amber)', bg: 'color-mix(in srgb, var(--color-amber) 12%, transparent)' },
		violet: { color: 'var(--color-violet)', bg: 'color-mix(in srgb, var(--color-violet) 12%, transparent)' },
		rose: { color: 'var(--color-rose)', bg: 'color-mix(in srgb, var(--color-rose) 12%, transparent)' }
	};
	const tone = $derived(colors[accent]);
</script>

<div class="card card-hover relative overflow-hidden p-4">
	<div class="flex items-start justify-between gap-3">
		<div class="flex items-center gap-2.5">
			<span class="grid h-7 w-7 place-items-center rounded-lg" style={`background:${tone.bg};color:${tone.color}`}>
				<Icon name={icon} size={14} />
			</span>
			<span class="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">{label}</span>
		</div>
		{#if delta}
			<span class={['chip !border-0 !py-0.5 text-[10.5px]', positive ? '!bg-mint/8 !text-mint' : '!bg-rose/8 !text-rose']}>
				{positive ? '↑' : '↓'} {delta}
			</span>
		{/if}
	</div>
	<div class="mt-4 flex items-end justify-between gap-3">
		<div>
			<div class="stat-number text-[27px] leading-none text-ink">{value}</div>
			{#if note}<div class="mt-1.5 text-[11px] text-faint">{note}</div>{/if}
		</div>
		{#if values.length > 2}
			<Sparkline {values} color={tone.color} width={90} height={34} />
		{/if}
	</div>
</div>
