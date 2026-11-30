import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { issueDemoActor } from '$lib/server/auth';
import { serverEnv } from '$lib/server/env';

/** POST /api/auth/demo — issue the signed demo identity used for LinkedIn writes. */
export const POST: RequestHandler = async ({ cookies, url }) => {
	if (!serverEnv.demoMode) {
		return json({ ok: false, error: 'Demo mode is disabled on this deployment.', code: 'demo_disabled' }, 403);
	}
	const actor = await issueDemoActor(cookies, url.protocol === 'https:');
	return json({ ok: true, user: { name: actor.name, email: actor.email }, mode: 'demo' });
};
