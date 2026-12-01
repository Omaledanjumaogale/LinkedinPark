<script lang="ts">
	import Modal from './Modal.svelte';
	import Icon from './Icon.svelte';
	import { manualLinkedInPush, notify, pushToLinkedIn } from '$lib/store.svelte';
	import { fetchLinkedInStatus, startLinkedInConnect, type LinkedInStatus } from '$lib/linkedin-client';

	type Props = {
		open: boolean;
		text: string;
		postId?: string;
		title?: string;
		onclose: () => void;
		onpublished?: (permalink?: string | null) => void;
	};

	let { open, text, postId, title = 'Publish to LinkedIn', onclose, onpublished }: Props = $props();

	let status = $state<LinkedInStatus | null>(null);
	let checking = $state(true);
	let pushing = $state(false);
	let connecting = $state(false);
	let copied = $state(false);
	let mediaUrl = $state('');
	let mediaAlt = $state('');

	const activePage = $derived(status?.organizations?.find((page) => page.id === status?.activeOrganizationId) ?? null);

	async function refresh() {
		if (!open) return;
		checking = true;
		try {
			status = await fetchLinkedInStatus();
		} catch (error) {
			status = {
				ok: false,
				configured: true,
				connected: false,
				error: error instanceof Error ? error.message : String(error),
				quota: { limit: 3, used: 0, remaining: 3 }
			};
		}
		checking = false;
	}

	$effect(() => {
		if (open) void refresh();
	});

	async function connect() {
		connecting = true;
		try {
			const { redirectUrl } = await startLinkedInConnect();
			window.location.assign(redirectUrl);
		} catch (error) {
			notify(error instanceof Error ? error.message : 'Could not start LinkedIn sign-in', 'rose');
			connecting = false;
		}
	}

	async function push() {
		pushing = true;
		const trimmedMedia = mediaUrl.trim();
		const result = await pushToLinkedIn(
			text,
			postId,
			trimmedMedia ? { url: trimmedMedia, altText: mediaAlt.trim() || undefined } : null
		);
		pushing = false;
		if (result.ok) {
			notify(result.permalink ? 'Published — view it on LinkedIn' : 'Published to your Company Page');
			onpublished?.(result.permalink ?? null);
			onclose();
		} else if (result.needsConnect) {
			notify(result.error ?? 'Connect LinkedIn and select a Company Page first', 'amber');
			await refresh();
		} else {
			notify(result.error ?? 'LinkedIn publish failed', 'rose');
			await refresh();
		}
	}

	async function manual() {
		copied = true;
		await manualLinkedInPush(text);
	}

	function copyOnly() {
		void navigator.clipboard
			.writeText(text)
			.then(() => {
				copied = true;
				notify('Post copied to clipboard');
			})
			.catch(() => notify('Copy failed — select the text manually', 'amber'));
	}
</script>

