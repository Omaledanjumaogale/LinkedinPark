import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { actorOrResponse, requireSameOrigin } from '$lib/server/api';
import { httpErrorFrom, selectCompanyPage } from '$lib/server/linkedin';
import { readJsonBody } from '$lib/server/api';

/** POST /api/linkedin/select — { organizationId } */
export const POST: RequestHandler = async ({ request, cookies, platform, url }) => {
	const crossOrigin = requireSameOrigin(request, url);
	if (crossOrigin) return crossOrigin;
	const resolved = await actorOrResponse(cookies);
	if ('response' in resolved) return resolved.response;
	const body = await readJsonBody<{ organizationId?: string }>(request);
	if ('response' in body) return body.response;
	const organizationId = String(body.data.organizationId ?? '').trim();
	if (!/^\d{1,30}$/.test(organizationId)) {
		return json({ ok: false, error: 'A valid organizationId is required.', code: 'invalid_organization' }, 400);
	}
	try {
		const state = await selectCompanyPage(platform, resolved.actor, organizationId);
		return json({
			ok: true,
			activeOrganizationId: state.activeOrganizationId,
			organization: state.organizations.find((page) => page.id === organizationId) ?? null
		});
	} catch (error) {
		const info = httpErrorFrom(error);
		return json({ ok: false, error: info.message, code: info.code }, info.status);
	}
};
