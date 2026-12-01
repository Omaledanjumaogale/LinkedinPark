<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from './Icon.svelte';
	import { installAvailable, isIos, isStandalone, onInstallAvailability, promptInstall } from '$lib/pwa';
	import { notify } from '$lib/store.svelte';

	let available = $state(false);
	let ios = $state(false);
	let installed = $state(false);
	let installing = $state(false);

	onMount(() => {
		ios = isIos();
		installed = isStandalone();
		const unsubscribe = onInstallAvailability((value) => (available = value));
		const media = window.matchMedia('(display-mode: standalone)');
		const sync = () => (installed = isStandalone());
		media.addEventListener('change', sync);
		return () => {
			unsubscribe();
			media.removeEventListener('change', sync);
		};
	});

	async function install() {
		installing = true;
		try {
			const outcome = await promptInstall();
			if (outcome === 'accepted') {
				installed = true;
				notify('LinkedinPark installed. Open it from your home screen.', 'mint');
			} else if (outcome === 'unavailable') {
				notify('Use your browser menu and choose “Install app” or “Add to Home Screen”.', 'blue');
			}
		} finally {
			installing = false;
		}
	}
</script>

<section class="card p-4 sm:p-5">
	<div class="flex items-start gap-3">
		<span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-mint/20 to-blue/10 text-mint">
			<Icon name={installed ? 'checkCircle' : 'download'} size={18} />
		</span>
		<div class="min-w-0 flex-1">
			<div class="flex flex-wrap items-center gap-2">
				<h2 class="text-[13px] font-semibold">Install LinkedinPark</h2>
				<span class="chip !py-0.5 text-[8.5px]">{installed ? 'Installed' : 'PWA'}</span>
			</div>
			<p class="mt-1 text-[11px] leading-relaxed text-muted">
				Run the workspace full-screen from your home screen or desktop. Same account, same data, faster launch, offline fallback.
			</p>

			{#if installed}
				<div class="mt-3 flex items-center gap-2 rounded-lg border border-mint/20 bg-mint/6 px-3 py-2 text-[10.5px] text-mint">
					<Icon name="checkCircle" size={12} /> You are using the installed app.
				</div>
			{:else if ios}
				<ol class="mt-3 space-y-1.5 text-[10.5px] leading-relaxed text-muted">
					<li class="flex gap-2"><span class="font-mono text-[9px] text-mint">1</span> Open this page in Safari.</li>
					<li class="flex gap-2"><span class="font-mono text-[9px] text-mint">2</span> Tap the Share button, then <span class="text-ink">Add to Home Screen</span>.</li>
					<li class="flex gap-2"><span class="font-mono text-[9px] text-mint">3</span> Tap <span class="text-ink">Add</span>. Launch LinkedinPark from the new icon.</li>
				</ol>
				<p class="mt-2 font-mono text-[8.5px] uppercase tracking-[0.1em] text-faint">iOS installs from Safari only</p>
			{:else}
				<button class="btn btn-primary btn-sm mt-3" onclick={install} disabled={installing || !available}>
					{#if installing}<Icon name="refresh" size={12} class="animate-spin" /> Installing…{:else}<Icon name="download" size={12} /> Install app{/if}
				</button>
				<p class="mt-2 text-[9.5px] leading-relaxed text-faint">
					If the button is unavailable, open your browser menu and choose “Install app” or “Add to Home Screen”.
				</p>
			{/if}
		</div>
	</div>
</section>