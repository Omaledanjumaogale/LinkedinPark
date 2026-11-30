import { browser } from '$app/environment';
import { ConvexHttpClient } from 'convex/browser';
import type { AppState } from '$lib/types';

/**
 * Live sync layer.
 *
 * The demo ships with rich seeded (mock) data. Sync always runs in the
 * browser: the primary transport is the same-origin R2-backed endpoint
 * (`/api/sync/state/[slug]`) — bulk data belongs on Cloudflare R2, not in the
 * Convex database. Convex `sync:pullState` / `sync:pushState` remain as a
 * fallback transport when PUBLIC_CONVEX_URL is baked into the build. Whichever
 * transport responds, a newer stored snapshot replaces the local mock.
 */

const PUBLIC_CONVEX_URL = import.meta.env.PUBLIC_CONVEX_URL as string | undefined;

export const APP_SLUG = 'linkedinpark';

let client: ConvexHttpClient | null = null;

function getClient(): ConvexHttpClient | null {
	if (!PUBLIC_CONVEX_URL) return null;
	if (!client) client = new ConvexHttpClient(PUBLIC_CONVEX_URL);
	return client;
}

/**
 * Client sync is always attempted in the browser: the primary transport is the
 * same-origin `/api/sync/state/[slug]` endpoint (R2-backed), which needs no
 * build-time environment. PUBLIC_CONVEX_URL only enables the legacy Convex
 * fallback and is therefore optional — it is frequently NOT baked into the
 * client bundle, so it must never be the gate for syncing.
 */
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

/**
 * Transport strategy (aligned with the cost-control architecture):
 *
 * 1. Primary — same-origin `/api/sync/state/[slug]`, backed by the Cloudflare
 *    R2 `linkedinpark-state` bucket. Large snapshots are bulk data and belong
 *    on R2 (free storage, zero egress), not in the Convex database.
 * 2. Fallback — Convex `sync:pullState` / `sync:pushState`, used when the R2
 *    endpoint is unavailable (e.g. missing binding) so nothing breaks.
 */
export async function pullWorkspaceState(): Promise<PullResult> {
	try {
		const response = await fetch(`/api/sync/state/${APP_SLUG}`, { headers: { accept: 'application/json' } });
		if (response.ok) {
			const data = (await response.json()) as Envelope;
			if (data.available && data.state) {
				return { available: true, state: data.state, updatedAt: data.updatedAt, updatedBy: data.updatedBy };
			}
			return { available: false, state: null };
		}
	} catch {
		// fall through to Convex
	}
	const api = getClient();
	if (!api) return { available: false, state: null };
	try {
		const result = await api.query('sync:pullState' as never, { slug: APP_SLUG } as never);
		const data = result as { state?: unknown; updatedAt?: number; updatedBy?: string } | null;
		if (data?.state) {
			return { available: true, state: data.state, updatedAt: data.updatedAt, updatedBy: data.updatedBy };
		}
		return { available: false, state: null };
	} catch {
		return { available: false, state: null };
	}
}

/**
 * Plain-JSON deep copy of the workspace state. `$state.snapshot()` is NOT
 * available in a plain `.ts` module (only `.svelte.ts`), and `structuredClone`
 * rejects Svelte state proxies — so a JSON round-trip is the portable way to
 * detach reactivity before transport.
 */
function plainSnapshot(state: AppState): AppState {
	return JSON.parse(JSON.stringify(state)) as AppState;
}

/** Returns true when a transport accepted the snapshot. */
export async function pushWorkspaceState(state: AppState, updatedBy: string): Promise<boolean> {
	try {
		const response = await fetch(`/api/sync/state/${APP_SLUG}`, {
			method: 'PUT',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ state: plainSnapshot(state), updatedBy })
		});
		if (response.ok) return true;
		// Diagnosable in the browser console (and preview console capture):
		console.warn(`[sync] R2 state push rejected (HTTP ${response.status})`);
	} catch (error) {
		console.warn('[sync] R2 state push failed:', String(error).slice(0, 120));
	}
	const api = getClient();
	if (!api) return false;
	try {
		await api.mutation('sync:pushState' as never, {
			slug: APP_SLUG,
			state: plainSnapshot(state),
			updatedBy
		} as never);
		return true;
	} catch (error) {
		// Sync is best-effort; the workspace keeps working locally.
		console.warn('[sync] Convex state push failed:', String(error).slice(0, 120));
		return false;
	}
}

/**
 * Cheap deterministic fingerprint of the workspace snapshot. Persisting is
 * hash-gated on this: if nothing changed since the last successful push, the
 * mutation is skipped entirely. That removes the "republish on every write
 * even when unchanged" pattern that dominated Convex write volume.
 */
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
	// Instance registration writes a row on the backend. Browsers re-hydrate on
	// every visit, so gate it to once per site per 24h instead of every hydrate.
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
