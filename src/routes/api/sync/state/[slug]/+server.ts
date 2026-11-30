import type { RequestHandler } from './$types';
import { mirrorWorkspaceState } from '$lib/server/convex-sync';

const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), {
		status,
		// State must never be served from an intermediate cache: a stale
		// snapshot at a different colo would silently resurrect old data.
		headers: {
			'content-type': 'application/json',
			'cache-control': 'no-store, max-age=0'
		}
	});

/**
 * Workspace-state sync on the R2 bulk-data plane.
 *
 * Full workspace snapshots are large, frequently rewritten documents — exactly
 * the traffic the Convex free tier cannot absorb. They live in R2
 * (`linkedinpark-state` bucket, bound as `linkedinpark_state`), which has 10GB
 * of free storage and zero egress fees. Convex retains only the thin control
 * plane: accounts, sessions, entitlements, LinkedIn tokens, quotas.
 *
 * Semantics match the previous `sync:pullState` / `sync:pushState` Convex
 * functions, so the client can use either transport transparently.
 *
 * NOTE: responses are always HTTP 200 with a JSON envelope — the custom-domain
 * edge replaces 5xx bodies with a Cloudflare error page, so failures travel
 * inside the payload.
 */

type StateEnvelope = {
	ok: boolean;
	available?: boolean;
	state?: unknown;
	updatedAt?: number;
	updatedBy?: string;
	mirror?: 'synced' | 'queued' | 'skipped';
	error?: string;
};

const MAX_BYTES = 1024 * 1024; // 1 MiB guard for snapshot writes

function bucket(env: Partial<Record<string, unknown>>): R2Bucket | null {
	const b = env.linkedinpark_state;
	return b && typeof (b as R2Bucket).get === 'function' ? (b as R2Bucket) : null;
}

function stateKey(slug: string): string {
	return `workspace-state/${slug.replace(/[^a-z0-9-]/gi, '')}.json`;
}

export const GET: RequestHandler = async ({ platform, params }) => {
	const b = bucket(platform?.env ?? {});
	if (!b) {
		return json({
			ok: true,
			available: false,
			error: 'R2 binding (linkedinpark_state) is not available in this environment'
		} satisfies StateEnvelope);
	}
	const key = stateKey(params.slug ?? 'linkedinpark');
	const object = await b.get(key);
	if (!object) return json({ ok: true, available: false } satisfies StateEnvelope);
	const meta = (object.customMetadata ?? {}) as Record<string, string>;
	const state = (await object.json()) as unknown;
	return json({
		ok: true,
		available: true,
		state,
		updatedAt: Number(meta.updatedAt) || object.uploaded.getTime(),
		updatedBy: meta.updatedBy || 'unknown'
	} satisfies StateEnvelope);
};

export const PUT: RequestHandler = async ({ platform, params, request }) => {
	const b = bucket(platform?.env ?? {});
	if (!b) {
		return json({
			ok: false,
			error: 'R2 binding (linkedinpark_state) is not available in this environment'
		} satisfies StateEnvelope);
	}
	const slug = (params.slug ?? 'linkedinpark').replace(/[^a-z0-9-]/gi, '');
	let body: { state?: unknown; updatedBy?: string };
	try {
		body = (await request.json()) as { state?: unknown; updatedBy?: string };
	} catch {
		return json({ ok: false, error: 'Body must be JSON { state, updatedBy }' } satisfies StateEnvelope);
	}
	if (!body?.state || typeof body.state !== 'object') {
		return json({ ok: false, error: 'state object is required' } satisfies StateEnvelope);
	}
	const raw = JSON.stringify(body.state);
	if (raw.length > MAX_BYTES) {
		return json({ ok: false, error: `snapshot too large (${raw.length} bytes)` } satisfies StateEnvelope);
	}
	const key = stateKey(slug);
	const updatedAt = Date.now();
	const updatedBy = String(body.updatedBy ?? 'unknown').slice(0, 200);
	// Single-key overwrite: the latest snapshot replaces the previous one, so
	// storage stays constant no matter how often the workspace is edited.
	await b.put(key, raw, {
		customMetadata: { updatedAt: String(updatedAt), updatedBy }
	});
	// Mirror to Convex when it is reachable; otherwise the snapshot is queued in
	// R2 and retried by the cron dispatcher until the deployment is restored.
	const mirror = await mirrorWorkspaceState(platform, slug, body.state, updatedBy);
	return json({ ok: true, updatedAt, updatedBy, mirror } satisfies StateEnvelope);
};

export const POST: RequestHandler = PUT;
