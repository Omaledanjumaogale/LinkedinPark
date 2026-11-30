import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { actorOrResponse, rateLimit, readJsonBody, requireSameOrigin } from '$lib/server/api';
import { enqueuePublication, httpErrorFrom } from '$lib/server/linkedin';

const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

/** POST /api/linkedin/schedule — { text, scheduledFor, postId? } */
export const POST: RequestHandler = async ({ request, cookies, platform, url }) => {
	const crossOrigin = requireSameOrigin(request, url);
	if (crossOrigin) return crossOrigin;
	const resolved = await actorOrResponse(cookies);
	if ('response' in resolved) return resolved.response;
	const limited = rateLimit(`schedule:${resolved.actor.key}`, 20, 60_000);
	if (limited) return limited;

	const body = await readJsonBody<{
		text?: string;
		scheduledFor?: string | number;
		postId?: string;
		organizationId?: string;
		mediaUrl?: string;
		mediaAltText?: string;
	}>(request);
	if ('response' in body) return body.response;

	const raw = body.data.scheduledFor;
	const scheduledFor = typeof raw === 'number' ? raw : raw ? Date.parse(String(raw)) : NaN;
	const now = Date.now();
	if (!Number.isFinite(scheduledFor) || scheduledFor < now + 60_000) {
		return json({ ok: false, error: 'scheduledFor must be at least one minute in the future.', code: 'invalid_schedule' }, 400);
	}
	if (scheduledFor > now + 30 * 24 * 60 * 60 * 1000) {
		return json({ ok: false, error: 'scheduledFor cannot be more than 30 days away.', code: 'invalid_schedule' }, 400);
	}
	const postId = body.data.postId ? String(body.data.postId) : undefined;
	if (postId && !ID_PATTERN.test(postId)) {
		return json({ ok: false, error: 'postId must match [A-Za-z0-9_-]{1,80}.', code: 'invalid_post_id' }, 400);
	}
	const organizationId = body.data.organizationId ? String(body.data.organizationId) : null;
	if (organizationId && !/^\d{1,30}$/.test(organizationId)) {
		return json({ ok: false, error: 'Invalid organizationId.', code: 'invalid_organization' }, 400);
	}

	try {
		const result = await enqueuePublication(platform, resolved.actor, {
			text: String(body.data.text ?? ''),
			organizationId,
			source: 'scheduled',
			scheduledFor,
			id: postId,
			media: body.data.mediaUrl ? { url: String(body.data.mediaUrl), altText: body.data.mediaAltText ?? null } : null
		});
		return json({ ok: true, publication: result.publication, outbox: result.outbox });
	} catch (error) {
		const info = httpErrorFrom(error);
		return json({ ok: false, error: info.message, code: info.code }, info.status);
	}
};
