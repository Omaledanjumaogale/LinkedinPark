import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { serverEnv } from '$lib/server/env';
import { normalizeEmail, recordAudit, safeEqual } from '$lib/server/identity';
import { clearAdminCookie, newAdminToken, setAdminCookie } from '$lib/server/session';

const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** POST /api/admin/login — password sign-in for the single super-admin console. */
export const POST: RequestHandler = async ({ request, cookies, platform }) => {
	if (!serverEnv.superAdminEmail || !serverEnv.superAdminPassword) {
		error(501, 'Super-admin console is not configured on this deployment');
	}

	let body: { email?: string; password?: string };
	try {
		body = (await request.json()) as typeof body;
	} catch {
		return json({ ok: false, error: 'Invalid JSON' }, 400);
	}

	const email = normalizeEmail(body.email ?? '');
	const password = body.password ?? '';
	if (email !== serverEnv.superAdminEmail || !safeEqual(password, serverEnv.superAdminPassword)) {
		await recordAudit(platform, email || 'unknown', 'admin.login_failed', 'Invalid super-admin credentials');
		return json({ ok: false, error: 'Invalid credentials' }, 401);
	}

	setAdminCookie(cookies, await newAdminToken(email));
	await recordAudit(platform, email, 'admin.signin', 'Super-admin console session created');
	return json({ ok: true, user: { name: serverEnv.superAdminName, email }, backend: 'signed-cookie' });
};

/** DELETE /api/admin/login — sign out of the console. */
export const DELETE: RequestHandler = async ({ cookies }) => {
	clearAdminCookie(cookies);
	return json({ ok: true });
};
