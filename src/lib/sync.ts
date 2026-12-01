import { browser } from '$app/environment';
import type { AppState } from '$lib/types';

/**
 * Workspace sync.
 *
 * R2 through the same-origin endpoint is the only source of truth. The
 * endpoint authenticates the signed session and derives the storage key from
 * the user id, so clients cannot choose another workspace's slug. Convex is
 * mirrored server-side and retried by the cron dispatcher; it is never needed
 * for a page load or a save.
 */

const PUBLIC_CONVEX_URL = import.meta.env.PUBLIC_CONVEX_URL as string | undefined;

export function syncConfigured(): boolean {
	return browser;
}

export type PullResult = { available: boolean; state: unknown; updatedAt?: number; updatedBy?: string };

type Envelope = {
	ok?: boolean;
	available?: boolean;
	state?: unknown;
	updatedAt?: number;
	updatedBy?: string;
};

export async function pullWorkspaceState(): Promise<PullResult> {
	try {
		const response = await fetch('/api/workspace/state', {
			headers: { accept: 'application/json' },
			credentials: 'same-origin'
		});
		if (!response.ok) return { available: false, state: null };
		const data = (await response.json()) as Envelope;
		if (data.available && data.state) {
			return { available: true, state: data.state, updatedAt: data.updatedAt, updatedBy: data.updatedBy };
		}
	} catch {
		// Offline: the local per-user cache keeps the workspace usable.
	}
	return { available: false, state: null };
}

/** Plain-JSON copy detached from Svelte state proxies. */
function plainSnapshot(state: AppState): AppState {
	return JSON.parse(JSON.stringify(state)) as AppState;
}

/** Returns true when R2 accepted the snapshot. */
export async function pushWorkspaceState(state: AppState, updatedBy: string): Promise<boolean> {
	try {
		const response = await fetch('/api/workspace/state', {
			method: 'PUT',
			headers: { 'content-type': 'application/json' },
			credentials: 'same-origin',
			body: JSON.stringify({ state: plainSnapshot(state), updatedBy })
		});
		if (response.ok) return true;
		console.warn(`[sync] workspace push rejected (HTTP ${response.status})`);
	} catch (error) {
		console.warn('[sync] workspace push failed:', String(error).slice(0, 120));
	}
	return false;
}

/** Cheap deterministic fingerprint used to suppress unchanged writes. */
export function stateFingerprint(state: unknown): string {
	try {
		const json = JSON.stringify(state);
		let h = 5381;
		for (let i = 0; i < json.length; i++) {
			h = ((h << 5) + h + json.charCodeAt(i)) | 0;
		}
		return `${(h >>> 0).toString(36)}:${json.length}`;
	} catch {
		return '';
	}
}

export async function registerEcosystemInstance(siteUrl: string, version: string): Promise<void> {
	const base = PUBLIC_CONVEX_URL?.replace('.convex.cloud', '.convex.site');
	if (!base) return;
	const REG_KEY = 'linkedinpark.registered';
	try {
		const last = Number(localStorage.getItem(REG_KEY) ?? 0);
		if (Date.now() - last < 24 * 3600_000) return;
		localStorage.setItem(REG_KEY, String(Date.now()));
	} catch {
		// storage unavailable; register anyway rather than never
	}
	try {
		await fetch(`${base}/api/ecosystem/register`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				app: 'linkedinpark',
				siteUrl,
				version,
				capabilities: ['content', 'research', 'leads', 'profile', 'automations', 'ai', 'billing']
			})
		});
	} catch {
		// registration is retried on the next hydrate
	}
}