<Modal open={open} {title} description="Publish to a LinkedIn Company Page through Composio." onclose={onclose}>
	{#if checking}
		<div class="flex items-center gap-2 text-[11.5px] text-muted"><Icon name="refresh" size={13} class="animate-spin" /> Checking connection…</div>
	{:else if status?.connected}
		<div class="rounded-xl border border-mint/25 bg-mint/8 p-3.5">
			<div class="flex items-center gap-2.5">
				<span class="grid h-8 w-8 place-items-center rounded-full bg-mint/15 text-mint"><Icon name="checkCircle" size={15} /></span>
				<div class="min-w-0 flex-1">
					<div class="truncate text-[12px] font-medium text-ink">Publishing as {activePage?.name ?? 'your Company Page'}</div>
					<div class="italic text-[10px] text-faint">
						{#if activePage?.vanityName}linkedin.com/company/{activePage.vanityName}{:else}Company Page · organisation admin{/if}
					</div>
				</div>
				<span class="chip chip-mint !py-0.5 text-[8px]">{status.quota.unlimited ? 'Unlimited' : `${status.quota.used}/${status.quota.limit} today`}</span>
			</div>
			{#if status.warning}
				<div class="mt-2 text-[9px] leading-relaxed text-amber">{status.warning}</div>
			{/if}
		</div>
		<div class="mt-3.5">
			<div class="label">Post text</div>
			<textarea class="input mt-1 h-36 resize-none font-[14px] leading-relaxed" readonly value={text}></textarea>
			<div class="mt-1 flex items-center justify-between font-mono text-[9px] text-faint">
				<span>{text.length} / 3000</span>
				<span>{status.quota.unlimited ? 'Super admin · no daily post limit' : `${status.quota.remaining} of ${status.quota.limit} posts left in the rolling 24-hour window`}</span>
			</div>
		</div>
		<div class="mt-3 grid gap-2 sm:grid-cols-[1.4fr_1fr]">
			<label class="block">
				<span class="label">Image URL <span class="normal-case text-faint">(optional)</span></span>
				<input
					class="input mt-1"
					type="url"
					inputmode="url"
					placeholder="https://cdn.example.com/card.png"
					bind:value={mediaUrl}
					disabled={pushing}
				/>
			</label>
			<label class="block">
				<span class="label">Alt text <span class="normal-case text-faint">(optional)</span></span>
				<input class="input mt-1" type="text" maxlength="300" placeholder="Describe the image" bind:value={mediaAlt} disabled={pushing} />
			</label>
		</div>
		<p class="mt-1 text-[9px] leading-relaxed text-faint">
			Public HTTPS JPEG, PNG or GIF up to 8 MB. One image per post. The upload is verified before the post is published, and a failed
			upload never consumes one of the three daily slots.
		</p>
		{#if status.error}
			<div class="mt-2 rounded-lg border border-danger/25 bg-danger/8 px-3 py-2 text-[9.5px] leading-relaxed text-danger">{status.error}</div>
		{/if}
		<div class="mt-3 flex flex-col gap-2 sm:flex-row">
			<button class="btn btn-primary flex-1" onclick={push} disabled={pushing || text.length > 3000 || (!status.quota.unlimited && status.quota.remaining <= 0)}>
				{#if pushing}<Icon name="refresh" size={13} class="animate-spin" /> Publishing…{:else}<Icon name="send" size={13} /> Publish to Company Page{/if}
			</button>
			<button class="btn btn-secondary" onclick={copyOnly}><Icon name={copied ? 'check' : 'copy'} size={13} /> {copied ? 'Copied' : 'Copy only'}</button>
		</div>
		{#if !status.quota.unlimited && status.quota.remaining <= 0}
			<p class="mt-2 text-[9px] leading-relaxed text-amber">
				The 3-post limit for this rolling 24-hour window is used. Publishing becomes available when the oldest post exits the window.
			</p>
		{/if}
	{:else}
		<div class="rounded-xl border border-line bg-panel/60 p-3.5">
			<div class="flex items-center gap-2.5">
				<span class="grid h-8 w-8 place-items-center rounded-full bg-blue/10 text-blue"><Icon name="link" size={15} /></span>
				<div class="min-w-0 flex-1">
					<div class="text-[12px] font-medium text-ink">
						{status?.requiresAuth ? 'Sign in to continue' : status?.configured ? 'LinkedIn not connected' : 'Composio is not configured'}
					</div>
					<div class="text-[10px] leading-relaxed text-muted">
						{#if status?.requiresAuth}
							Sign in to connect LinkedIn and publish to your Company Page.
						{:else if status?.configured}
							Connect an administrator account. The OAuth flow is hosted by Composio; no LinkedIn token is stored by LinkedinPark.
						{:else}
							LinkedIn publishing is not set up on this deployment yet. Open integration settings to finish the Composio
							configuration.
						{/if}
					</div>
				</div>
			</div>
			{#if status?.requiresAuth}
				<a href="/login?returnTo=/app/studio" class="btn btn-primary mt-3 w-full"><Icon name="lock" size={13} /> Sign in</a>
			{:else if status?.configured}
				<button class="btn btn-primary mt-3 w-full" onclick={connect} disabled={connecting}>
					<Icon name="link" size={13} /> {connecting ? 'Opening LinkedIn…' : 'Connect LinkedIn'}
				</button>
			{:else}
				<a href="/app/settings" class="btn btn-ghost btn-sm mt-2 w-full">Open integration settings <Icon name="arrowRight" size={12} /></a>
			{/if}
			{#if status?.error}<div class="mt-2 text-[9px] leading-relaxed text-amber">{status.error}</div>{/if}
		</div>
		<div class="mt-3">
			<div class="label">Post text</div>
			<textarea class="input mt-1 h-32 resize-none font-[14px] leading-relaxed" readonly value={text}></textarea>
		</div>
		<button class="btn btn-secondary mt-3 w-full" onclick={manual}>
			<Icon name="external" size={13} /> Manual push — copy &amp; open LinkedIn
		</button>
	{/if}
</Modal>
