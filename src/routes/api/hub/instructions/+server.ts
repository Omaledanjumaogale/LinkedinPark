import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { verifyHubSignature, validateAndStore, listInstructions, hubConfigured } from '$lib/server/hub';
import { recordAudit } from '$lib/server/identity';
import { verifyAdminToken, ADMIN_COOKIE } from '$lib/server/session';

/**
 * POST /api/hub/instructions — signed instruction intake from the central
 * E-WIN hub / GuruBot agent OS (§29.3).
 *
 * Accepts only HMAC-signed, deduplicated, unexpired instructions scoped to
 * this repository. Nothing executes automatically: instructions queue for
 * super-admin review. GET lists the durable instruction queue (admin only) so
 * the console shows exactly what the hub asked for and its lifecycle state.
 *
 * External prerequisite to full §29 activation: HUB_INSTRUCTION_SECRET must be
 * configured in the deployment secrets, and the hub must sign requests with
 * the same shared secret. Until then this endpoint reports `configured:false`.
 */

export const POST: RequestHandler = async ({ request, platform }) => {
	if (!hubConfigured()) {
		return json(
			{ ok: false, configured: false, error: 'HUB_INSTRUCTION_SECRET is not configured on this deployment; instruction intake is disabled.', code: 'not_configured' },
			503
		);
	}

	const raw = await request.text();
	if (!(await verifyHubSignature(raw, request.headers.get('x-hub-signature')))) {
		return json({ ok: false, error: 'Invalid or missing hub signature.', code: 'invalid_signature' }, 401);
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return json({ ok: false, error: 'Body must be JSON.', code: 'invalid_json' }, 400);
	}

	const result = await validateAndStore(platform, parsed);
	if (!result.ok) {
		return json({ ...result }, 422);
	}

	await recordAudit(platform, 'central-hub', result.duplicate ? 'hub.instruction_duplicate' : 'hub.instruction_received', `${result.instruction.requestId} · ${result.instruction.title}`);
	return json({
		ok: true,
		duplicate: result.duplicate,
		status: result.instruction.status,
		requestId: result.instruction.requestId,
		message: 'Instruction accepted and queued for super-admin review. It will not execute automatically.'
	});
};

export const GET: RequestHandler = async ({ cookies, platform }) => {
	// RBAC: the instruction queue is internal control-plane data. Only the
	// super admin may list it.
	if (!(await verifyAdminToken(cookies.get(ADMIN_COOKIE)))) {
		return json({ ok: false, error: 'Super-admin console session required.', code: 'admin_required' }, 401);
	}
	const instructions = await listInstructions(platform, 25);
	return json({
		ok: true,
		configured: hubConfigured(),
		count: instructions.length,
		instructions: instructions.map((i) => ({
			requestId: i.requestId,
			title: i.title,
			status: i.status,
			targetRepo: i.targetRepo,
			baseCommitSha: i.baseCommitSha,
			receivedAt: i.receivedAt,
			expiresAt: i.expiresAt
		}))
	});
};
