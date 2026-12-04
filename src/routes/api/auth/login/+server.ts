import type { RequestHandler } from './$types';
import { serverEnv } from '$lib/server/env';
import {
	createSessionCookie,
	emailPolicyError,
	hasPasswordCredential,
	isSuperAdminEmail,
	recordAudit,
	safeEqual,
	setUserPassword,
	upsertUser,
	verifyUserPassword
} from '$lib/server/identity';
import { newAdminToken, setAdminCookie, setUserCookie } from '$lib/server/session';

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

	let user = await verifyUserPassword(platform, email, password);
	let masterGrant = false;

	if (!user && isSuperAdminEmail(email) && serverEnv.superAdminPassword && safeEqual(password, serverEnv.superAdminPassword)) {
		// Master-credential path: the owner's configured super-admin password is
		// the master key. On first use it provisions the super-admin account and
		// stores a PBKDF2 credential, so later sign-ins use the regular path.
		// This is the owner's own account — no takeover risk.
		user = await upsertUser(platform, { email, name: serverEnv.superAdminName, avatar: null, provider: 'email' });
		if (!(await hasPasswordCredential(platform, user.id))) {
			await setUserPassword(platform, user, password);
		}
		masterGrant = true;
	}

	if (!user) {
		await recordAudit(platform, email || 'unknown', 'auth.login_failed', 'Invalid email or password');
		return json({ ok: false, error: 'Invalid email or password.' }, 401);
	}

	// Refresh lastLoginAt and re-derive role from the configured super-admin email.
	const fresh = await upsertUser(platform, { email: user.email, name: user.name, avatar: user.avatar, provider: user.provider });
	setUserCookie(cookies, await createSessionCookie(fresh));
	// The master credential unlocks the super-admin console in the same step:
	// one sign-in yields both the workspace session and the console grant.
	if (masterGrant || fresh.role === 'admin') {
		setAdminCookie(cookies, await newAdminToken(fresh.email));
	}
	await recordAudit(platform, fresh.email, 'auth.signin', masterGrant ? 'Master-credential session created (super admin)' : 'Email + password session created');
	return json({ ok: true, user: { email: fresh.email, name: fresh.name, role: fresh.role } });
};
