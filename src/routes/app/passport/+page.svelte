<script lang="ts">
	import { onMount } from 'svelte';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import MetricCard from '$lib/components/MetricCard.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import { app, notify, persist } from '$lib/store.svelte';
	import { auditProfile } from '$lib/engine';
	import type { SkillEntry } from '$lib/types';

	// ── Passport identity (server profile: E-WIN id + referral code) ─────────
	type AffiliatePayload = {
		ok?: boolean;
		profile?: { ewinUserId: string; code: string; identitySource: string; referralLink: string };
	};
	let affiliate = $state<AffiliatePayload | null>(null);

	onMount(async () => {
		try {
			const response = await fetch('/api/affiliate/me', { headers: { accept: 'application/json' } });
			if (response.ok) affiliate = (await response.json()) as AffiliatePayload;
		} catch {
			// The passport still renders from local workspace state; the E-WIN
			// identifiers simply stay unavailable until the wallet can load.
		}
	});

	// ── Skills (persisted in the workspace snapshot) ─────────────────────────
	const skills = $derived<SkillEntry[]>(app.workspace.skills ?? []);
	let newName = $state('');
	let newLevel = $state(3);
	let newProof = $state('');

	const evidencedCount = $derived(skills.filter((skill) => skill.proof.trim().length > 0).length);

	function addSkill(name: string, level: number, proof: string) {
		const trimmed = name.trim();
		if (!trimmed) {
			notify('Name the skill before adding it', 'amber');
			return;
		}
		if (skills.some((skill) => skill.name.toLowerCase() === trimmed.toLowerCase())) {
			notify(`"${trimmed}" is already on your passport`, 'amber');
			return;
		}
		app.workspace.skills = [...skills, { id: `skill-${Date.now()}`, name: trimmed, level: Math.min(5, Math.max(1, level)), proof: proof.trim() }];
		persist();
		notify(`"${trimmed}" added to your skill passport`);
		newName = '';
		newLevel = 3;
		newProof = '';
	}

	function removeSkill(id: string) {
		const skill = skills.find((entry) => entry.id === id);
		app.workspace.skills = skills.filter((entry) => entry.id !== id);
		persist();
		notify(`${skill?.name ?? 'Skill'} removed from your passport`, 'amber');
	}

	function changeLevel(id: string, level: number) {
		app.workspace.skills = skills.map((skill) => (skill.id === id ? { ...skill, level: Math.min(5, Math.max(1, level)) } : skill));
		persist();
	}

	// Voice pillars the owner has already claimed become one-tap suggestions.
	const pillarSuggestions = $derived(
		app.voice.pillars
			.map((pillar) => pillar.name.trim())
			.filter((name) => name.length > 0 && !skills.some((skill) => skill.name.toLowerCase() === name.toLowerCase()))
	);

	// ── Evidence counters (all derived from real workspace activity) ─────────
	const published = $derived(app.posts.filter((post) => post.status === 'Published'));
	const medianScore = $derived.by(() => {
		if (!app.posts.length) return '—';
		const sorted = [...app.posts].map((post) => post.score).sort((a, b) => a - b);
		const mid = Math.floor(sorted.length / 2);
		return String(sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2));
	});
	const audit = $derived(auditProfile(app.profile));
	const qualifiedLeads = $derived(app.leads.filter((lead) => lead.tier <= 2).length);

	const levelLabels = ['Working', 'Capable', 'Proficient', 'Advanced', 'Authority'];

	function exportPassport() {
		const payload = {
			holder: { name: app.user.name, email: app.user.email, ewinUserId: affiliate?.profile?.ewinUserId ?? null, code: affiliate?.profile?.code ?? null },
			profileAuditScore: audit.total,
			publishedPosts: published.length,
			medianPostScore: medianScore,
			qualifiedLeads,
			skills: skills.map((skill) => ({ name: skill.name, level: skill.level, levelLabel: levelLabels[skill.level - 1], proof: skill.proof || null, status: skill.proof.trim() ? 'evidenced' : 'self-declared' })),
			exportedAt: new Date().toISOString()
		};
		const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
		const link = document.createElement('a');
		link.href = URL.createObjectURL(blob);
		link.download = 'linkedinpark-skill-passport.json';
		link.click();
		URL.revokeObjectURL(link.href);
		notify('Skill passport exported as JSON', 'blue');
	}
