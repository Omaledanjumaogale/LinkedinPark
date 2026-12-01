<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import Logo from '$lib/components/Logo.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { planById } from '$lib/data/seed';

	const CENTRAL_CHECKOUT = 'https://ewinproject.org/checkout';

	let planId = $state('full');
	let checkoutHref = $state(`${CENTRAL_CHECKOUT}?source=linkedinpark`);
	const chosen = $derived(planById(planId));
	const price = $derived(`₦${chosen.price.toLocaleString()}`);

	onMount(() => {
		planId = $page.url.searchParams.get('plan') ?? 'full';
		const target = new URL(CENTRAL_CHECKOUT);
		target.searchParams.set('plan', chosen.id);
		target.searchParams.set('source', 'linkedinpark');
		target.searchParams.set('returnTo', `${location.origin}/app`);
		checkoutHref = target.toString();
	});
</script>

<svelte:head><title>Activate {chosen.name} · LinkedinPark</title></svelte:head>

<div class="min-h-screen bg-canvas">
	<header class="mx-auto flex h-[70px] max-w-[1100px] items-center justify-between px-5 md:px-8">
		<a href="/"><Logo size={34} /></a>
		<div class="hidden items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-faint sm:flex">
			<Icon name="lock" size={11} /> E-WIN secure checkout
		</div>
	</header>

	<main class="mx-auto grid max-w-[1100px] grid-cols-1 gap-6 overflow-x-clip px-5 pb-16 md:px-8 lg:grid-cols-[1.05fr_.95fr]">
		<section class="order-2 min-w-0 lg:order-1">
			<div class="flex flex-wrap items-center gap-2">
				<div class="font-mono text-[10px] uppercase tracking-[0.18em] text-mint">{chosen.name} · 14 days</div>
				<a href="/#pricing" class="chip !py-0.5 text-[9.5px]">Change plan</a>
			</div>
			<h1 class="mt-3 text-[32px] font-semibold leading-[1.03] tracking-[-0.04em] md:text-[40px]">One workspace.<br />Every growth surface.</h1>
			<p class="mt-3 max-w-md text-[13px] leading-relaxed text-muted">
				Activate the full LinkedinPark system for 14 days. Payment, receipts and subscription records are handled by your central E-WIN Project account — LinkedinPark never sees or stores your card.
			</p>

			<div class="mt-6 grid gap-2 sm:grid-cols-2">
				{#each chosen.features as feature}
					<div class="flex items-start gap-2 text-[11.5px] text-muted"><Icon name="check" size={12} class="mt-0.5 shrink-0 text-mint" />{feature}</div>
				{/each}
			</div>

			<div class="card mt-8 p-5">
				<div class="flex items-start gap-3">
					<span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-mint/20 to-blue/10 text-mint"><Icon name="shieldCheck" size={18} /></span>
					<div>
						<div class="text-[13px] font-semibold">What happens next</div>
						<ol class="mt-3 space-y-2 text-[11px] leading-relaxed text-muted">
							<li class="flex gap-2"><span class="font-mono text-[9px] text-mint">01</span> Continue to E-WIN and sign in or create your central account.</li>
							<li class="flex gap-2"><span class="font-mono text-[9px] text-mint">02</span> Pay {price} once for 14 days of full access. No auto-renewal.</li>
							<li class="flex gap-2"><span class="font-mono text-[9px] text-mint">03</span> Return here and open the workspace linked to the same email.</li>
						</ol>
					</div>
				</div>

				<a href={checkoutHref} rel="external" class="btn btn-primary btn-lg mt-5 w-full">
					Continue to secure checkout <Icon name="external" size={14} />
				</a>
				<a href="/login?next=%2Fapp" class="btn btn-secondary mt-2 w-full">I already paid — open my workspace</a>
				<p class="mt-3 text-center text-[10px] leading-relaxed text-faint">
					Checkout opens on ewinproject.org. Access activates when E-WIN confirms the pass against your account email.
				</p>
			</div>

			<p class="mt-4 flex items-center justify-center gap-2 text-[10px] text-faint"><Icon name="lock" size={11} class="text-mint" /> Central billing · NGN · receipts from E-WIN</p>
		</section>

		<aside class="order-1 min-w-0 lg:order-2">
			<div class="card-raised sticky top-6 min-w-0 overflow-hidden">
				<div class="border-b border-line bg-gradient-to-b from-mint/8 to-transparent p-5">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<span class="chip chip-mint">{chosen.name}</span>
						<span class="font-mono text-[9px] uppercase tracking-wider text-faint">14 days</span>
					</div>
					<div class="mt-4 flex items-baseline gap-1.5">
						<span class="stat-number text-[42px] leading-none">{price}</span>
						<span class="text-[12px] text-muted">/ 14 days</span>
					</div>
					<div class="mt-1 text-[10.5px] text-faint">{chosen.tagline} One-time 14-day pass · no auto-renewal.</div>
				</div>
				<div class="p-5">
					<div class="space-y-2.5 text-[12px]">
						<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5"><span class="min-w-0 text-muted">{chosen.name} · 14 days</span><span class="shrink-0">{price}.00</span></div>
						<div class="flex flex-wrap items-center justify-between gap-x-3"><span class="text-muted">Seats ({chosen.seats})</span><span>Included</span></div>
						<div class="flex flex-wrap items-center justify-between gap-x-3"><span class="text-muted">Onboarding</span><span>Included</span></div>
						<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5"><span class="text-muted">VAT (7.5% where applicable)</span><span class="text-right">Shown at checkout</span></div>
					</div>
					<div class="my-4 divider"></div>
					<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
						<span class="text-[12.5px] font-semibold">Total due today</span>
						<span class="stat-number text-[20px]">{price}.00</span>
					</div>
					<a href={checkoutHref} rel="external" class="btn btn-primary mt-4 w-full lg:hidden">
						Continue to secure checkout <Icon name="external" size={13} />
					</a>
					<div class="mt-5 space-y-2.5 border-t border-line pt-4 text-[10.5px] text-faint">
						<div class="flex items-center gap-2"><Icon name="shieldCheck" size={12} class="text-mint" /> Central E-WIN identity and billing</div>
						<div class="flex items-center gap-2"><Icon name="users" size={12} class="text-mint" /> {chosen.seats} seats, role-based access</div>
						<div class="flex items-center gap-2"><Icon name="refresh" size={12} class="text-mint" /> No auto-renewal</div>
					</div>
				</div>
			</div>
			<div class="mt-3 card p-4">
				<div class="flex items-start gap-3">
					<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue/10 text-blue"><Icon name="help" size={15} /></span>
					<div>
						<div class="text-[11.5px] font-medium">Need a team walkthrough?</div>
						<p class="mt-0.5 text-[10.5px] leading-relaxed text-muted">{chosen.name} includes a live onboarding session. You can book it after activation.</p>
					</div>
				</div>
			</div>
		</aside>
	</main>
</div>