<script lang="ts">
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import MetricCard from '$lib/components/MetricCard.svelte';
	import { goto } from '$app/navigation';
	import { app, notify, studio } from '$lib/store.svelte';

	function buildFromWinner() {
		if (!best) return;
		studio.settings.topic = best.title;
		studio.settings.format = best.format;
		notify(`Winner "${best.title.slice(0, 48)}" loaded into the studio`, 'mint');
		goto('/app/studio');
	}
	import { compact, formatDate, weeklySeries } from '$lib/engine';
	import type { Post } from '$lib/types';

	type Ranked = Post & { engagement: number; engRate: number; performance: number };

	const series = $derived(weeklySeries(app.posts));
	const visible = $derived(series.slice(-12));
	const w = 760;
	const h = 240;

	const published = $derived(app.posts.filter((post) => post.status === 'Published'));
	const ranked = $derived.by(() => {
		return published
			.map((post) => {
				const engagement = post.stats.reactions + post.stats.comments + post.stats.reposts;
				const engRate = post.stats.impressions > 0 ? (engagement / post.stats.impressions) * 100 : 0;
				return { ...post, engagement, engRate, performance: post.stats.impressions + engagement * 20 + post.stats.leads * 120 };
			})
			.sort((a, b) => b.performance - a.performance);
	});
	const totalReach = $derived(published.reduce((sum, post) => sum + post.stats.impressions, 0));
	const totalEngagement = $derived(published.reduce((sum, post) => sum + post.stats.reactions + post.stats.comments + post.stats.reposts, 0));
	const avgEngagement = $derived(totalReach > 0 ? (totalEngagement / totalReach) * 100 : 0);
	const totalLeads = $derived(published.reduce((sum, post) => sum + post.stats.leads, 0));
	const best = $derived(ranked[0] ?? null);

	const maxImp = $derived(Math.max(1, ...visible.map((p) => p.impressions)) * 1.1);
	const maxEng = $derived(Math.max(1, ...visible.map((p) => p.engagement)) * 1.1);
	const impLine = $derived(visible.map((p, i) => (i === 0 ? 'M' : 'L') + ((i / Math.max(1, visible.length - 1)) * w).toFixed(1) + ',' + (h - 28 - (p.impressions / maxImp) * (h - 56)).toFixed(1)).join(' '));
	const engLine = $derived(visible.map((p, i) => (i === 0 ? 'M' : 'L') + ((i / Math.max(1, visible.length - 1)) * w).toFixed(1) + ',' + (h - 28 - (p.engagement / maxEng) * (h - 56)).toFixed(1)).join(' '));
	const impArea = $derived(impLine + ' L' + w + ',' + h + ' L0,' + h + ' Z');

	const funnelMax = $derived(Math.max(1, ...app.analytics.funnel.map((stage) => stage.value)));
	const donut = $derived.by(() => {
		const total = app.analytics.audience.reduce((sum, slice) => sum + slice.value, 0) || 1;
		let offset = 0;
		const r = 54;
		const c = 2 * Math.PI * r;
		return app.analytics.audience.map((slice) => {
			const length = (slice.value / total) * c;
			const dash = { dasharray: length + ' ' + (c - length), dashoffset: -offset };
			offset += length;
			return { ...slice, ...dash };
		});
	});

	const formats = $derived.by(() => {
		return [...app.analytics.formats]
			.map((format) => {
				const posts = published.filter((post) => post.format === format.format);
				const engagement = posts.reduce((sum, post) => sum + post.stats.reactions + post.stats.comments + post.stats.reposts, 0);
				const avgScore = posts.length ? Math.round(posts.reduce((sum, post) => sum + post.score, 0) / posts.length) : 0;
				return { format: format.format, posts: posts.length, avgScore, engagement, leads: posts.reduce((sum, post) => sum + post.stats.leads, 0) };
			})
			.sort((a, b) => b.engagement - a.engagement);
	});
	const bestFormat = $derived(formats.find((format) => format.posts > 0) ?? formats[0]);

	const topHook = $derived(
		ranked
			.filter((post) => post.hooks?.length)
			.map((post) => ({ hook: post.hooks[0], format: post.format, rate: Number(post.engRate.toFixed(1)), title: post.title }))
			.slice(0, 3)
	);

	const sortedPosts = $derived.by(() => {
		const list = [...ranked];
		if (sortMode === 'engagement') list.sort((a, b) => b.engRate - a.engRate);
		else if (sortMode === 'recency') list.sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
		else list.sort((a, b) => b.performance - a.performance);
		return list.slice(0, 12);
	});

	let sortMode = $state<'performance' | 'engagement' | 'recency'>('performance');

	const synthesis = $derived.by(() => {
		if (!published.length) return 'Publish your first post to unlock a data-backed synthesis. LinkedinPark will rank every title by reach, engagement and lead impact, then tell you what to repeat.';
		if (!best) return 'No performance data captured yet.';
		const formatNote = bestFormat && bestFormat.posts > 0 ? bestFormat.format + ' is currently your strongest format with ' + bestFormat.engagement + ' interactions across ' + bestFormat.posts + ' posts.' : '';
		return '"' + best.title + '" leads with a performance index of ' + best.performance + ' (' + compact(best.stats.impressions) + ' impressions, ' + best.engRate.toFixed(1) + '% engagement, ' + best.stats.leads + ' leads). ' + formatNote + ' Repeat the opening structure: "' + (best.hooks?.[0] ?? best.title) + '".';
	});

	function exportReport() {
		const rows = [['Title', 'Format', 'Published', 'Impressions', 'Reactions', 'Comments', 'Reposts', 'Leads', 'Engagement %', 'Score']];
		for (const post of ranked) {
			rows.push([
				post.title.replaceAll('"', '""'),
				post.format,
				post.publishedAt ?? '',
				String(post.stats.impressions),
				String(post.stats.reactions),
				String(post.stats.comments),
				String(post.stats.reposts),
				String(post.stats.leads),
				post.engRate.toFixed(2),
				String(post.score)
			]);
		}
		const csv = rows.map((row) => row.map((cell) => '"' + cell + '"').join(',')).join('\n');
		const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
		const anchor = document.createElement('a');
		anchor.href = url;
		anchor.download = 'linkedinpark-analytics-' + new Date().toISOString().slice(0, 10) + '.csv';
		anchor.click();
		URL.revokeObjectURL(url);
		notify('Analytics report exported', 'blue');
	}
