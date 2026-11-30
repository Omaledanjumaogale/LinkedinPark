import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { composioState } from '$lib/server/composio';
import { statusPayload } from '$lib/server/linkedin';
import { resolveActor } from '$lib/server/auth';
import { permalinkFor } from '$lib/server/api';

/**
 * GET /api/linkedin/status
 * Real connection state for the signed-in actor, including Company Pages,
 * rolling 24h quota and recent publication records.
 */
export const GET: RequestHandler = async ({ cookies, platform, url }) => {
	const config = composioState();
	const resolved = await resolveActor(cookies);
	if ('error' in resolved) {
		return json({
			ok: true,
			...config,
			connected: false,
			requiresAuth: resolved.status === 401,
			code: resolved.code,
			error: resolved.error,
			quota: { limit: 3, used: 0, remaining: 3 }
		});
	}

	try {
		const payload = await statusPayload(platform, resolved.actor);
		if (url.searchParams.get('drain') === '1') {
			const { runOutbox } = await import('$lib/server/linkedin');
			await runOutbox(platform, resolved.actor, 5);
		}
		return json({
			ok: true,
			...config,
			...payload,
			publications: payload.publications.map((publication) => ({
				...publication,
				permalink: permalinkFor(publication.linkedInPostUrn)
			}))
		});
	} catch (error) {
		return json(
			{
				ok: false,
				...config,
				connected: false,
				error: error instanceof Error ? error.message : String(error),
				quota: { limit: 3, used: 0, remaining: 3 }
			},
			502
		);
	}
};
