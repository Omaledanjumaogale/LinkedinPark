<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import Logo from '$lib/components/Logo.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { app, notify, persist, ui } from '$lib/store.svelte';

	let step = $state(0);
	const steps = [
		{ key: 'role', title: 'What do you do?', copy: 'This shapes your default pillar mix, proof prompts and research lens.' },
		{ key: 'audience', title: 'Who are you writing for?', copy: 'Every draft is scored against this specific reader — not a generic persona.' },
		{ key: 'voice', title: 'How should you sound?', copy: 'We lock this into every generation and review pass.' },
		{ key: 'pillars', title: 'What should we write about?', copy: 'Pick two to four content pillars. These drive ideas, drafts and the weekly plan.' },
		{ key: 'cadence', title: 'What is your publishing rhythm?', copy: 'The calendar and dispatch cron use this to plan the week.' }
	];

	const roles = ['Founder / CEO', 'Product leader', 'GTM / marketing', 'Consultant / advisor', 'Creator'];
	const audiences = ['B2B SaaS founders', 'Product & research leaders', 'Revenue leaders', 'Agency owners', 'Technical builders'];
	const tones = ['Direct, warm, specific', 'Analytical and exact', 'Contrarian and bold', 'Reflective and generous', 'Playful and sharp'];
	const cadences = ['2 posts / week', '3 posts / week', 'Daily', 'Weekdays only', 'Custom'];

	const pillarChoices = ['Customer truth', 'Positioning', 'Revenue craft', 'Build in public', 'AI & systems', 'Leadership'];
	const selectedPillars = $state<string[]>(['Customer truth', 'Positioning']);

	let role = $state(roles[0]);
	let audience = $state(audiences[0]);
	let tone = $state(tones[0]);
	let cadence = $state(cadences[1]);
	let saving = $state(false);

	onMount(() => {
		if (ui.ready && !ui.authenticated) goto('/login?next=/onboarding', { replaceState: true });
	});
	$effect(() => {
		if (ui.ready && !ui.authenticated) goto('/login?next=/onboarding', { replaceState: true });
	});

	function togglePillar(name: string) {
		if (selectedPillars.includes(name)) {
			if (selectedPillars.length > 1) selectedPillars.splice(selectedPillars.indexOf(name), 1);
		} else if (selectedPillars.length < 4) {
			selectedPillars.push(name);
		}
	}

	function cadenceEntries(): { day: string; time: string; format: 'Story' | 'Framework' | 'Hot take' | 'Insight' }[] {
		if (cadence === 'Daily') return ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map((day) => ({ day, time: '08:15', format: 'Insight' as const }));
		if (cadence === 'Weekdays only') return ['Monday', 'Wednesday', 'Friday'].map((day) => ({ day, time: '08:15', format: 'Framework' as const }));
		if (cadence.startsWith('2')) return [{ day: 'Tuesday', time: '08:15', format: 'Story' as const }, { day: 'Friday', time: '08:15', format: 'Framework' as const }];
		return [
			{ day: 'Tuesday', time: '08:15', format: 'Story' as const },
			{ day: 'Thursday', time: '08:15', format: 'Framework' as const },
			{ day: 'Saturday', time: '09:30', format: 'Hot take' as const }
		];
	}

	function finish() {
		if (!selectedPillars.length || saving) return;
		saving = true;
		const share = Math.floor(100 / selectedPillars.length);
		app.voice = {
			...app.voice,
			positioning: role + ' helping ' + audience.toLowerCase() + ' make better decisions with evidence, not content theatre.',
			audience: audience + ' who want evidence-led growth.',
			tone,
			pillars: selectedPillars.map((name, index) => ({
				name,
				share: index === selectedPillars.length - 1 ? 100 - share * (selectedPillars.length - 1) : share,
				description: name + ' — configured from your onboarding.'
			})),
			cadence: cadenceEntries()
		};
		app.onboarded = true;
		app.frameworkConfiguredAt = new Date().toISOString();
		app.workspace.name = app.workspace.name || app.user.name.split(' ')[0] + "'s workspace";
		persist();
		notify('Framework configured. Your workspace is ready.', 'mint');
		setTimeout(() => goto('/app'), 250);
	}
</script>

<svelte:head><title>Set up your workspace · LinkedinPark</title></svelte:head>

