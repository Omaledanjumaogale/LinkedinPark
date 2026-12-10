<script lang="ts">
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import MetricCard from '$lib/components/MetricCard.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import { app, createAutomation, deleteAutomation, notify, toggleAutomation, updateAutomation } from '$lib/store.svelte';

	const accentHex: Record<string, string> = {
		mint: 'var(--color-mint)',
		blue: 'var(--color-blue)',
		lime: 'var(--color-lime)',
		amber: 'var(--color-amber)',
		violet: 'var(--color-violet)',
		rose: 'var(--color-rose)'
	};

	const liveCount = $derived(app.automations.filter((a) => a.status === 'live').length);
	const totalRuns = $derived(app.automations.reduce((sum, a) => sum + a.runs, 0));
	const inReview = $derived(app.posts.filter((p) => p.status === 'In review').length);
	const inPipeline = $derived(app.posts.filter((p) => p.status === 'Draft' || p.status === 'Scheduled').length);
	const recentRuns = $derived([...app.automations].sort((a, b) => b.runs - a.runs).slice(0, 5));

	let editorOpen = $state(false);
	let editingId = $state<string | null>(null);
	let formName = $state('');
	let formDescription = $state('');
	let formTrigger = $state('Daily at 07:00');
	let formSteps = $state('Research, Draft, Score, Route to review');
	let formStatus = $state<'live' | 'paused' | 'draft'>('draft');

	const triggerOptions = ['Daily at 07:00', 'Weekly on Monday', 'After every publish', 'When a comment arrives', 'Manual only'];

	function openCreate() {
		editingId = null;
		formName = '';
		formDescription = '';
		formTrigger = triggerOptions[0];
		formSteps = 'Research, Draft, Score, Route to review';
		formStatus = 'draft';
		editorOpen = true;
	}

	function openConfigure(id: string) {
		const automation = app.automations.find((a) => a.id === id);
		if (!automation) return;
		editingId = id;
		formName = automation.name;
		formDescription = automation.description;
		formTrigger = triggerOptions.includes(automation.trigger) ? automation.trigger : triggerOptions[0];
		formSteps = automation.steps.join(', ');
		formStatus = automation.status;
		editorOpen = true;
	}

	function saveAutomation() {
		if (!formName.trim()) {
			notify('Give the automation a name first', 'amber');
			return;
		}
		const steps = formSteps.split(',').map((step) => step.trim()).filter(Boolean);
		if (editingId) {
			updateAutomation(editingId, { name: formName.trim(), description: formDescription.trim(), trigger: formTrigger, steps, status: formStatus });
		} else {
			createAutomation({ name: formName.trim(), description: formDescription.trim(), trigger: formTrigger, steps, status: formStatus });
		}
		editorOpen = false;
	}

	function exportLog() {
		const payload = {
			exportedAt: new Date().toISOString(),
			automations: app.automations,
			activity: app.activity
		};
		const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
		const link = document.createElement('a');
		link.href = URL.createObjectURL(blob);
		link.download = `linkedinpark-automations-${new Date().toISOString().slice(0, 10)}.json`;
		link.click();
		URL.revokeObjectURL(link.href);
		notify('Automation log exported as JSON', 'blue');
	}
</script>

<svelte:head><title>Automations · LinkedinPark</title></svelte:head>

<PageHeader
	eyebrow="Automations"
	title="The system that runs while you sleep."
	description="Scheduled research, drafting and learning loops. Every automation drafts and routes; publishing still requires a human unless you explicitly turn it on."
