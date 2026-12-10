<script lang="ts">
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import ScoreRing from '$lib/components/ScoreRing.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import { app, notify, persist, updateProfileSection } from '$lib/store.svelte';
	import { auditProfile } from '$lib/engine';

	const headlineFormulas = [
		{ name: 'Outcome-first', formula: '[Outcome for buyer] · [Role, Company]', example: 'Helping B2B SaaS teams turn customer calls into roadmap decisions · Founder, [Company]', fit: 'Best when your outcome is measurable' },
		{ name: 'Proof-first', formula: '[Credibility marker] · [Role, Company]', example: 'Customer researcher for 200+ B2B teams · Founder, [Company]', fit: 'Best when your track record opens doors' },
		{ name: 'Curiosity hook', formula: '[Tension question] · [Role, Company]', example: 'Why smart B2B teams still ignore their own evidence · Founder, [Company]', fit: 'Best for top-of-funnel reach' },
		{ name: 'Role + outcome', formula: '[Role] at [Company] · [Outcome]', example: 'Founder & CEO at [Company] · Research-to-decision systems for B2B SaaS', fit: 'Best for search and recruiters' },
		{ name: 'Category creator', formula: '[Category you name] · [Role, Company]', example: 'Building the research-to-decision category · Founder, [Company]', fit: 'Best when the category is defensible' }
	];

	const ctas = [
		{ name: 'Low-friction question', example: 'Which question has earned a permanent place in your interview script?' },
		{ name: 'Asset offer', example: 'Want the 3-question script? Comment “script” and I’ll send it.' },
		{ name: 'Belief check', example: 'Which of the three positioning decisions is hardest for you to make?' },
		{ name: 'DM invitation', example: 'If you are building a research function this quarter, my DMs are open.' }
	];

	const audit = $derived(auditProfile(app.profile));
	let formulaTab = $state(0);
	const formula = $derived(headlineFormulas[formulaTab]);
	let ctaCopied = $state(-1);

	function rescore(key: string) {
		const section = app.profile.sections.find((s) => s.key === key);
		if (!section) return;
		const next = Math.min(96, section.score + 8);
		updateProfileSection(key, next, section.recommendation);
	}

	let rewriteOpen = $state(false);
	let rewriteTitle = $state('');
	let rewriteVariants = $state<string[]>([]);
	let variantCopied = $state(false);

	const workspaceSignals = $derived([
		{ label: 'Published posts', value: String(app.posts.filter((p) => p.status === 'Published').length), tone: 'text-mint' },
		{ label: 'Tier 1–2 leads', value: String(app.leads.filter((l) => l.tier <= 2).length), tone: 'text-blue' },
		{ label: 'Profile audit score', value: `${audit.total}/100`, tone: 'text-lime' },
		{ label: 'Sections passing', value: `${audit.pass} of ${app.profile.sections.length}`, tone: 'text-amber' }
	]);

	const checklist = $derived(
		app.profile.sections.map((section) => ({
			label: `${section.label} clears the 80-point bar (${section.score})`,
			done: section.score >= 80
		}))
	);

	function reaudit() {
		persist();
		notify(`Audit refreshed · ${audit.pass} of ${app.profile.sections.length} sections pass · weakest: ${audit.weakest}`, 'blue');
	}

	function exportChecklist() {
		const lines = [
			'# LinkedinPark — Profile Lab checklist',
			'',
			`Profile audit score: ${audit.total}/100`,
			'',
			...checklist.map((item) => `- [${item.done ? 'x' : ' '}] ${item.label}`),
			'',
			...app.profile.sections.map((section) => `## ${section.label} — ${section.score}/100\n\nDiagnosis: ${section.diagnosis}\n\nRecommended rewrite: ${section.recommendation}`),
			'',
			'## Saved headline variants',
			...(app.profile.headlineVariants ?? []).map((variant) => `- ${variant}`)
		];
		const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
		const link = document.createElement('a');
		link.href = URL.createObjectURL(blob);
		link.download = 'linkedinpark-profile-checklist.md';
		link.click();
		URL.revokeObjectURL(link.href);
		notify('Checklist exported as Markdown');
	}

	function currentSectionText(key: string): string {
		if (key === 'headline') return app.profile.headline;
		if (key === 'about') return app.profile.about.split('\n')[0] ?? '';
		if (key === 'featured') return app.profile.featured;
		return app.profile.experience;
	}

	function generateRewrites(key: string, label: string, recommendation: string) {
		const current = currentSectionText(key).trim();
		const belief = app.voice.beliefs[0]?.trim();
		const variants = [
			recommendation,
			current ? current.split(/[.!?]\s+/)[0] + '. ' + recommendation : recommendation,
			belief ? `${belief} ${recommendation}` : recommendation
		];
		rewriteTitle = `${label} — 3 rewrites`;
		rewriteVariants = [...new Set(variants.filter(Boolean))];
		rewriteOpen = true;
	}

	async function copyText(text: string, savedMarker: () => void) {
		try {
			await navigator.clipboard.writeText(text);
			savedMarker();
		} catch {
			notify('Clipboard unavailable', 'amber');
		}
	}

	function saveHeadlineVariant(text: string) {
		const existing = app.profile.headlineVariants ?? [];
		if (existing.includes(text)) {
			notify('That headline variant is already saved', 'amber');
			return;
		}
		app.profile.headlineVariants = [...existing, text];
		persist();
		notify(`Headline variant saved (${app.profile.headlineVariants.length} stored)`, 'mint');
	}

	function removeHeadlineVariant(text: string) {
		app.profile.headlineVariants = (app.profile.headlineVariants ?? []).filter((variant) => variant !== text);
		persist();
	}

	async function copyCta(index: number, text: string) {
		try {
			await navigator.clipboard.writeText(text);
			ctaCopied = index;
			setTimeout(() => (ctaCopied = -1), 1500);
		} catch {
			notify('Clipboard unavailable', 'amber');
		}
	}
