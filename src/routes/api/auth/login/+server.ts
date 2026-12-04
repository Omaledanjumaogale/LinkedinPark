import type { RequestHandler } from './$types';
import { createSessionCookie, emailPolicyError, recordAudit, upsertUser, verifyUserPassword } from '$lib/server/identity';
import { setUserCookie } from '$lib/server/session';

const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/**
 * POST /api/auth/login — password sign-in for email-registered accounts.
 * Constant-time PBKDF2 verification; a failed attempt and an unknown email
 * both return the same generic error so the endpoint cannot enumerate users.
 */
export const POST: RequestHandler = async ({ request, cookies, platform }) => {
	let body: { email?: string; password?: string };
	try {
		body = (await request.json()) as typeof body;
	} catch {
		return json({ ok: false, error: 'Invalid JSON.' }, 400);
	}

	const email = String(body.email ?? '').trim().toLowerCase();
	const password = String(body.password ?? '');
	if (emailPolicyError(email) || !password) {
		return json({ ok: false, error: 'Enter your email address and password.' }, 400);
	}

	const user = await verifyUserPassword(platform, email, password);
	if (!user) {
		await recordAudit(platform, email || 'unknown', 'auth.login_failed', 'Invalid email or password');
		return json({ ok: false, error: 'Invalid email or password.' }, 401);
	}

	// Refresh lastLoginAt and re-derive role from the configured super-admin email.
	const fresh = await upsertUser(platform, { email: user.email, name: user.name, avatar: user.avatar, provider: 'email' });
	setUserCookie(cookies, await createSessionCookie(fresh));
	await recordAudit(platform, fresh.email, 'auth.signin', 'Email + password session created');
	return json({ ok: true, user: { email: fresh.email, name: fresh.name, role: fresh.role } });
};
