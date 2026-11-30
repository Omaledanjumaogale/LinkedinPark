import type { RequestHandler } from './$types';
import { randomUUID } from 'node:crypto';
import { json } from '$lib/server/http';
import { actorOrResponse, rateLimit, requireSameOrigin } from '$lib/server/api';
import { createConnectionLink } from '$lib/server/composio';
import { httpErrorFrom, registerActor } from '$lib/server/linkedin';
import { putJson } from '$lib/server/r2';
import { serverEnv } from '$lib/server/env';

/**
 * POST /api/linkedin/connect
 * Creates a Composio connection link for the signed-in actor and returns the
 * hosted OAuth URL. The provider token never reaches this application.
 */
export const POST: RequestHandler = async ({ request, cookies, platform, url }) => {
	const crossOrigin = requireSameOrigin(request, url);
	if (crossOrigin) return crossOrigin;

	const resolved = await actorOrResponse(cookies);
	if ('response' in resolved) return resolved.response;
	const { actor } = resolved;

	const limited = rateLimit(`connect:${actor.key}`, 6, 60_000);
	if (limited) return limited;

	try {
		const nonce = randomUUID();
		await putJson(platform, `linkedinpark/v1/linkedin/pending/${nonce}.json`, {
			nonce,
			userId: actor.userId,
			actorKey: actor.key,
			createdAt: Date.now(),
			expiresAt: Date.now() + 10 * 60_000
		});
		await registerActor(platform, actor);
		const callbackUrl = `${serverEnv.appBaseUrl}/api/linkedin/callback?nonce=${nonce}`;
		const link = await createConnectionLink(actor.userId, callbackUrl);
		if (!link.redirectUrl) {
			return json(
				{ ok: false, error: 'Composio did not return a hosted connection URL.', code: 'no_redirect_url' },
				502
			);
		}
		return json({ ok: true, redirectUrl: link.redirectUrl, connectionId: link.id, status: link.status });
	} catch (error) {
		const info = httpErrorFrom(error);
		return json({ ok: false, error: info.message, code: info.code }, info.status);
	}
};
