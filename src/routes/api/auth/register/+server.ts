import type { RequestHandler } from './$types';
import { serverEnv } from '$lib/server/env';
import {
	createSessionCookie,
	emailPolicyError,
	findUserByEmail,
	hasPasswordCredential,
	passwordPolicyError,
	recordAudit,
	setUserPassword,
	upsertUser
} from '$lib/server/identity';
import { setUserCookie } from '$lib/server/session';

const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/**
 * POST /api/auth/register — create a workspace account with email + password.
 *
 * RBAC: every new account is role 'user'; the super-admin role is derived
 * solely from the configured SUPER_ADMIN_EMAIL at session-read time. Passwords
 * are PBKDF2-hashed; only salt + hash are stored. Referral capture accepts the
 * ?ref= code from the login page and the lp_ref cookie set by OAuth starts.
 */
export const POST: RequestHandler = async ({ request, cookies, platform, url }) => {
	if (!serverEnv.sessionSecret) return json({ ok: false, error: 'Auth is not configured.' }, 503);

	let body: { name?: string; email?: string; password?: string; ref?: string };
	try {
		body = (await request.json()) as typeof body;
	} catch {
		return json({ ok: false, error: 'Invalid JSON.' }, 400);
	}

	const email = String(body.email ?? '').trim().toLowerCase();
	const password = String(body.password ?? '');
	const name = String(body.name ?? '').trim();

	const emailError = emailPolicyError(email);
	if (emailError) return json({ ok: false, error: emailError, code: 'invalid_email' }, 400);
	const passwordError = passwordPolicyError(password);
	if (passwordError) return json({ ok: false, error: passwordError, code: 'weak_password' }, 400);
	if (name.length > 120) return json({ ok: false, error: 'Name is too long.' }, 400);

	const existing = await findUserByEmail(platform, email);
	if (existing) {
		if (await hasPasswordCredential(platform, existing.id)) {
			return json({ ok: false, error: 'This email already has an account. Sign in instead.', code: 'email_taken' }, 409);
		}
		if (existing.provider === 'email') {
			// An email-native record without a credential is an orphan from an
			// interrupted registration (or a pre-credential account). Completing
			// it sets the first password — same email, no takeover of a used account.
		} else {
			// An OAuth-only account exists for this email. Adding a password
			// without proving mailbox ownership would be an account-takeover
			// vector, so we refuse and point the person at their provider.
			return json(
				{
					ok: false,
					error: 'This email is registered through Google/GitHub. Sign in with that provider, then add a password from Settings.',
					code: 'oauth_account_exists'
				},
				409
			);
		}
	}

	const referralCode = String(body.ref ?? '').trim().toUpperCase().slice(0, 40) || cookies.get('lp_ref') || null;
	const user = await upsertUser(platform, { email, name: name || email.split('@')[0], avatar: null, provider: 'email', referralCode });
	await setUserPassword(platform, user, password);
	setUserCookie(cookies, await createSessionCookie(user));
	await recordAudit(platform, user.email, 'auth.register', 'Email + password account created');
	return json({ ok: true, user: { email: user.email, name: user.name, role: user.role } });
};
