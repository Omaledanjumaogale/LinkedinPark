import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { serverEnv } from '$lib/server/env';
import { deleteKey, getJson, listKeys, putJson } from '$lib/server/r2';
import { listActors, readState, writeState } from '$lib/server/linkedin';
import { actorSlug } from '$lib/server/auth';
import { verifyWebhookSignature, webhookTimestampFresh } from '$lib/linkedin-webhook';

/**
 * POST /api/linkedin/webhook
 * Verifies Composio webhook signatures and reacts to connection lifecycle
 * events. Unsigned requests are rejected whenever a secret is configured.
 */

function connectionIdFrom(data: Record<string, unknown> | null): string | null {
	if (!data) return null;
	for (const key of ['connected_account_id', 'connectedAccountId', 'connected_account', 'id']) {
		const value = data[key];
		if (typeof value === 'string' && value.trim()) return value.trim();
		if (value && typeof value === 'object') {
			const nested = (value as Record<string, unknown>).id;
			if (typeof nested === 'string' && nested.trim()) return nested.trim();
		}
	}
	return null;
}

export const POST: RequestHandler = async ({ request, platform }) => {
	const payload = await request.text();
	const secret = serverEnv.composioWebhookSecret;
	if (!secret) {
		return json({ ok: false, error: 'COMPOSIO_WEBHOOK_SECRET is not configured.', code: 'webhook_not_configured' }, 503);
	}

	const id = request.headers.get('webhook-id') ?? '';
	const timestamp = request.headers.get('webhook-timestamp') ?? '';
	const signature = request.headers.get('webhook-signature') ?? '';
	if (!id || !timestamp || !signature) {
		return json({ ok: false, error: 'Missing webhook signature headers.', code: 'invalid_signature' }, 401);
	}
	if (!webhookTimestampFresh(timestamp)) {
		return json({ ok: false, error: 'Webhook timestamp is outside the tolerance window.', code: 'stale_webhook' }, 401);
	}
	if (!(await verifyWebhookSignature({ secret, id, timestamp, payload, signature }))) {
		return json({ ok: false, error: 'Invalid webhook signature.', code: 'invalid_signature' }, 401);
	}

	let body: { type?: string; data?: Record<string, unknown> } = {};
	try {
		body = JSON.parse(payload) as typeof body;
	} catch {
		return json({ ok: false, error: 'Invalid JSON payload.', code: 'invalid_json' }, 400);
	}

	const type = String(body.type ?? '');
	const changed = /connected_account\.(expired|revoked|failed|deleted|inactive)/i.test(type);
	if (!changed) return json({ ok: true, ignored: true, type });

	const connectionId = connectionIdFrom(body.data ?? null);
	if (!connectionId) {
		// Never clear every actor because a lifecycle event omitted its id.
		return json({ ok: true, ignored: 'missing_connection_id', type });
	}
	const dedupeKey = `linkedinpark/v1/linkedin/webhooks/${id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120)}.json`;
	if (await getJson(platform, dedupeKey)) return json({ ok: true, duplicate: true, type });

	const actors = await listActors(platform);
	let affected = 0;
	for (const actor of actors) {
		try {
			const state = await readState(platform, actor);
			if (!state.activeConnectionId) continue;
			if (state.activeConnectionId !== connectionId) continue;
			await writeState(platform, actor, { ...state, activeConnectionId: null, activeOrganizationId: null, organizations: [] });
			await putJson(platform, `linkedinpark/v1/linkedin/events/${actorSlug(actor)}/${Date.now()}.json`, {
				type,
				connectionId,
				receivedAt: Date.now()
			});
			affected += 1;
		} catch {
			// Continue across actors; the webhook is retried by Composio on failure.
		}
	}

	await putJson(platform, dedupeKey, { type, connectionId, receivedAt: Date.now(), affected });

	// Drop stale pending OAuth nonces so an expired flow cannot be replayed.
	for (const key of await listKeys(platform, 'linkedinpark/v1/linkedin/pending/')) {
		const pending = await getJson<{ expiresAt: number }>(platform, key);
		if (!pending || pending.expiresAt < Date.now()) await deleteKey(platform, key);
	}

	return json({ ok: true, type, affected });
};