<div class="relative flex min-h-screen flex-col overflow-hidden bg-canvas">
	<div class="pointer-events-none absolute inset-0 mesh"></div>
	<div class="pointer-events-none absolute inset-0 grid-lines opacity-20"></div>
	<header class="relative z-10 mx-auto flex min-h-[64px] w-full max-w-[1000px] items-center justify-between gap-3 px-4 py-3 sm:px-5 md:px-8">
		<Logo size={34} />
		<div class="flex items-center gap-2">
			<span class="hidden max-w-[180px] truncate text-[10.5px] text-faint sm:block">{app.user.email}</span>
			<a href="/api/auth/logout" class="btn btn-ghost btn-sm">Sign out</a>
		</div>
	</header>

	<main class="relative z-10 mx-auto flex w-full max-w-[760px] flex-1 flex-col justify-center px-4 pb-10 pt-3 sm:px-5 md:px-8">
		<div class="mb-6 sm:mb-8">
			<div class="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.16em] text-faint">
				<span>Framework setup · {app.user.name.split(' ')[0]}</span>
				<span>{step + 1} / {steps.length}</span>
			</div>
			<div class="mt-2 flex gap-1.5">
				{#each steps as _, index}
					<span class={['h-1 flex-1 rounded-full transition-colors', index <= step ? 'bg-gradient-to-r from-mint to-blue' : 'bg-ink/8']}></span>
				{/each}
			</div>
		</div>

		<div class="card-raised p-5 sm:p-6 md:p-8">
			<div class="font-mono text-[9px] uppercase tracking-[0.18em] text-mint">Step {step + 1} of {steps.length}</div>
			<h1 class="mt-2 text-[23px] font-semibold tracking-[-0.03em] sm:text-[28px]">{steps[step].title}</h1>
			<p class="mt-2 text-[12px] leading-relaxed text-muted sm:text-[12.5px]">{steps[step].copy}</p>

			<div class="mt-6 grid gap-2 sm:grid-cols-2">
				{#if step === 0}
					{#each roles as option}
						<button class={['flex min-h-[48px] items-center justify-between rounded-xl border px-4 py-3 text-left text-[12.5px] transition active:scale-[0.98]', role === option ? 'border-mint/40 bg-mint/8 text-ink' : 'border-line bg-panel-2/50 text-muted hover:border-line-strong']} onclick={() => (role = option)}>
							{option}
							{#if role === option}<Icon name="check" size={14} class="text-mint" />{/if}
						</button>
					{/each}
				{:else if step === 1}
					{#each audiences as option}
						<button class={['flex min-h-[48px] items-center justify-between rounded-xl border px-4 py-3 text-left text-[12.5px] transition active:scale-[0.98]', audience === option ? 'border-mint/40 bg-mint/8 text-ink' : 'border-line bg-panel-2/50 text-muted hover:border-line-strong']} onclick={() => (audience = option)}>
							{option}
							{#if audience === option}<Icon name="check" size={14} class="text-mint" />{/if}
						</button>
					{/each}
				{:else if step === 2}
					{#each tones as option}
						<button class={['flex min-h-[48px] items-center justify-between rounded-xl border px-4 py-3 text-left text-[12.5px] transition active:scale-[0.98]', tone === option ? 'border-mint/40 bg-mint/8 text-ink' : 'border-line bg-panel-2/50 text-muted hover:border-line-strong']} onclick={() => (tone = option)}>
							{option}
							{#if tone === option}<Icon name="check" size={14} class="text-mint" />{/if}
						</button>
					{/each}
				{:else if step === 3}
					{#each pillarChoices as option}
						{@const active = selectedPillars.includes(option)}
						<button class={['flex min-h-[48px] items-center justify-between rounded-xl border px-4 py-3 text-left text-[12.5px] transition active:scale-[0.98]', active ? 'border-mint/40 bg-mint/8 text-ink' : 'border-line bg-panel-2/50 text-muted hover:border-line-strong']} onclick={() => togglePillar(option)}>
							{option}
							{#if active}<Icon name="check" size={14} class="text-mint" />{/if}
						</button>
					{/each}
					<p class="mt-1 font-mono text-[9px] text-faint sm:col-span-2">{selectedPillars.length} selected · choose up to four</p>
				{:else}
					{#each cadences as option}
						<button class={['flex min-h-[48px] items-center justify-between rounded-xl border px-4 py-3 text-left text-[12.5px] transition active:scale-[0.98]', cadence === option ? 'border-mint/40 bg-mint/8 text-ink' : 'border-line bg-panel-2/50 text-muted hover:border-line-strong']} onclick={() => (cadence = option)}>
							{option}
							{#if cadence === option}<Icon name="check" size={14} class="text-mint" />{/if}
						</button>
					{/each}
				{/if}
			</div>

			<div class="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
				<button class="btn btn-ghost btn-sm" onclick={() => (step = Math.max(0, step - 1))} disabled={step === 0}>
					<Icon name="chevronLeft" size={13} /> Back
				</button>
				<span class="hidden text-[10.5px] text-faint sm:block">Saved to your private workspace</span>
				<button class="btn btn-primary w-full sm:w-auto" onclick={() => (step === steps.length - 1 ? finish() : (step += 1))} disabled={saving || (step === 3 && !selectedPillars.length)}>
					{step === steps.length - 1 ? (saving ? 'Saving…' : 'Enter workspace') : 'Continue'} <Icon name="arrowRight" size={14} />
				</button>
			</div>
		</div>

		<div class="mt-4 flex items-center justify-center gap-2 text-center text-[10px] text-faint">
			<Icon name="shieldCheck" size={11} class="shrink-0 text-mint" /> Private to your account. Change any answer later in Settings and Voice & Brand.
		</div>
	</main>
</div>
