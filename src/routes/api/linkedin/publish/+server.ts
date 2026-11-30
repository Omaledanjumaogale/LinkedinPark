import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { actorOrResponse, permalinkFor, rateLimit, readJsonBody, requireSameOrigin } from '$lib/server/api';
import { httpErrorFrom, publishTextPost } from '$lib/server/linkedin';

const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

/**
 * POST /api/linkedin/publish
 * Publishes to the selected Company Page through Composio. Requires a valid
 * session, a selected page and remaining quota. A client-provided postId makes
 * the request idempotent: retries return the original publication instead of
 * posting twice.
 */
export const POST: RequestHandler = async ({ request, cookies, platform, url }) => {
	const crossOrigin = requireSameOrigin(request, url);
	if (crossOrigin) return crossOrigin;

	const resolved = await actorOrResponse(cookies);
	if ('response' in resolved) return resolved.response;
	const { actor } = resolved;

	const limited = rateLimit(`publish:${actor.key}`, 10, 60_000);
	if (limited) return limited;

	const body = await readJsonBody<{
		text?: string;
		postId?: string;
		organizationId?: string;
		mediaUrl?: string;
		mediaAltText?: string;
	}>(request);
	if ('response' in body) return body.response;
	const postId = body.data.postId ? String(body.data.postId) : undefined;
	if (postId && !ID_PATTERN.test(postId)) {
		return json({ ok: false, error: 'postId must match [A-Za-z0-9_-]{1,80}.', code: 'invalid_post_id' }, 400);
	}
	const organizationId = body.data.organizationId ? String(body.data.organizationId) : null;
	if (organizationId && !/^\d{1,30}$/.test(organizationId)) {
		return json({ ok: false, error: 'Invalid organizationId.', code: 'invalid_organization' }, 400);
	}

	try {
		const result = await publishTextPost(platform, actor, {
			text: String(body.data.text ?? ''),
			organizationId,
			source: 'direct',
			publicationId: postId,
			media: body.data.mediaUrl ? { url: String(body.data.mediaUrl), altText: body.data.mediaAltText ?? null } : null
		});
		return json({
			ok: true,
			publication: result.publication,
			postUrn: result.postUrn,
			permalink: permalinkFor(result.postUrn),
			quota: result.quota
		});
	} catch (error) {
		const info = httpErrorFrom(error);
		return json({ ok: false, error: info.message, code: info.code }, info.status);
	}
};
