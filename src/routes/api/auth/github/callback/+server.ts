import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { oauthCallback, serverEnv } from '$lib/server/env';
import { createSessionCookie, exchangeGitHub, recordAudit, upsertUser } from '$lib/server/identity';
import { setUserCookie } from '$lib/server/session';

export const GET: RequestHandler = async ({ url, cookies, platform }) => {
	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	const expected = cookies.get('lp_oauth_state');
	cookies.set('lp_oauth_state', '', { path: '/', maxAge: 0 });

	if (!code) redirect(302, '/login?error=GitHub+sign-in+was+cancelled');
	if (!state || !expected || state !== expected) redirect(302, '/login?error=Invalid+sign-in+state');
	if (!serverEnv.githubClientId || !serverEnv.githubClientSecret) {
		redirect(302, '/login?error=GitHub+sign-in+is+not+configured');
	}

	try {
		const profile = await exchangeGitHub(code, oauthCallback('github', url.origin));
		const referralCode = cookies.get('lp_ref') ?? null;
		const user = await upsertUser(platform, { ...profile, provider: 'github', referralCode });
		cookies.set('lp_ref', '', { path: '/', maxAge: 0 });
		setUserCookie(cookies, await createSessionCookie(user));
		await recordAudit(platform, user.email, 'auth.signin', 'GitHub OAuth session created');
	} catch (error) {
		const detail = encodeURIComponent(error instanceof Error ? error.message : 'GitHub sign-in failed');
		redirect(302, `/login?error=${detail}`);
	}

	redirect(302, '/app');
};