>
	{#snippet actions()}
		<button class="btn btn-secondary btn-sm" onclick={exportLog}><Icon name="download" size={13} /> Export log</button>
		<button class="btn btn-primary btn-sm" onclick={openCreate}><Icon name="plus" size={13} /> New automation</button>
	{/snippet}
</PageHeader>

<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
	<MetricCard label="Live automations" value={String(liveCount)} note={`${app.automations.length} configured`} icon="workflow" accent="mint" />
	<MetricCard label="Recorded runs" value={String(totalRuns)} note="Across all automations" icon="activity" accent="blue" />
	<MetricCard label="Awaiting approval" value={String(inReview)} note="Drafts routed to review, not published" icon="shieldCheck" accent="lime" />
	<MetricCard label="In the pipeline" value={String(inPipeline)} note="Drafts and scheduled posts" icon="clock" accent="amber" />
</div>

<div class="mt-3 grid gap-2.5 xl:grid-cols-2">
	{#each app.automations as automation}
		<article class="card flex flex-col p-5 {automation.status === 'paused' ? 'opacity-75' : ''}">
			<div class="flex items-start justify-between gap-3">
				<div class="flex items-start gap-3">
					<span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-panel-2" style={`color:${accentHex[automation.accent]}`}>
						<Icon name="workflow" size={17} />
					</span>
					<div>
						<div class="flex items-center gap-2">
							<h3 class="text-[13.5px] font-semibold">{automation.name}</h3>
							<span class={['chip !py-0.5 text-[8px]', automation.status === 'live' ? 'chip-mint' : automation.status === 'paused' ? 'chip-amber' : '']}>
								{#if automation.status === 'live'}<span class="h-1 w-1 rounded-full bg-mint pulse-dot"></span>{/if}
								{automation.status}
							</span>
						</div>
						<p class="mt-1.5 text-[11px] leading-relaxed text-muted">{automation.description}</p>
					</div>
				</div>
				<button
					class={['grid h-8 w-8 shrink-0 place-items-center rounded-lg border transition', automation.status === 'live' ? 'border-mint/25 bg-mint/8 text-mint hover:bg-mint/15' : 'border-line bg-panel-2 text-faint hover:text-ink']}
					onclick={() => toggleAutomation(automation.id)}
					title={automation.status === 'live' ? 'Pause automation' : 'Resume automation'}
				>
					<Icon name={automation.status === 'live' ? 'pause' : 'play'} size={13} />
				</button>
			</div>

			<div class="mt-4 rounded-lg border border-line bg-panel-2/40 px-3 py-2">
				<div class="flex items-center justify-between text-[9.5px]">
					<span class="flex items-center gap-1.5 text-muted"><Icon name="clock" size={11} class="text-faint" /> {automation.trigger}</span>
					<span class="font-mono text-[8.5px] text-faint">last run {automation.lastRun}</span>
				</div>
			</div>

			<div class="mt-3 flex flex-wrap items-center gap-1.5">
				{#each automation.steps as step, index}
					<span class="chip !py-1 text-[8.5px]">{step}</span>
					{#if index < automation.steps.length - 1}<Icon name="arrowRight" size={9} class="text-faint/60" />{/if}
				{/each}
			</div>

			<div class="mt-4 flex items-center justify-between border-t border-line pt-3">
				<div class="flex items-center gap-4 font-mono text-[9px] text-faint">
					<span>{automation.runs} runs</span>
					<span>·</span>
					<span style={`color:${accentHex[automation.accent]}`}>{automation.conversion}</span>
				</div>
				<button class="btn btn-ghost btn-sm !py-1 !px-2 text-[9px]" onclick={() => openConfigure(automation.id)}>Configure <Icon name="arrowUpRight" size={10} /></button>
			</div>
		</article>
	{/each}

	<article class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line p-6 text-center">
		<span class="grid h-11 w-11 place-items-center rounded-xl border border-mint/20 bg-mint/8 text-mint"><Icon name="plus" size={18} /></span>
		<h3 class="mt-4 text-[13px] font-semibold">Compose your own</h3>
		<p class="mt-1.5 max-w-xs text-[10.5px] leading-relaxed text-muted">Chain research, drafting, scoring and routing steps with guardrails. Publishing stays a human gate by default.</p>
		<button class="btn btn-secondary btn-sm mt-4" onclick={openCreate}>Create automation</button>
	</article>
</div>

<section class="card mt-3 overflow-hidden">
	<div class="flex items-center justify-between border-b border-line px-5 py-4">
		<div>
			<div class="text-[13px] font-semibold">Recent automation runs</div>
			<div class="mt-0.5 text-[10px] text-faint">Recorded runs across your automations, busiest first</div>
		</div>
		<span class="chip chip-mint !py-0.5 text-[8.5px]">{liveCount} live</span>
	</div>
	<div class="divide-y divide-line">
		{#if recentRuns.length === 0}
			<div class="px-5 py-6 text-center text-[11px] text-faint">No automations yet. Create one to start recording runs.</div>
		{:else}
			{#each recentRuns as automation}
				<div class="flex items-center gap-3 px-5 py-3">
					<span class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-panel-2 text-mint"><Icon name="workflow" size={12} /></span>
					<div class="min-w-0 flex-1">
						<div class="text-[11px] font-medium">{automation.name}</div>
						<div class="mt-0.5 truncate text-[9.5px] text-faint">{automation.runs} recorded runs · {automation.trigger} · outcome {automation.conversion}</div>
					</div>
					<span class="font-mono text-[9px] text-faint">{automation.lastRun}</span>
					<span class="hidden sm:block chip chip-mint !py-0.5 text-[8px]">{automation.status}</span>
				</div>
			{/each}
		{/if}
	</div>
</section>

<Modal open={editorOpen} title={editingId ? 'Configure automation' : 'New automation'} description="Drafts and routes only — publishing stays a human gate." onclose={() => (editorOpen = false)}>
	<div class="space-y-3">
		<label class="block"><span class="label">Name</span><input class="input" bind:value={formName} placeholder="e.g. Weekly competitor digest" /></label>
		<label class="block"><span class="label">What it does</span><textarea class="input" rows="3" bind:value={formDescription} placeholder="Describe the job this automation owns…"></textarea></label>
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="block"><span class="label">Trigger</span>
				<select class="select" bind:value={formTrigger}>
					{#each triggerOptions as option}<option>{option}</option>{/each}
				</select>
			</label>
			<label class="block"><span class="label">Status</span>
				<select class="select" bind:value={formStatus}>
					<option value="draft">Draft</option>
					<option value="live">Live</option>
					<option value="paused">Paused</option>
				</select>
			</label>
		</div>
		<label class="block"><span class="label">Steps (comma separated)</span><input class="input" bind:value={formSteps} placeholder="Research, Draft, Score, Route to review" /></label>
		<div class="flex items-center justify-between gap-2 pt-1">
			{#if editingId}
				<button class="btn btn-ghost btn-sm !text-rose" onclick={() => { const id = editingId; editorOpen = false; if (id && confirm('Delete this automation? Its recorded runs are removed with it.')) deleteAutomation(id); }}>Delete automation</button>
			{:else}<span></span>{/if}
			<div class="flex gap-2">
			<button class="btn btn-ghost btn-sm" onclick={() => (editorOpen = false)}>Cancel</button>
			<button class="btn btn-primary btn-sm" onclick={saveAutomation}>{editingId ? 'Save changes' : 'Create automation'}</button>
			</div>
		</div>
	</div>
</Modal>
