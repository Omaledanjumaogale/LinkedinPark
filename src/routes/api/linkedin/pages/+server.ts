import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { actorOrResponse, requireSameOrigin, rateLimit } from '$lib/server/api';
import { discoverCompanyPages, httpErrorFrom, readState } from '$lib/server/linkedin';

/** GET /api/linkedin/pages — cached Company Pages for this actor. */
export const GET: RequestHandler = async ({ cookies, platform }) => {
	const resolved = await actorOrResponse(cookies);
	if ('response' in resolved) return resolved.response;
	const state = await readState(platform, resolved.actor);
	return json({
		ok: true,
		activeOrganizationId: state.activeOrganizationId,
		organizations: state.organizations,
		connected: Boolean(state.activeConnectionId)
	});
};

/** POST /api/linkedin/pages — refresh discovery from LinkedIn. */
export const POST: RequestHandler = async ({ request, cookies, platform, url }) => {
	const crossOrigin = requireSameOrigin(request, url);
	if (crossOrigin) return crossOrigin;
	const resolved = await actorOrResponse(cookies);
	if ('response' in resolved) return resolved.response;
	const limited = rateLimit(`pages:${resolved.actor.key}`, 10, 60_000);
	if (limited) return limited;
	try {
		const state = await discoverCompanyPages(platform, resolved.actor);
		return json({ ok: true, activeOrganizationId: state.activeOrganizationId, organizations: state.organizations });
	} catch (error) {
		const info = httpErrorFrom(error);
		return json({ ok: false, error: info.message, code: info.code }, info.status);
	}
};