</script>

<svelte:head><title>Skill Passport · LinkedinPark</title></svelte:head>

<PageHeader
	eyebrow="Skill passport"
	title="Proof, not promises."
	description="Your verifiable skill record for the E-WIN ecosystem — every entry is labelled evidenced (proof attached) or self-declared, and backed by your real workspace activity."
>
	{#snippet actions()}
		<button class="btn btn-secondary btn-sm" onclick={exportPassport} disabled={skills.length === 0}><Icon name="download" size={13} /> Export passport</button>
	{/snippet}
</PageHeader>

<div class="grid gap-3 xl:grid-cols-[320px_minmax(0,1fr)]">
	<div class="space-y-3">
		<section class="card p-5">
			<div class="flex items-center gap-3">
				<Avatar name={app.user.name || app.user.email} hue={app.user.hue} size={52} />
				<div class="min-w-0">
					<div class="truncate text-[14px] font-semibold">{app.user.name || 'Your profile'}</div>
					<div class="truncate text-[11px] text-faint">{app.user.email}</div>
					{#if app.profile.headline}<div class="mt-0.5 line-clamp-2 text-[10.5px] text-muted">{app.profile.headline}</div>{/if}
				</div>
			</div>
			<div class="mt-4 space-y-2 rounded-lg border border-line bg-panel-2/40 p-3 text-[10.5px]">
				<div class="flex items-center justify-between">
					<span class="text-faint">E-WIN user ID</span>
					<span class="font-mono text-ink">{affiliate?.profile?.ewinUserId ?? '—'}</span>
				</div>
				<div class="flex items-center justify-between">
					<span class="text-faint">Referral code</span>
					<span class="font-mono text-ink">{affiliate?.profile?.code ?? '—'}</span>
				</div>
				<div class="flex items-center justify-between">
					<span class="text-faint">Identity source</span>
					<span class="chip chip-mint !py-0.5 text-[8.5px]">{affiliate?.profile?.identitySource ?? 'local'}</span>
				</div>
				<div class="flex items-center justify-between">
					<span class="text-faint">Profile audit</span>
					<span class="stat-number text-[11px] text-mint">{audit.total}/100</span>
				</div>
			</div>
			<p class="mt-3 text-[9px] leading-relaxed text-faint">The same E-WIN identity powers your affiliate wallet and referrals — one passport across the ecosystem.</p>
		</section>

		<section class="card p-4">
			<div class="text-[12px] font-semibold">Add a skill</div>
			<div class="mt-3 space-y-2.5">
				<input class="input !py-2 !text-[11.5px]" bind:value={newName} placeholder="Skill name — e.g. Customer research" aria-label="Skill name" />
				<div class="grid grid-cols-2 gap-2">
					<select class="select !py-2 !text-[11.5px]" bind:value={newLevel} aria-label="Proficiency level">
						{#each levelLabels as label, index}<option value={index + 1}>{index + 1} · {label}</option>{/each}
					</select>
					<input class="input !py-2 !text-[11.5px]" bind:value={newProof} placeholder="Proof — link or achievement (optional)" aria-label="Proof or evidence" />
				</div>
				<button class="btn btn-primary btn-sm w-full" onclick={() => addSkill(newName, newLevel, newProof)}><Icon name="plus" size={12} /> Add to passport</button>
			</div>
			{#if pillarSuggestions.length}
				<div class="mt-4 border-t border-line pt-3">
					<div class="text-[10px] font-medium text-muted">From your voice pillars</div>
					<div class="mt-2 flex flex-wrap gap-1.5">
						{#each pillarSuggestions as pillar}
							<button class="chip !py-1 text-[9.5px] hover:border-mint/40 hover:text-ink" onclick={() => addSkill(pillar, 3, '')} title="Add pillar as a skill">+ {pillar}</button>
						{/each}
					</div>
				</div>
			{/if}
		</section>
	</div>

	<div class="space-y-3">
		<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
			<MetricCard label="Skills on passport" value={String(skills.length)} note={`${evidencedCount} evidenced`} icon="award" accent="mint" />
			<MetricCard label="Published posts" value={String(published.length)} note="Proof of work" icon="studio" accent="blue" />
			<MetricCard label="Median post score" value={medianScore} note="Across every draft" icon="target" accent="lime" />
			<MetricCard label="Qualified leads" value={String(qualifiedLeads)} note="Tier 1–2 influenced" icon="leads" accent="amber" />
		</div>

		{#if skills.length === 0}
			<EmptyState
				icon="award"
				title="Your passport is empty"
				description="Add the skills your buyers pay for. Attach proof — a result, a link, a number — to upgrade an entry from self-declared to evidenced."
			/>
		{:else}
			<section class="card overflow-hidden">
				<div class="flex items-center justify-between border-b border-line px-5 py-4">
					<div>
						<div class="text-[13px] font-semibold">Passport entries</div>
						<div class="mt-0.5 text-[10px] text-faint">{evidencedCount} evidenced · {skills.length - evidencedCount} self-declared</div>
					</div>
					<span class="chip chip-mint !py-0.5 text-[8.5px]">E-WIN linked</span>
				</div>
				<div class="divide-y divide-line">
					{#each skills as skill}
						<div class="flex items-center gap-3 px-5 py-3.5">
							<span class="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-mint/10 text-mint"><Icon name="award" size={15} /></span>
							<div class="min-w-0 flex-1">
								<div class="flex flex-wrap items-center gap-2">
									<span class="text-[12.5px] font-medium">{skill.name}</span>
									<span class={['chip !py-0.5 text-[8px]', skill.proof.trim() ? 'chip-mint' : 'chip-amber']}>{skill.proof.trim() ? 'Evidenced' : 'Self-declared'}</span>
								</div>
								<div class="mt-0.5 truncate text-[10px] text-faint">{skill.proof.trim() || 'No proof attached yet — edit by removing and re-adding with evidence.'}</div>
							</div>
							<div class="flex shrink-0 items-center gap-2">
								<div class="flex gap-1" role="img" aria-label={`Level ${skill.level} of 5 — ${levelLabels[skill.level - 1]}`}>
									{#each [1, 2, 3, 4, 5] as dot}
										<span class={['h-1.5 w-3.5 rounded-full', dot <= skill.level ? 'bg-mint' : 'bg-ink/10']}></span>
									{/each}
								</div>
								<select class="select !w-[104px] !py-1 !text-[9.5px]" value={skill.level} aria-label={`Proficiency for ${skill.name}`} onchange={(e) => changeLevel(skill.id, Number(e.currentTarget.value))}>
									{#each levelLabels as label, index}<option value={index + 1}>{index + 1} · {label}</option>{/each}
								</select>
								<button class="btn btn-ghost btn-sm !px-2" title="Remove skill" aria-label={`Remove ${skill.name}`} onclick={() => removeSkill(skill.id)}><Icon name="trash" size={12} /></button>
							</div>
						</div>
					{/each}
				</div>
			</section>
		{/if}

		<section class="card p-5">
			<div class="text-[12.5px] font-semibold">How verification works</div>
			<div class="mt-3 grid gap-2 sm:grid-cols-3">
				<div class="rounded-lg border border-line bg-panel-2/40 p-3">
					<div class="flex items-center gap-1.5 text-[10.5px] font-medium text-amber"><Icon name="edit" size={11} /> Self-declared</div>
					<p class="mt-1 text-[10px] leading-relaxed text-faint">You claim the skill. Honest, but unverified — the ecosystem treats it as a signal, not proof.</p>
				</div>
				<div class="rounded-lg border border-line bg-panel-2/40 p-3">
					<div class="flex items-center gap-1.5 text-[10.5px] font-medium text-mint"><Icon name="checkCircle" size={11} /> Evidenced</div>
					<p class="mt-1 text-[10px] leading-relaxed text-faint">Proof attached: a published result, portfolio link or measurable outcome anyone can inspect.</p>
				</div>
				<div class="rounded-lg border border-line bg-panel-2/40 p-3">
					<div class="flex items-center gap-1.5 text-[10.5px] font-medium text-blue"><Icon name="globe" size={11} /> Ecosystem-wide</div>
					<p class="mt-1 text-[10px] leading-relaxed text-faint">One E-WIN identity carries this passport into the wallet, bounties and every E-WIN platform.</p>
				</div>
			</div>
		</section>
	</div>
</div>
