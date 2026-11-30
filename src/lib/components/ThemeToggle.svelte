<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from './Icon.svelte';

	type Props = { class?: string };
	let { class: className = '' }: Props = $props();

	let theme = $state<'light' | 'dark'>('light');

	onMount(() => {
		theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
	});

	function apply(next: 'light' | 'dark') {
		theme = next;
		document.documentElement.dataset.theme = next;
		document.documentElement.style.colorScheme = next;
		try {
			localStorage.setItem('linkedinpark.theme', next);
		} catch {
			// private mode — the session still switches
		}
		const meta = document.querySelector('meta[name="theme-color"]');
		if (meta) meta.setAttribute('content', next === 'dark' ? '#070a0f' : '#f6f7fb');
	}

	function toggle() {
		apply(theme === 'dark' ? 'light' : 'dark');
	}
</script>

<button
	type="button"
	class={['theme-toggle', className]}
	onclick={toggle}
	aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
	title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
	aria-pressed={theme === 'dark'}
>
	<Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
</button>
