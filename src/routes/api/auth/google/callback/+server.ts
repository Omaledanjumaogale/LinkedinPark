import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { oauthCallback, serverEnv } from '$lib/server/env';
import { createSessionCookie, exchangeGoogle, recordAudit, upsertUser } from '$lib/server/identity';
import { setUserCookie } from '$lib/server/session';

export const GET: RequestHandler = async ({ url, cookies, platform }) => {
	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	const expected = cookies.get('lp_oauth_state');
	cookies.set('lp_oauth_state', '', { path: '/', maxAge: 0 });

	if (!code) redirect(302, '/login?error=Google+sign-in+was+cancelled');
	if (!state || !expected || state !== expected) redirect(302, '/login?error=Invalid+sign-in+state');
	if (!serverEnv.googleClientId || !serverEnv.googleClientSecret) {
		redirect(302, '/login?error=Google+sign-in+is+not+configured');
	}

	try {
		const profile = await exchangeGoogle(code, oauthCallback('google', url.origin));
		const referralCode = cookies.get('lp_ref') ?? null;
		const user = await upsertUser(platform, { ...profile, provider: 'google', referralCode });
		cookies.set('lp_ref', '', { path: '/', maxAge: 0 });
		setUserCookie(cookies, await createSessionCookie(user));
		await recordAudit(platform, user.email, 'auth.signin', 'Google OAuth session created');
	} catch (error) {
		const detail = encodeURIComponent(error instanceof Error ? error.message : 'Google sign-in failed');
		redirect(302, `/login?error=${detail}`);
	}

	redirect(302, '/app');
};
