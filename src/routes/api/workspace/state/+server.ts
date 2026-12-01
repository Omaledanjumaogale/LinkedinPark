import type { RequestHandler } from './$types';
import { resolveActor } from '$lib/server/auth';
import { mirrorWorkspaceState } from '$lib/server/convex-sync';
import { getJson, putJson } from '$lib/server/r2';

const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), {
		status,
		headers: { 'content-type': 'application/json', 'cache-control': 'no-store, max-age=0' }
	});

/**
 * Per-user workspace state.
 *
 * The identity comes exclusively from the signed session cookie; there is no
 * caller-supplied slug, so one account can never read or overwrite another
 * account's workspace. R2 is the source of truth and Convex receives a
 * best-effort mirror that self-heals through the outbox.
 */

const MAX_BYTES = 1024 * 1024;

function stateKey(userId: string): string {
	return `workspace-state/users/${userId.replace(/[^a-z0-9_]/gi, '')}.json`;
}

export const GET: RequestHandler = async ({ cookies, platform }) => {
	const resolved = await resolveActor(cookies);
	if ('error' in resolved) return json({ ok: false, error: resolved.error, code: resolved.code }, resolved.status);

	const state = await getJson<unknown>(platform, stateKey(resolved.actor.userId));
	if (!state) return json({ ok: true, available: false });
	return json({ ok: true, available: true, state, updatedBy: resolved.actor.email, updatedAt: Date.now() });
};

export const PUT: RequestHandler = async ({ cookies, platform, request }) => {
	const resolved = await resolveActor(cookies);
	if ('error' in resolved) return json({ ok: false, error: resolved.error, code: resolved.code }, resolved.status);

	let body: { state?: unknown };
	try {
		body = (await request.json()) as { state?: unknown };
	} catch {
		return json({ ok: false, error: 'Body must be JSON { state }' }, 400);
	}
	if (!body?.state || typeof body.state !== 'object') {
		return json({ ok: false, error: 'state object is required' }, 400);
	}
	const raw = JSON.stringify(body.state);
	if (raw.length > MAX_BYTES) {
		return json({ ok: false, error: `snapshot too large (${raw.length} bytes)` }, 413);
	}

	await putJson(platform, stateKey(resolved.actor.userId), body.state);
	const mirror = await mirrorWorkspaceState(platform, `user-${resolved.actor.userId}`, body.state, resolved.actor.email).catch(() => 'queued' as const);
	return json({ ok: true, updatedAt: Date.now(), mirror });
};
