import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { actorOrResponse, requireSameOrigin } from '$lib/server/api';
import { disconnect } from '$lib/server/linkedin';
import { registerActor } from '$lib/server/linkedin';

/** POST /api/linkedin/disconnect — revoke the Composio connection and clear page state. */
export const POST: RequestHandler = async ({ request, cookies, platform, url }) => {
	const crossOrigin = requireSameOrigin(request, url);
	if (crossOrigin) return crossOrigin;
	const resolved = await actorOrResponse(cookies);
	if ('response' in resolved) return resolved.response;
	try {
		await disconnect(platform, resolved.actor);
		await registerActor(platform, resolved.actor);
		return json({ ok: true });
	} catch (error) {
		return json({ ok: false, error: error instanceof Error ? error.message : String(error) }, 500);
	}
};
