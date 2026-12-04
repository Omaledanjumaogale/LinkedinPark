import type { RequestHandler } from './$types';
import { verifyAdminToken, ADMIN_COOKIE } from '$lib/server/session';
import { serverEnv } from '$lib/server/env';
import { recordAudit } from '$lib/server/identity';
import {
	loadRegistry,
	saveRegistry,
	loadUsage,
	selectModel,
	ROUTING_POLICY_VERSION
} from '$lib/server/models';

const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), {
		status,
		headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
	});

/**
 * Admin Model Hub (Master Prompt v2 §28.4).
 *
 * GET   — registry with health/usage, routing preview for a task class.
 * PATCH — enable/disable/pin a model. Credential references are surfaced, raw
 *         keys never are. Every change writes an audit event.
 */
export const GET: RequestHandler = async ({ cookies, platform }) => {
	if (!(await verifyAdminToken(cookies.get(ADMIN_COOKIE)))) {
		return json({ ok: false, error: 'Unauthorized.' }, 401);
	}
	const [records, usage] = await Promise.all([loadRegistry(platform), loadUsage(platform)]);
	const preview = selectModel(records, usage, 'post.draft', ['text']);
	return json({
		ok: true,
		policyVersion: ROUTING_POLICY_VERSION,
		durableStore: Boolean(platform?.env?.linkedinpark_state),
		models: records.map((record) => ({
			...record,
			usage: usage[record.id] ?? { calls: 0, failures: 0, latencyTotalMs: 0, lastUsedAt: 0 }
		})),
		routingPreview: preview
	});
};

type PatchBody = { id?: string; action?: 'enable' | 'disable' | 'pin' | 'unpin' };

export const PATCH: RequestHandler = async ({ cookies, platform, request }) => {
	if (!(await verifyAdminToken(cookies.get(ADMIN_COOKIE)))) {
		return json({ ok: false, error: 'Unauthorized.' }, 401);
	}
	const adminEmail = serverEnv.superAdminEmail || 'super-admin';
	if (!platform?.env?.linkedinpark_state) {
		return json({ ok: false, error: 'Durable store unavailable on this deployment.' }, 503);
	}

	let body: PatchBody;
	try {
		body = (await request.json()) as PatchBody;
	} catch {
		return json({ ok: false, error: 'Invalid JSON body' }, 400);
	}

	const records = await loadRegistry(platform);
	const record = records.find((m) => m.id === body.id);
	if (!record) return json({ ok: false, error: 'Unknown model id' }, 404);

	switch (body.action) {
		case 'enable':
			record.status = 'active';
			record.health.consecutiveFailures = 0;
			record.health.circuitOpenUntil = 0;
			break;
		case 'disable':
			record.status = 'disabled';
			break;
		case 'pin':
			record.pinned = true;
			break;
		case 'unpin':
			record.pinned = false;
			break;
		default:
			return json({ ok: false, error: 'Unknown action' }, 422);
	}
	record.updatedAt = Date.now();
	await saveRegistry(platform, records);
	await recordAudit(platform, adminEmail, `model.${body.action}`, `Model ${record.id} (${record.label})`);
	return json({ ok: true, model: record });
};
