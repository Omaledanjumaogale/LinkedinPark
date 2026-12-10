<script lang="ts">
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import MetricCard from '$lib/components/MetricCard.svelte';
	import { app, ui } from '$lib/store.svelte';
	import { PLANS } from '$lib/data/seed';

	const usage = $derived(app.workspace.plan.usage);
	const invoices = $derived(app.workspace.plan.invoices);
	const members = $derived(app.workspace.members);

	const current = $derived(PLANS.find((entry) => entry.name === app.workspace.plan.plan) ?? PLANS[0]);
	const renewalLabel = $derived.by(() => {
		const renewal = app.workspace.plan.renewal;
		if (!renewal) return 'One-time 14-day pass · no active renewal date yet';
		const date = new Date(renewal);
		if (Number.isNaN(date.getTime())) return 'One-time 14-day pass · renewal date on file';
		return `One-time 14-day pass · expires ${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
	});
	const postPolicy = $derived(ui.admin ? 'Unlimited posts as super admin.' : 'Capped at 3 LinkedIn posts per day.');
	const features = $derived([
		...current.features,
		`${current.seats} seat${current.seats === 1 ? '' : 's'} included`,
		'Priority support + onboarding'
	] as const);

	const BILLING_PORTAL = 'https://ewinproject.org/checkout?source=linkedinpark';
	const WALLET_PORTAL = 'https://ewinproject.org/wallet';
</script>

<svelte:head><title>Billing · LinkedinPark</title></svelte:head>

<PageHeader
	eyebrow="Plan & billing"
	title="Two passes. One workspace."
	description={`Your ${current.name} pass covers every module for the full 14-day cycle. ${postPolicy} Usage, central receipts and renewal live here.`}
>
	{#snippet actions()}
		<span class="chip chip-mint"><Icon name="checkCircle" size={12} /> {app.workspace.plan.plan} · active</span>
		<a href="/app/wallet" class="btn btn-primary btn-sm"><Icon name="wallet" size={13} /> Affiliate wallet</a>
		<a href={BILLING_PORTAL} rel="external" class="btn btn-secondary btn-sm"><Icon name="external" size={13} /> Manage payment</a>
	{/snippet}
</PageHeader>

<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
	<MetricCard label="Plan" value={`₦${current.price.toLocaleString()}`} note={renewalLabel} icon="billing" accent="mint" />
	<MetricCard label="Seats" value="{app.workspace.seatsUsed}/{app.workspace.seats}" note={`${app.workspace.seats - app.workspace.seatsUsed} available to invite`} icon="leads" accent="blue" />
	<MetricCard label="AI runs this month" value={usage[0].used.toLocaleString()} note={`of ${usage[0].limit.toLocaleString()} included`} icon="spark" accent="lime" />
	<MetricCard label="Invoices" value={String(invoices.length)} note="All paid · no open balance" icon="check" accent="amber" />
</div>

<div class="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
	<div class="space-y-3">
		<section class="card p-5">
			<div class="flex items-center justify-between">
				<div class="text-[13px] font-semibold">Included in {current.name}</div>
				<span class="chip chip-mint !py-0.5 text-[8.5px]">All access</span>
			</div>
			<div class="mt-4 grid gap-2 sm:grid-cols-2">
				{#each features as feature}
					<div class="flex items-center gap-2.5 rounded-lg border border-line bg-panel-2/40 px-3 py-2.5">
						<span class="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-mint/10 text-mint">
							<Icon name="check" size={10} />
						</span>
						<div class="text-[11px] font-medium">{feature}</div>
					</div>
				{/each}
			</div>
		</section>

		<section class="card p-5">
			<div class="text-[13px] font-semibold">Usage this cycle</div>
			<div class="mt-4 space-y-3.5">
				{#each usage as item}
					{@const pct = Math.min(100, Math.round((item.used / item.limit) * 100))}
					<div>
						<div class="flex items-center justify-between text-[10.5px]">
							<span class="text-muted">{item.label}</span>
							<span class="font-mono text-[10px]"><span class="text-ink">{item.used.toLocaleString()}</span> / {item.limit.toLocaleString()}</span>
						</div>
						<div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/8">
							<div class={['h-full rounded-full', pct > 85 ? 'bg-amber' : 'bg-gradient-to-r from-mint to-blue']} style={`width:${pct}%`}></div>
						</div>
					</div>
				{/each}
			</div>
			<p class="mt-4 border-t border-line pt-3 text-[9.5px] leading-relaxed text-faint">Soft limits protect quality and cost. Nothing is metered overage — usage resets when you renew.</p>
		</section>

		<section class="card overflow-hidden">
			<div class="flex items-center justify-between border-b border-line px-5 py-4">
				<div class="text-[13px] font-semibold">Central receipts</div>
				<a href={WALLET_PORTAL} rel="external" class="text-[10px] text-mint hover:underline">E-WIN wallet <Icon name="external" size={10} class="inline" /></a>
			</div>
			{#if !invoices.length}
				<div class="px-5 py-6 text-center">
					<div class="mx-auto grid h-9 w-9 place-items-center rounded-lg bg-mint/8 text-mint"><Icon name="check" size={14} /></div>
					<p class="mt-2 text-[11px] font-medium">No local invoices</p>
					<p class="mx-auto mt-1 max-w-xs text-[9.5px] leading-relaxed text-faint">E-WIN issues every receipt centrally. Your payment history, VAT receipt and refund status live in the E-WIN wallet.</p>
					<a href={WALLET_PORTAL} rel="external" class="btn btn-secondary btn-sm mt-3">Open E-WIN wallet <Icon name="external" size={11} /></a>
				</div>
			{/if}
			<div class="divide-y divide-line">
				{#each invoices as invoice}
					<div class="flex items-center gap-3 px-5 py-3">
						<span class="grid h-8 w-8 place-items-center rounded-lg bg-mint/8 text-mint"><Icon name="check" size={13} /></span>
						<div class="min-w-0 flex-1">
							<div class="font-mono text-[10.5px] text-ink">{invoice.id}</div>
							<div class="text-[9px] text-faint">{new Date(invoice.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
						</div>
						<span class="chip chip-mint !py-0.5 text-[8px]">{invoice.status}</span>
						<span class="stat-number text-[13px]">${invoice.amount.toLocaleString()}</span>
						<a href={WALLET_PORTAL} rel="external" class="btn btn-ghost btn-sm !px-2" title="Open central receipt"><Icon name="external" size={13} /></a>
					</div>
				{/each}
			</div>
		</section>
	</div>

	<aside class="space-y-3">
		<section class="card-raised relative overflow-hidden p-5">
			<div class="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-mint/10 blur-3xl"></div>
			<div class="relative">
				<div class="flex items-center justify-between">
					<span class="chip chip-mint">{current.name}</span>
					<span class="font-mono text-[9px] uppercase tracking-wider text-faint">14-day</span>
				</div>
				<div class="mt-4 flex items-baseline gap-1.5">
					<span class="stat-number text-[36px] leading-none">₦{current.price.toLocaleString()}</span>
					<span class="text-[11px] text-muted">/ 14 days</span>
				</div>
				<div class="mt-1 text-[10px] text-faint">Access expires {new Date(app.workspace.plan.renewal).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
				<div class="my-4 divider"></div>
				<div class="space-y-2 text-[11px]">
					<div class="flex justify-between"><span class="text-muted">{current.name} · 14 days</span><span>₦{current.price.toLocaleString()}.00</span></div>
					<div class="flex justify-between"><span class="text-muted">VAT (7.5% where applicable)</span><span>₦0.00</span></div>
					<div class="flex justify-between font-medium"><span>Total</span><span>₦{current.price.toLocaleString()}.00</span></div>
				</div>
				<a href={BILLING_PORTAL} rel="external" class="btn btn-secondary btn-sm mt-4 w-full">Renewal settings <Icon name="external" size={12} /></a>
			</div>
		</section>

		<section class="card p-5">
			<div class="flex items-center justify-between">
				<div class="text-[13px] font-semibold">Team</div>
				<span class="font-mono text-[9px] text-faint">{app.workspace.seatsUsed} of {app.workspace.seats}</span>
			</div>
			<div class="mt-3 space-y-2">
				{#each members.slice(0, 6) as member}
					<div class="flex items-center gap-2.5">
						<span class="grid h-7 w-7 shrink-0 place-items-center rounded-full font-display text-[9px] font-semibold" style={`background:hsla(${member.hue},45%,25%,.9);color:hsl(${member.hue},70%,84%)`}>
							{member.name.split(' ').map((n: string) => n[0]).join('')}
						</span>
						<div class="min-w-0 flex-1">
							<div class="truncate text-[10.5px] font-medium">{member.name}</div>
							<div class="truncate text-[8.5px] text-faint">{member.email}</div>
						</div>
						<span class="chip !py-0.5 !px-2 text-[7.5px] {member.status === 'invited' ? 'chip-amber' : ''}">{member.role}</span>
					</div>
				{/each}
			</div>
			<a href="/app/settings" class="btn btn-secondary btn-sm mt-3 w-full"><Icon name="userPlus" size={12} /> Invite a teammate</a>
		</section>

		<section class="card p-4">
			<div class="flex items-start gap-3">
				<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue/10 text-blue"><Icon name="help" size={14} /></span>
				<div>
					<div class="text-[11.5px] font-medium">Priority support</div>
					<p class="mt-1 text-[10px] leading-relaxed text-muted">Full Access includes a dedicated channel and a 4-hour response target during business days.</p>
				</div>
			</div>
		</section>
	</aside>
</div>
