import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { actorOrResponse, readJsonBody, requireSameOrigin } from '$lib/server/api';
import { httpErrorFrom, readOutboxItem, readPublication, writeOutbox, writePublication } from '$lib/server/linkedin';

/** POST /api/linkedin/cancel — { id } cancels a queued/scheduled publication. */
export const POST: RequestHandler = async ({ request, cookies, platform, url }) => {
	const crossOrigin = requireSameOrigin(request, url);
	if (crossOrigin) return crossOrigin;
	const resolved = await actorOrResponse(cookies);
	if ('response' in resolved) return resolved.response;
	const body = await readJsonBody<{ id?: string }>(request);
	if ('response' in body) return body.response;
	const id = String(body.data.id ?? '');
	if (!id) return json({ ok: false, error: 'id is required.', code: 'invalid_id' }, 400);

	try {
		const publication = await readPublication(platform, resolved.actor, id);
		if (!publication) return json({ ok: false, error: 'Publication not found.', code: 'not_found' }, 404);
		if (publication.status === 'published') {
			return json({ ok: false, error: 'This post has already been published.', code: 'already_published' }, 409);
		}
		if (publication.status === 'cancelled') return json({ ok: true, publication });

		const now = Date.now();
		const cancelled = { ...publication, status: 'cancelled' as const, updatedAt: now };
		await writePublication(platform, resolved.actor, cancelled);
		const outbox = await readOutboxItem(platform, resolved.actor, id);
		if (outbox) {
			await writeOutbox(platform, resolved.actor, { ...outbox, status: 'cancelled', leaseUntil: null, updatedAt: now });
		}
		return json({ ok: true, publication: cancelled });
	} catch (error) {
		const info = httpErrorFrom(error);
		return json({ ok: false, error: info.message, code: info.code }, info.status);
	}
};
