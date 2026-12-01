import { browser } from '$app/environment';

type InstallPromptEvent = Event & {
	prompt: () => Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

let deferredPrompt: InstallPromptEvent | null = null;
const listeners = new Set<(available: boolean) => void>();

function emit(): void {
	for (const listener of listeners) listener(Boolean(deferredPrompt));
}

if (browser) {
	window.addEventListener('beforeinstallprompt', (event) => {
		event.preventDefault();
		deferredPrompt = event as InstallPromptEvent;
		emit();
	});
	window.addEventListener('appinstalled', () => {
		deferredPrompt = null;
		emit();
	});
}

export function onInstallAvailability(listener: (available: boolean) => void): () => void {
	listeners.add(listener);
	listener(Boolean(deferredPrompt));
	return () => listeners.delete(listener);
}

export function installAvailable(): boolean {
	return Boolean(deferredPrompt);
}

export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
	if (!deferredPrompt) return 'unavailable';
	await deferredPrompt.prompt();
	const choice = await deferredPrompt.userChoice;
	deferredPrompt = null;
	emit();
	return choice.outcome;
}

export function isStandalone(): boolean {
	if (!browser) return false;
	return window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}

export function isIos(): boolean {
	if (!browser) return false;
	return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function registerPwa(): void {
	if (!browser || !('serviceWorker' in navigator)) return;
	if (!import.meta.env.PROD) return;
	const register = () => {
		navigator.serviceWorker
			.register('/sw.js', { scope: '/' })
			.then((registration) => {
				window.setInterval(() => void registration.update().catch(() => undefined), 60 * 60 * 1000);
			})
			.catch((error) => console.warn('[pwa] service worker registration failed', String(error).slice(0, 120)));
	};
	if (document.readyState === 'complete') register();
	else window.addEventListener('load', register, { once: true });
}