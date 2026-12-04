<script lang="ts">
	import { onMount } from 'svelte';
	import AppShell from '$lib/components/AppShell.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { notify } from '$lib/store.svelte';

	type Entry = {
		id: string;
		paymentId: string;
		commissionKobo: number;
		grossKobo: number;
		percent: number;
		buyerEmail: string;
		productId: string;
		status: string;
		createdAt: number;
	};
	type Downline = { name: string; code: string; joinedAt: number };
	type Payload = {
		ok?: boolean;
		error?: string;
		profile?: { ewinUserId: string; code: string; identitySource: string; sponsorCode: string | null; referralLink: string; centralUrl: string };
		wallet?: { availableKobo: number; lifetimeKobo: number; pendingKobo: number; commissionPercent: number; centralWalletConfigured: boolean; entries: Entry[] };
		downline?: Downline[];
	};

	let loading = $state(true);
	let syncing = $state(false);
	let error = $state('');
	let data = $state<Payload | null>(null);
	const profile = $derived(data?.profile);
	const wallet = $derived(data?.wallet);
	const entries = $derived(wallet?.entries ?? []);
	const downline = $derived(data?.downline ?? []);

	const naira = (kobo = 0) => '₦' + Math.round(kobo / 100).toLocaleString('en-NG');

	async function load() {
		loading = true;
		error = '';
		try {
			const response = await fetch('/api/affiliate/me', { headers: { accept: 'application/json' } });
			const payload = (await response.json()) as Payload;
			if (!response.ok || !payload.ok) throw new Error(payload.error || 'Could not load your wallet');
			data = payload;
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Could not load your wallet';
		} finally {
			loading = false;
		}
	}

	async function copy(value: string, label: string) {
		try {
			await navigator.clipboard.writeText(value);
			notify(`${label} copied`, 'mint');
		} catch {
			notify('Copy is blocked in this browser. Select the text manually.', 'amber');
		}
	}

	async function share() {
		if (!profile) return;
		const shareData = {
			title: 'Join me on LinkedinPark',
			text: 'Build your LinkedIn growth engine and earn 25% for life on every subscription payment your referrals make.',
			url: profile.referralLink
		};
		if (navigator.share) {
			try {
				await navigator.share(shareData);
				return;
			} catch {
				// user cancelled the native sheet
			}
		}
		await copy(profile.referralLink, 'Referral link');
	}

	async function syncWallet() {
		syncing = true;
		try {
			const response = await fetch('/api/affiliate/sync', { method: 'POST' });
			const payload = (await response.json()) as Payload;
			if (!response.ok) throw new Error(payload.error || 'Sync failed');
			await load();
			notify('Wallet synced with the E-WIN ledger', 'mint');
		} catch (cause) {
			notify(cause instanceof Error ? cause.message : 'Sync failed', 'amber');
		} finally {
			syncing = false;
		}
	}

	onMount(load);
</script>

<svelte:head><title>Affiliate Wallet · LinkedinPark</title></svelte:head>

