import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { serverEnv } from '$lib/server/env';
import { gurubotStatus, handoffToGurubot } from '$lib/server/gurubot';
import { readSession, recordAudit } from '$lib/server/identity';
import { USER_COOKIE, verifyAdminRequest } from '$lib/server/session';

/**
 * /api/gurubot/handoff — super-admin bridge to the central GuruBot agent OS.
 *
 * GET  returns configuration + the last handoff outcome.
 * POST forwards a bounded brief (≤ 4,000 chars) to GURUBOT_HANDOFF_URL with a
 * bearer token, time-boxed to 8 seconds, and records the outcome for audit.
 *
 * Without GURUBOT_HANDOFF_URL + GURUBOT_API_TOKEN every call reports
 * `configured:false`; the UI mirrors that state instead of implying a link.
 */

export const prerender = false;

export const GET: RequestHandler = async ({ cookies, platform }) => {
	if (!(await verifyAdminRequest(cookies))) {
		return json({ ok: false, error: 'Super-admin console session required.' }, 401);
	}
	return json({ ok: true, status: await gurubotStatus(platform) });
};

export const POST: RequestHandler = async ({ cookies, request, platform }) => {
	const isAdmin = await verifyAdminRequest(cookies);
	if (!isAdmin) return json({ ok: false, error: 'Super-admin console session required.' }, 401);
	const session = await readSession(cookies.get(USER_COOKIE));
	const requestedBy = session?.email || serverEnv.superAdminEmail || 'super-admin';

	let body: { brief?: unknown; context?: unknown };
	try {
		body = (await request.json()) as { brief?: unknown; context?: unknown };
	} catch {
		return json({ ok: false, error: 'Body must be JSON.' }, 400);
	}
	const brief = String(body.brief ?? '').trim();
	if (brief.length < 12) return json({ ok: false, error: 'Brief must be at least 12 characters.' }, 422);
	if (brief.length > 4000) return json({ ok: false, error: 'Brief must be 4,000 characters or fewer.' }, 422);
	const context = body.context && typeof body.context === 'object' && !Array.isArray(body.context) ? (body.context as Record<string, unknown>) : {};

	const result = await handoffToGurubot(platform, { brief, context, requestedBy });
	if (!result.configured) {
		return json({ ok: false, configured: false, error: result.error, missing: ['GURUBOT_HANDOFF_URL', 'GURUBOT_API_TOKEN'] }, 503);
	}
	await recordAudit(platform, requestedBy, result.ok ? 'gurubot.handoff_sent' : 'gurubot.handoff_failed', `${result.briefId} · HTTP ${result.status ?? 'n/a'}${result.error ? ` · ${result.error}` : ''}`);
	return json({ ok: result.ok, configured: true, briefId: result.briefId, status: result.status, error: result.error }, result.ok ? 200 : 502);
};