</script>

<svelte:head><title>Analytics · LinkedinPark</title></svelte:head>

<PageHeader
	eyebrow="Analytics"
	title="Know which post to repeat."
	description="Every published title ranked by reach, engagement and lead impact — so your next post starts from evidence, not a guess."
>
	{#snippet actions()}
		<a href="/app/studio" class="btn btn-secondary btn-sm"><Icon name="spark" size={13} /> Replicate a winner</a>
		<button class="btn btn-primary btn-sm" onclick={exportReport} disabled={!ranked.length}><Icon name="download" size={13} /> Export CSV</button>
	{/snippet}
</PageHeader>

{#if !published.length}
	<section class="card mb-3 flex flex-col items-start gap-3 border-dashed p-5 sm:flex-row sm:items-center">
		<span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-mint/10 text-mint"><Icon name="chart" size={18} /></span>
		<div class="min-w-0 flex-1">
			<div class="text-[13px] font-semibold">No published posts to rank yet</div>
			<p class="mt-1 text-[11px] leading-relaxed text-muted">Publish your first Company Page post. Metrics sync back from LinkedIn and this page becomes your replication playbook.</p>
		</div>
		<a href="/app/studio" class="btn btn-primary btn-sm w-full shrink-0 sm:w-auto">Create first post</a>
	</section>
{/if}

<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
	<MetricCard label="Total reach" value={compact(totalReach)} note={published.length + ' published posts'} icon="eye" accent="mint" values={series.map((p) => p.impressions)} />
	<MetricCard label="Engagement rate" value={avgEngagement ? avgEngagement.toFixed(1) + '%' : '—'} note={compact(totalEngagement) + ' interactions'} icon="heart" accent="blue" values={series.map((p) => p.engagement)} />
	<MetricCard label="Leads attributed" value={String(totalLeads)} note="From post-level attribution" icon="leads" accent="lime" values={series.map((p) => p.leads)} />
	<MetricCard label="Best format" value={bestFormat?.posts ? bestFormat.format : '—'} note={bestFormat?.posts ? bestFormat.engagement + ' interactions' : 'No data yet'} icon="star" accent="amber" values={formats.map((f) => f.engagement)} />
</div>

<div class="mt-3 grid gap-3 xl:grid-cols-[1.5fr_1fr]">
	<section class="card overflow-hidden">
		<div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-4 sm:px-5">
			<div>
				<div class="text-[13px] font-semibold">Reach & engagement</div>
				<div class="mt-0.5 text-[10px] text-faint">Last 12 weeks · impressions vs. interactions</div>
			</div>
			<div class="flex items-center gap-3">
				<span class="flex items-center gap-1.5 text-[9px] text-muted"><span class="h-1.5 w-1.5 rounded-full bg-mint"></span> Impressions</span>
				<span class="flex items-center gap-1.5 text-[9px] text-muted"><span class="h-1.5 w-1.5 rounded-full bg-blue"></span> Engagement</span>
			</div>
		</div>
		<div class="p-3 sm:p-4">
			<svg viewBox={`0 0 ${w} ${h}`} class="w-full" role="img" aria-label="Reach and engagement over 12 weeks">
				<defs>
					<linearGradient id="anFill" x1="0" y1="0" x2="0" y2="1">
						<stop offset="0" stop-color="var(--color-mint)" stop-opacity="0.22" />
						<stop offset="1" stop-color="var(--color-mint)" stop-opacity="0" />
					</linearGradient>
				</defs>
				{#each [0.3, 0.55, 0.8] as ratio}
					<line x1="0" x2={w} y1={h * ratio} y2={h * ratio} stroke="var(--color-line)" stroke-dasharray="3 5" />
				{/each}
				<path d={impArea} fill="url(#anFill)" />
				<path d={impLine} fill="none" stroke="var(--color-mint)" stroke-width="2.4" stroke-linecap="round" />
				<path d={engLine} fill="none" stroke="var(--color-blue)" stroke-width="1.8" stroke-linecap="round" />
				{#each visible as point, i}
					{#if i % 2 === 0}
						<text x={(i / Math.max(1, visible.length - 1)) * w} y={h - 6} text-anchor="middle" fill="var(--color-faint)" font-size="9" font-family="Inter">{point.label}</text>
					{/if}
				{/each}
			</svg>
			{#if !totalReach}<p class="px-1 text-center text-[10px] text-faint">The chart fills automatically as LinkedIn metrics arrive.</p>{/if}
		</div>
	</section>

	<section class="card p-4 sm:p-5">
		<div class="flex items-center justify-between">
			<div class="text-[13px] font-semibold">Content → pipeline</div>
			<span class="chip chip-mint !py-0.5 text-[8.5px]">all time</span>
		</div>
		<div class="mt-4 space-y-3">
			{#each app.analytics.funnel as stage, index}
				{@const width = (stage.value / funnelMax) * 100}
				<div>
					<div class="flex items-center justify-between text-[10.5px]">
						<span class="text-muted">{stage.label}</span>
						<span class="flex items-center gap-2">
							<span class="stat-number text-[12px]">{compact(stage.value)}</span>
							{#if index > 0 && app.analytics.funnel[index - 1].value > 0}
								<span class="font-mono text-[8.5px] text-faint">{Math.round((stage.value / app.analytics.funnel[index - 1].value) * 100)}%</span>
							{/if}
						</span>
					</div>
					<div class="mt-1 h-2.5 overflow-hidden rounded-md bg-ink/6">
						<div class="h-full rounded-md bg-gradient-to-r {['from-mint to-teal-300', 'from-blue to-indigo-400', 'from-lime to-green-300', 'from-amber to-orange-300', 'from-violet to-purple-300'][index]}" style={`width:${Math.max(stage.value > 0 ? 6 : 0, width)}%`}></div>
					</div>
					<div class="mt-1 text-[9px] text-faint">{stage.note}</div>
				</div>
			{/each}
		</div>
		<div class="mt-4 rounded-lg border border-mint/15 bg-mint/5 p-3 text-[10px] text-mint">
			{totalLeads ? totalLeads + ' leads attributed to published content.' : 'Lead attribution begins after your first tracked conversion.'}
		</div>
	</section>
</div>

<section class="card mt-3 overflow-hidden">
	<div class="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
		<div>
			<div class="text-[13px] font-semibold">Post performance ranking</div>
			<div class="mt-0.5 text-[10px] text-faint">Ranked by title, reach, engagement and leads</div>
		</div>
		<div class="flex flex-wrap gap-1 rounded-lg border border-line bg-panel-2 p-0.5">
			{#each [['performance', 'Performance'], ['engagement', 'Engagement'], ['recency', 'Newest']] as [value, label]}
				<button class="rounded-md px-2.5 py-1 text-[9.5px] {sortMode === value ? 'bg-ink/8 text-ink' : 'text-faint'}" onclick={() => (sortMode = value as typeof sortMode)}>{label}</button>
			{/each}
		</div>
	</div>

	{#if sortedPosts.length}
		<div class="hidden grid-cols-[minmax(0,2.4fr)_78px_92px_78px_78px_66px] gap-2 border-b border-line px-4 py-2 font-mono text-[8px] uppercase tracking-wider text-faint sm:grid">
			<span>Post title</span><span class="text-right">Reach</span><span class="text-right">Engagement</span><span class="text-right">Leads</span><span class="text-right">Index</span><span class="text-right">Score</span>
		</div>
		<div class="divide-y divide-line">
			{#each sortedPosts as post, index}
				<a href="/app/library" class="grid gap-1.5 px-4 py-3 transition hover:bg-ink/3 sm:grid-cols-[minmax(0,2.4fr)_78px_92px_78px_78px_66px] sm:items-center sm:gap-2">
					<div class="flex min-w-0 items-start gap-2.5">
						<span class="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md bg-mint/10 font-mono text-[8.5px] text-mint">{index + 1}</span>
						<div class="min-w-0">
							<div class="truncate text-[11.5px] font-medium text-ink">{post.title}</div>
							<div class="mt-0.5 text-[9.5px] text-faint">{post.format} · {post.publishedAt ? formatDate(post.publishedAt) : 'Published'}</div>
						</div>
					</div>
					<div class="flex items-center justify-between gap-2 pl-7 sm:block sm:pl-0 sm:text-right">
						<span class="font-mono text-[8px] uppercase text-faint sm:hidden">Reach</span>
						<span class="stat-number text-[11px]">{compact(post.stats.impressions)}</span>
					</div>
					<div class="flex items-center justify-between gap-2 pl-7 sm:block sm:pl-0 sm:text-right">
						<span class="font-mono text-[8px] uppercase text-faint sm:hidden">Engagement</span>
						<span class="text-[10px] text-muted">{post.engRate.toFixed(1)}% · {post.engagement}</span>
					</div>
					<div class="flex items-center justify-between gap-2 pl-7 sm:block sm:pl-0 sm:text-right">
						<span class="font-mono text-[8px] uppercase text-faint sm:hidden">Leads</span>
						<span class="text-[10px] text-lime">{post.stats.leads}</span>
					</div>
					<div class="flex items-center justify-between gap-2 pl-7 sm:block sm:pl-0 sm:text-right">
						<span class="font-mono text-[8px] uppercase text-faint sm:hidden">Index</span>
						<span class="stat-number text-[11px] text-mint">{post.performance}</span>
					</div>
					<div class="flex items-center justify-between gap-2 pl-7 sm:block sm:pl-0 sm:text-right">
						<span class="font-mono text-[8px] uppercase text-faint sm:hidden">Score</span>
						<span class="text-[10px] text-faint">{post.score}</span>
					</div>
				</a>
			{/each}
		</div>
	{:else}
		<div class="px-5 py-10 text-center">
			<p class="text-[12px] font-medium text-ink">No post data yet</p>
			<p class="mt-1 text-[10.5px] text-faint">Once a post is published and synced, its title and performance appear here.</p>
		</div>
	{/if}
</section>

<div class="mt-3 grid gap-3 xl:grid-cols-3">
	<section class="card overflow-hidden">
		<div class="border-b border-line px-4 py-3.5">
			<div class="text-[12.5px] font-semibold">Format performance</div>
			<div class="mt-0.5 text-[9.5px] text-faint">Built from your published posts</div>
		</div>
		<div class="divide-y divide-line">
			{#each formats as row}
				<div class="grid grid-cols-[minmax(0,1fr)_48px_54px_48px] items-center gap-2 px-4 py-2.5">
					<div class="flex min-w-0 items-center gap-2">
						<span class="truncate text-[10.5px] font-medium">{row.format}</span>
						<span class="font-mono text-[8px] text-faint">{row.posts}p</span>
					</div>
					<span class="stat-number text-right text-[11px] text-mint">{row.avgScore}</span>
					<span class="text-right text-[9.5px] text-muted">{row.engagement}</span>
					<span class="text-right text-[9.5px] text-faint">{row.leads} lead</span>
				</div>
			{/each}
		</div>
	</section>

	<section class="card p-4">
		<div class="text-[12.5px] font-semibold">Top hooks</div>
		<div class="mt-0.5 text-[9.5px] text-faint">Ranked by measured engagement</div>
		<div class="mt-3 space-y-2.5">
			{#each topHook as hook, index}
				<div class="rounded-lg border border-line bg-panel-2/40 p-2.5">
					<div class="flex items-center justify-between">
						<span class="font-mono text-[8px] uppercase tracking-wider text-faint">#{index + 1} · {hook.format}</span>
						<span class="stat-number text-[12px] text-mint">{hook.rate}%</span>
					</div>
					<div class="mt-1 text-[10px] leading-snug text-muted">{hook.hook}</div>
				</div>
			{:else}
				<p class="py-5 text-center text-[10.5px] text-faint">Hooks are extracted from published posts.</p>
			{/each}
		</div>
	</section>

	<section class="card flex flex-col p-5">
		<div class="text-[12.5px] font-semibold">Audience mix</div>
		<div class="mt-0.5 text-[9.5px] text-faint">Engaged profiles by role family</div>
		<div class="mt-4 flex items-center justify-center">
			<div class="relative">
				<svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="Audience mix donut">
					{#each donut as slice}
						<circle cx="70" cy="70" r="54" fill="none" stroke={slice.color} stroke-width="16" stroke-dasharray={slice.dasharray} stroke-dashoffset={slice.dashoffset} transform="rotate(-90 70 70)" />
					{/each}
					<circle cx="70" cy="70" r="38" fill="var(--color-panel)" />
					<text x="70" y="66" text-anchor="middle" fill="var(--color-ink)" font-size="18" font-weight="600" font-family="Inter Tight">{ranked.reduce((sum, post) => sum + post.stats.leads, 0)}</text>
					<text x="70" y="82" text-anchor="middle" fill="var(--color-faint)" font-size="8" font-family="Inter">LEADS</text>
				</svg>
			</div>
		</div>
		<div class="mt-3 space-y-1.5">
			{#each app.analytics.audience as slice}
				<div class="flex items-center justify-between text-[10px]">
					<span class="flex items-center gap-1.5 text-muted"><span class="h-2 w-2 rounded-sm" style={`background:${slice.color}`}></span>{slice.label}</span>
					<span class="stat-number text-[10.5px]">{slice.value}%</span>
				</div>
			{:else}
				<p class="text-center text-[10px] text-faint">Audience roles appear after enough engagement data.</p>
			{/each}
		</div>
	</section>
</div>

<section class="card mt-3 p-4 sm:p-5">
	<div class="flex items-start gap-3">
		<span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-lime/10 text-lime"><Icon name="spark" size={16} /></span>
		<div class="min-w-0 flex-1">
			<div class="flex flex-wrap items-center gap-2">
				<span class="text-[12.5px] font-semibold">What to replicate next</span>
				<span class="chip chip-lime !py-0.5 text-[8px]">{published.length ? 'evidence-based' : 'waiting for data'}</span>
			</div>
			<p class="mt-2 text-[11.5px] leading-relaxed text-muted">{synthesis}</p>
			{#if best}
				<div class="mt-3 flex flex-wrap gap-1.5">
					<span class="chip !py-1 text-[8.5px]">Top: {best.title.slice(0, 42)}{best.title.length > 42 ? '…' : ''}</span>
					{#if bestFormat?.posts}<span class="chip !py-1 text-[8.5px]">Format: {bestFormat.format}</span>{/if}
					<span class="chip !py-1 text-[8.5px]">{best.engRate.toFixed(1)}% engagement</span>
				</div>
				<button class="btn btn-secondary btn-sm mt-3" onclick={buildFromWinner}><Icon name="spark" size={12} /> Build the next one from this winner</button>
			{/if}
		</div>
	</div>
</section>
