import type { Cookies } from '@sveltejs/kit';
import { isSuperAdminEmail, normalizeEmail, openToken, readSession, sealToken } from '$lib/server/identity';
import { serverEnv } from '$lib/server/env';

/**
 * Session cookies.
 * - `lp_session` is a signed user identity (verified without a backend call).
 * - `lp_admin` is a short-lived signed super-admin grant.
 */

export const USER_COOKIE = 'lp_session';
export const ADMIN_COOKIE = 'lp_admin';
const ADMIN_TTL_SECONDS = 60 * 60 * 12;

export async function newAdminToken(email: string): Promise<string> {
	const now = Math.floor(Date.now() / 1000);
	return sealToken({ scope: 'admin', email: normalizeEmail(email), iat: now, exp: now + ADMIN_TTL_SECONDS });
}

export async function verifyAdminToken(token: string | undefined): Promise<boolean> {
	const payload = await openToken<{ scope?: string; email?: string; exp?: number }>(token);
	if (!payload || payload.scope !== 'admin') return false;
	if (typeof payload.exp !== 'number' || payload.exp * 1000 < Date.now()) return false;
	if (!serverEnv.superAdminEmail) return false;
	return normalizeEmail(payload.email ?? '') === serverEnv.superAdminEmail;
}

/**
 * Unified super-admin verification for admin APIs: accept the short-lived
 * console grant OR a valid user session belonging to the configured
 * super-admin email. Without the session fallback the console looks signed in
 * (the page accepts the user session) while every admin API returns 401 once
 * the 12-hour console grant expires.
 */
export async function verifyAdminRequest(cookies: Cookies): Promise<boolean> {
	if (await verifyAdminToken(cookies.get(ADMIN_COOKIE))) return true;
	const session = await readSession(cookies.get(USER_COOKIE));
	return Boolean(session && isSuperAdminEmail(session.email));
}

const cookieOptions = (maxAge: number) => ({
	httpOnly: true as const,
	sameSite: 'lax' as const,
	secure: serverEnv.siteUrl.startsWith('https://'),
	path: '/',
	maxAge
});

export function setUserCookie(cookies: Cookies, token: string): void {
	cookies.set(USER_COOKIE, token, cookieOptions(60 * 60 * 24 * 30));
}

export function clearUserCookie(cookies: Cookies): void {
	cookies.set(USER_COOKIE, '', { ...cookieOptions(0), maxAge: 0 });
}

export function setAdminCookie(cookies: Cookies, token: string): void {
	cookies.set(ADMIN_COOKIE, token, cookieOptions(ADMIN_TTL_SECONDS));
}

export function clearAdminCookie(cookies: Cookies): void {
	cookies.set(ADMIN_COOKIE, '', { ...cookieOptions(0), maxAge: 0 });
}
