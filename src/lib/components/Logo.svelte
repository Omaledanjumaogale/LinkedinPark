<script lang="ts">
	type Props = { size?: number; class?: string };
	let { size = 34, class: className = '' }: Props = $props();
</script>

<span class={['inline-flex items-center gap-2.5', className]}>
	<span
		class="relative grid shrink-0 place-items-center overflow-hidden rounded-[10px] border border-ink/10 bg-panel"
		style={`width:${size}px;height:${size}px`}
	>
		<svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
			<defs>
				<linearGradient id="lp-logo" x1="0" y1="0" x2="1" y2="1">
					<stop offset="0" stop-color="var(--color-mint)" />
					<stop offset="0.55" stop-color="#5b8cff" />
					<stop offset="1" stop-color="var(--color-lime)" />
				</linearGradient>
			</defs>
			<path d="M17 47V17h8v23h14v7H17Z" fill="url(#lp-logo)" />
			<path d="M44 17h6v30h-6z" fill="url(#lp-logo)" opacity="0.72" />
			<circle cx="47" cy="16" r="4.4" fill="var(--color-lime)" />
		</svg>
	</span>
	<span class="font-display text-[15px] font-semibold tracking-tight">LinkedinPark</span>
</span>