</script>

<svelte:head><title>Profile Lab · LinkedinPark</title></svelte:head>

<PageHeader
	eyebrow="Profile lab"
	title="Your profile is a conversion page."
	description="Audited section by section against your positioning — with tested headline formulas and CTAs you can apply in minutes."
>
	{#snippet actions()}
		<button class="btn btn-secondary btn-sm" onclick={reaudit}><Icon name="refresh" size={13} /> Re-audit</button>
		<button class="btn btn-primary btn-sm" onclick={exportChecklist}><Icon name="download" size={13} /> Export checklist</button>
	{/snippet}
</PageHeader>

<div class="grid gap-3 xl:grid-cols-[320px_minmax(0,1fr)]">
	<aside class="space-y-3">
		<section class="card flex flex-col items-center p-5">
			<ScoreRing score={audit.total} size={128} label="Profile" />
			<div class="mt-4 w-full space-y-2">
				{#each app.profile.sections as section}
					<div>
						<div class="flex items-center justify-between text-[10px]">
							<span class="text-muted">{section.label}</span>
							<span class="stat-number text-[11px] {section.score >= 80 ? 'text-mint' : section.score >= 65 ? 'text-amber' : 'text-rose'}">{section.score}</span>
						</div>
						<div class="mt-1 h-1 overflow-hidden rounded-full bg-ink/8">
							<div class="h-full rounded-full {section.score >= 80 ? 'bg-mint' : section.score >= 65 ? 'bg-amber' : 'bg-rose'}" style={`width:${section.score}%`}></div>
						</div>
					</div>
				{/each}
			</div>
			<div class="mt-4 w-full rounded-lg border border-amber/20 bg-amber/5 p-3 text-center">
				<div class="text-[10px] text-amber">Weakest section</div>
				<div class="mt-0.5 text-[12px] font-medium">{audit.weakest}</div>
			</div>
			<p class="mt-3 text-center text-[9px] leading-relaxed text-faint">{audit.pass} of 4 sections pass the 80-point conversion bar.</p>
		</section>

		<section class="card p-4">
			<div class="text-[12px] font-semibold">Workspace signals</div>
			<div class="mt-3 space-y-2 text-[10.5px]">
				{#each workspaceSignals as signal}
					<div class="flex items-center justify-between">
						<span class="text-muted">{signal.label}</span>
						<span class="stat-number text-[12px] {signal.tone}">{signal.value}</span>
					</div>
				{/each}
			</div>
			<p class="mt-3 border-t border-line pt-2.5 text-[9px] leading-relaxed text-faint">Live counts from this workspace — every point of profile quality compounds before content does.</p>
		</section>

		<section class="card p-4">
			<div class="text-[12px] font-semibold">Conversion checklist</div>
			<div class="mt-3 space-y-2">
				{#each checklist as item}
					<div class="flex items-center gap-2 text-[10px] {item.done ? 'text-muted' : 'text-faint'}">
						<span class={['grid h-4 w-4 place-items-center rounded-full border', item.done ? 'border-mint/30 bg-mint/10 text-mint' : 'border-line']}>
							<Icon name={item.done ? 'check' : 'clock'} size={8} />
						</span>
						{item.label}
					</div>
				{/each}
			</div>
		</section>
	</aside>

	<div class="space-y-3">
		<section class="card overflow-hidden">
			<div class="border-b border-line px-5 py-4">
				<div class="text-[13px] font-semibold">Section audit</div>
				<div class="mt-0.5 text-[10px] text-faint">Diagnosis and recommended rewrite for each section</div>
			</div>
			<div class="divide-y divide-line">
				{#each app.profile.sections as section}
					<div class="grid gap-4 px-5 py-4 md:grid-cols-[1fr_230px]">
						<div>
							<div class="flex items-center gap-2">
								<span class={['font-mono text-[9px] uppercase tracking-wider', section.score >= 80 ? 'text-mint' : 'text-amber']}>{section.label} · {section.score}</span>
							</div>
							<div class="mt-2 rounded-lg border border-line bg-panel-2/40 p-3">
								<div class="font-mono text-[8px] uppercase tracking-wider text-faint">Current</div>
								<p class="mt-1 text-[11px] leading-relaxed text-muted">{section.key === 'headline' ? app.profile.headline : section.key === 'about' ? app.profile.about.split('\n')[0] + '…' : section.key === 'featured' ? app.profile.featured : app.profile.experience}</p>
							</div>
							<div class="mt-2.5 flex gap-2.5">
								<div class="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-amber/25 bg-amber/8 text-amber"><Icon name="alert" size={10} /></div>
								<p class="text-[10.5px] leading-relaxed text-muted"><span class="text-amber">Diagnosis · </span>{section.diagnosis}</p>
							</div>
							<div class="mt-2 flex gap-2.5">
								<div class="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-mint/25 bg-mint/8 text-mint"><Icon name="check" size={10} /></div>
								<p class="text-[10.5px] leading-relaxed text-muted"><span class="text-mint">Rewrite · </span>{section.recommendation}</p>
							</div>
						</div>
						<div class="flex flex-col justify-center gap-2 rounded-xl border border-line bg-panel-2/30 p-3">
							<button class="btn btn-primary btn-sm w-full" onclick={() => rescore(section.key)}><Icon name="wand" size={12} /> Apply recommended fix</button>
							<button class="btn btn-secondary btn-sm w-full" onclick={() => generateRewrites(section.key, section.label, section.recommendation)}><Icon name="wand" size={12} /> Generate 3 rewrites</button>
							<p class="text-center text-[8.5px] leading-relaxed text-faint">Applying the fix rescores the section and updates the funnel.</p>
						</div>
					</div>
				{/each}
			</div>
		</section>

		<section class="card overflow-hidden">
			<div class="flex items-center justify-between border-b border-line px-5 py-4">
				<div>
					<div class="text-[13px] font-semibold">Headline formula lab</div>
					<div class="mt-0.5 text-[10px] text-faint">Five tested structures · pick, edit, A/B</div>
				</div>
				<span class="chip chip-mint !py-0.5 text-[8.5px]">A/B ready</span>
			</div>
			<div class="flex gap-1 overflow-x-auto border-b border-line px-3 py-2 scroll-thin">
				{#each headlineFormulas as formula, index}
					<button class={['whitespace-nowrap rounded-md px-3 py-1.5 text-[10.5px] transition', formulaTab === index ? 'bg-ink/8 text-ink' : 'text-faint hover:text-muted']} onclick={() => (formulaTab = index)}>{formula.name}</button>
				{/each}
			</div>
			<div class="p-5">
				<div class="grid gap-4 md:grid-cols-[1fr_260px]">
					<div>
						<div class="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">Structure</div>
						<div class="mt-1.5 rounded-lg border border-line bg-panel-2/40 px-3 py-2 font-mono text-[11px] text-mint">{formula.formula}</div>
						<div class="mt-4 font-mono text-[9px] uppercase tracking-[0.14em] text-faint">Applied to your workspace</div>
						<div class="mt-1.5 rounded-lg border border-mint/20 bg-mint/6 px-3 py-3 text-[13px] font-medium leading-snug">{formula.example}</div>
						<p class="mt-2.5 text-[10px] text-faint">{formula.fit}</p>
					</div>
					<div class="flex flex-col justify-center gap-2">
						<button class="btn btn-secondary btn-sm" onclick={() => saveHeadlineVariant(formula.example)}>Save as variant</button>
						<button class="btn btn-ghost btn-sm" onclick={() => copyText(formula.example, () => notify('Headline copied to clipboard', 'mint'))}><Icon name="copy" size={12} /> Copy headline</button>
						<div class="mt-1 rounded-lg border border-line bg-panel-2/40 p-2.5 text-center">
							<div class="font-mono text-[8px] uppercase tracking-wider text-faint">Current headline score</div>
							<div class="stat-number mt-1 text-[20px] text-mint">{app.profile.headlineScore}</div>
							<div class="text-[8px] text-faint">from your section audit</div>
						</div>
						{#if (app.profile.headlineVariants ?? []).length}
							<div class="w-full space-y-1.5 text-left">
								<div class="font-mono text-[8px] uppercase tracking-wider text-faint">Saved variants ({app.profile.headlineVariants?.length})</div>
								{#each app.profile.headlineVariants ?? [] as variant}
									<div class="flex items-start gap-2 rounded-md border border-line bg-panel-2/40 px-2 py-1.5">
										<span class="min-w-0 flex-1 text-[10px] leading-snug text-muted">{variant}</span>
										<button class="shrink-0 text-faint hover:text-mint" title="Copy variant" aria-label="Copy headline variant" onclick={() => copyText(variant, () => notify('Variant copied', 'mint'))}><Icon name="copy" size={10} /></button>
										<button class="shrink-0 text-faint hover:text-rose" title="Remove variant" aria-label="Remove headline variant" onclick={() => removeHeadlineVariant(variant)}><Icon name="x" size={10} /></button>
									</div>
								{/each}
							</div>
						{/if}
					</div>
				</div>
			</div>
		</section>

		<section class="grid gap-3 md:grid-cols-2">
			<section class="card p-5">
				<div class="text-[13px] font-semibold">CTA playbook</div>
				<div class="mt-3 space-y-2">
					{#each ctas as cta, index}
						<button class="group w-full rounded-lg border border-line bg-panel-2/40 p-3 text-left transition hover:border-mint/30" onclick={() => copyCta(index, cta.example)}>
							<div class="flex items-center justify-between">
								<span class="text-[10px] font-medium text-ink">{cta.name}</span>
								<Icon name={ctaCopied === index ? 'check' : 'copy'} size={11} class="text-faint group-hover:text-mint" />
							</div>
							<div class="mt-1 text-[10.5px] leading-relaxed text-muted">{cta.example}</div>
						</button>
					{/each}
				</div>
			</section>
			<section class="card p-5">
				<div class="text-[13px] font-semibold">Featured sequencing</div>
				<p class="mt-1.5 text-[10.5px] leading-relaxed text-muted">Order your featured items as a funnel, not a trophy shelf.</p>
				<div class="mt-3 space-y-2">
					{#each [
						{ position: 'Slot 1', item: 'Customer interview script', note: 'Lead magnet · drives DMs', tone: 'mint' },
						{ position: 'Slot 2', item: 'Research-led growth playbook', note: 'Authority asset · drives follows', tone: 'blue' },
						{ position: 'Slot 3', item: 'Customer story', note: 'Proof · drives conversions', tone: 'lime' },
						{ position: 'Slot 4', item: 'Product tour', note: 'Later · move out of first position', tone: 'amber' }
					] as slot}
						<div class="flex items-center justify-between rounded-lg border border-line bg-panel-2/40 px-3 py-2.5">
							<div>
								<div class="font-mono text-[8px] uppercase tracking-wider text-{slot.tone}">{slot.position}</div>
								<div class="mt-0.5 text-[10.5px] font-medium">{slot.item}</div>
								<div class="text-[8.5px] text-faint">{slot.note}</div>
							</div>
							<Icon name="arrowUpRight" size={12} class="text-faint" />
						</div>
					{/each}
				</div>
			</section>
		</section>
	</div>
</div>

<Modal open={rewriteOpen} title={rewriteTitle} description="Generated locally from your audit recommendation, current copy and voice beliefs. Copy the one that fits, then apply it on LinkedIn." onclose={() => (rewriteOpen = false)}>
	<div class="space-y-2.5">
		{#each rewriteVariants as variant, index}
			<div class="rounded-lg border border-line bg-panel-2/40 p-3">
				<div class="flex items-center justify-between gap-2">
					<span class="font-mono text-[8.5px] uppercase tracking-wider text-faint">Variant {index + 1}</span>
					<button class="btn btn-ghost btn-sm !py-1 !px-2 text-[9px]" onclick={() => copyText(variant, () => { variantCopied = true; setTimeout(() => (variantCopied = false), 1500); })}><Icon name={variantCopied ? 'check' : 'copy'} size={10} /> {variantCopied ? 'Copied' : 'Copy'}</button>
				</div>
				<p class="mt-1.5 text-[11.5px] leading-relaxed text-muted">{variant}</p>
			</div>
		{/each}
	</div>
</Modal>