<AppShell>
	<div class="mx-auto max-w-[1180px] px-4 pb-8 pt-4 sm:px-6 md:pt-6">
		<div class="flex flex-wrap items-end justify-between gap-3">
			<div>
				<div class="font-mono text-[9px] uppercase tracking-[0.18em] text-mint">Lifetime partner programme</div>
				<h1 class="mt-1 text-[24px] font-semibold tracking-[-0.035em] sm:text-[30px]">Affiliate wallet</h1>
				<p class="mt-1 max-w-xl text-[12px] leading-relaxed text-muted">25% of every Full Access subscription payment from your downline — the ₦5,000 pass and every renewal — credited automatically, for life.</p>
			</div>
			<button class="btn btn-secondary btn-sm" onclick={load} disabled={loading}><Icon name="refresh" size={13} class={loading ? 'animate-spin' : ''} /> Refresh</button>
		</div>

		{#if loading}
			<div class="mt-5 grid gap-3 sm:grid-cols-3">
				{#each [0, 1, 2] as item}
					<div class="card h-[112px] animate-pulse p-4" aria-hidden="true"><div class="h-2 w-20 rounded bg-ink/8"></div><div class="mt-4 h-7 w-28 rounded bg-ink/8"></div></div>
				{/each}
			</div>
		{:else if error}
			<div class="card mt-5 p-5">
				<div class="flex items-center gap-2 text-rose"><Icon name="alert" size={15} /><span class="text-[13px] font-semibold">Wallet unavailable</span></div>
				<p class="mt-2 text-[11.5px] text-muted">{error}</p>
				<button class="btn btn-primary btn-sm mt-3" onclick={load}>Try again</button>
			</div>
		{:else if profile && wallet}
			<div class="mt-5 grid gap-3 sm:grid-cols-3">
				<div class="card relative overflow-hidden p-4">
					<div class="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-mint/12 blur-2xl"></div>
					<div class="font-mono text-[9px] uppercase tracking-[0.15em] text-faint">Available now</div>
					<div class="stat-number mt-2 text-[30px] leading-none text-mint">{naira(wallet.availableKobo)}</div>
					<div class="mt-2 text-[10px] text-faint">{wallet.centralWalletConfigured ? 'Settled in your E-WIN wallet' : 'Held in ledger · E-WIN wallet not connected'}</div>
				</div>
				<div class="card p-4">
					<div class="font-mono text-[9px] uppercase tracking-[0.15em] text-faint">Lifetime earned</div>
					<div class="stat-number mt-2 text-[30px] leading-none">{naira(wallet.lifetimeKobo)}</div>
					<div class="mt-2 text-[10px] text-faint">{entries.length} commission{entries.length === 1 ? '' : 's'} · {wallet.commissionPercent}% per sale</div>
				</div>
				<div class="card p-4">
					<div class="font-mono text-[9px] uppercase tracking-[0.15em] text-faint">Pending sync</div>
					<div class="stat-number mt-2 text-[30px] leading-none" class:text-amber={wallet.pendingKobo > 0}>{naira(wallet.pendingKobo)}</div>
					<div class="mt-2 flex items-center gap-2 text-[10px] text-faint">
						<span>{downline.length} downline</span>
						{#if wallet.pendingKobo > 0 && wallet.centralWalletConfigured}
							<button class="text-amber hover:underline" onclick={syncWallet} disabled={syncing}>{syncing ? 'Syncing…' : 'Sync now'}</button>
						{:else if wallet.pendingKobo > 0}
							<span class="text-amber">awaiting E-WIN wallet</span>
						{/if}
					</div>
				</div>
			</div>

			<div class="mt-3 grid gap-3 lg:grid-cols-[1.1fr_.9fr]">
				<section class="card overflow-hidden">
					<div class="border-b border-line p-4">
						<div class="flex items-center gap-2"><Icon name="link" size={14} class="text-mint" /><span class="text-[12.5px] font-semibold">Your referral link</span></div>
						<p class="mt-1 text-[10.5px] leading-relaxed text-muted">Anyone who joins through this link is permanently attributed to your E-WIN user ID.</p>
						<div class="mt-3 flex flex-col gap-2 sm:flex-row">
							<input class="input min-w-0 flex-1 font-mono text-[10px]" readonly value={profile.referralLink} aria-label="Referral link" />
							<div class="flex gap-2">
								<button class="btn btn-secondary btn-sm flex-1 sm:flex-none" onclick={() => copy(profile.referralLink, 'Referral link')}><Icon name="copy" size={12} /> Copy</button>
								<button class="btn btn-primary btn-sm flex-1 sm:flex-none" onclick={share}><Icon name="send" size={12} /> Share</button>
							</div>
						</div>
						<div class="mt-3 flex flex-wrap items-center gap-2">
							<span class="chip !py-0.5 font-mono text-[9px]">{profile.code}</span>
							<button class="text-[9.5px] text-faint hover:text-ink" onclick={() => copy(profile.ewinUserId, 'E-WIN user ID')}>ID · {profile.ewinUserId}</button>
							<span class="chip !py-0.5 text-[8.5px]" class:chip-mint={profile.identitySource === 'central'} class:chip-amber={profile.identitySource !== 'central'}>{profile.identitySource === 'central' ? 'E-WIN linked' : 'local fallback'}</span>
						</div>
						{#if profile.sponsorCode}
							<div class="mt-3 rounded-lg border border-line bg-panel-2/60 px-3 py-2 text-[10px] text-muted">You joined through <span class="font-mono text-ink">{profile.sponsorCode}</span> · your sponsor earns 25% of your subscription payments, for life.</div>
						{/if}
					</div>
					<div class="p-4">
						<div class="flex items-center justify-between">
							<span class="text-[12px] font-semibold">How the 25% works</span>
							<span class="chip chip-mint !py-0.5 text-[8.5px]">lifetime</span>
						</div>
						<div class="mt-3 space-y-2.5">
							{#each [
								{ n: '01', t: 'Share your link', d: 'Send your referral link to creators, operators and teams.' },
								{ n: '02', t: 'They subscribe to Full Access', d: 'Every successful NGN subscription payment on their account — initial pass and renewals — is tracked to their E-WIN ID.' },
								{ n: '03', t: 'You earn 25%, automatically', d: 'The commission lands in your wallet and mirrors to the central E-WIN ledger. No cap, no expiry.' }
							] as step}
								<div class="flex gap-2.5">
									<span class="mt-0.5 font-mono text-[8.5px] text-mint">{step.n}</span>
									<div><div class="text-[11px] font-medium">{step.t}</div><div class="mt-0.5 text-[10px] leading-relaxed text-faint">{step.d}</div></div>
								</div>
							{/each}
						</div>
					</div>
				</section>

				<section class="card overflow-hidden">
					<div class="flex items-center justify-between border-b border-line px-4 py-3">
						<span class="text-[12.5px] font-semibold">Your downline</span>
						<span class="chip !py-0.5 text-[8.5px]">{downline.length}</span>
					</div>
					<div class="max-h-[280px] divide-y divide-line overflow-y-auto scroll-thin">
						{#each downline as member}
							<div class="flex items-center gap-3 px-4 py-3">
								<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-mint/20 bg-mint/8 font-display text-[11px] font-semibold text-mint">{member.name.slice(0, 1).toUpperCase()}</span>
								<div class="min-w-0 flex-1">
									<div class="truncate text-[11px] font-medium">{member.name}</div>
									<div class="font-mono text-[8.5px] text-faint">{member.code} · joined {new Date(member.joinedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
								</div>
								<span class="chip chip-mint !py-0 text-[8px]">25% active</span>
							</div>
						{:else}
							<div class="px-4 py-10 text-center">
								<div class="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-mint/8 text-mint"><Icon name="users" size={18} /></div>
								<div class="mt-2 text-[11.5px] font-medium">No downline yet</div>
								<p class="mx-auto mt-1 max-w-[230px] text-[10px] leading-relaxed text-faint">Share your link. The first person who joins through it appears here instantly.</p>
							</div>
						{/each}
					</div>
					<div class="border-t border-line bg-panel-2/40 px-4 py-3">
						<div class="flex items-center gap-2 text-[9.5px] text-faint"><Icon name="shieldCheck" size={11} class="text-mint" /> Direct sponsor attribution · tamper-resistant · payment-idempotent</div>
					</div>
				</section>
			</div>

			<section class="card mt-3 overflow-hidden">
				<div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
					<div>
						<div class="text-[12.5px] font-semibold">Commission ledger</div>
						<div class="mt-0.5 text-[9.5px] text-faint">Every payment, one immutable row. Replays never double-credit.</div>
					</div>
					<button class="btn btn-ghost btn-sm" onclick={syncWallet} disabled={syncing || !wallet.centralWalletConfigured} title={wallet.centralWalletConfigured ? 'Retry central wallet credits' : 'E-WIN wallet credit endpoint is not configured'}><Icon name="refresh" size={12} class={syncing ? 'animate-spin' : ''} /> Sync</button>
				</div>
				<div class="divide-y divide-line">
					{#each entries as entry}
						<div class="grid grid-cols-[1fr_auto] items-center gap-2 px-4 py-3 sm:grid-cols-[1.2fr_1fr_auto_auto]">
							<div class="min-w-0">
								<div class="truncate text-[11px] font-medium">Subscription · {entry.productId}</div>
								<div class="truncate font-mono text-[8.5px] text-faint">{entry.paymentId} · {new Date(entry.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
							</div>
							<div class="hidden text-[10px] text-muted sm:block">Sale {naira(entry.grossKobo)} · {entry.percent}%</div>
							<div class="text-right text-[12px] font-semibold text-mint">+{naira(entry.commissionKobo)}</div>
							<div class="flex justify-end">
								<span class="chip !py-0 text-[8px]" class:chip-mint={entry.status === 'credited'} class:chip-amber={entry.status !== 'credited'}>{entry.status === 'credited' ? 'in E-WIN' : entry.status === 'retry' ? 'retrying' : 'in wallet'}</span>
							</div>
						</div>
					{:else}
						<div class="px-4 py-10 text-center">
							<div class="text-[11.5px] font-medium">Your first commission is waiting</div>
							<p class="mx-auto mt-1 max-w-[300px] text-[10px] leading-relaxed text-faint">When someone in your downline pays for Full Access — or renews — 25% appears here automatically.</p>
						</div>
					{/each}
				</div>
			</section>

			<p class="mt-3 text-[9.5px] leading-relaxed text-faint">Payouts settle in NGN to your central E-WIN wallet. LinkedinPark keeps the local ledger of record and retries central sync automatically when the wallet service is unavailable.</p>
		{/if}
	</div>
</AppShell>
