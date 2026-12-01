import type { RequestHandler } from './$types';
import { resolveActor } from '$lib/server/auth';
import { getUserById } from '$lib/server/identity';
import { ensureAffiliateProfile, downlineFor, walletFor } from '$lib/server/referral';
import { serverEnv } from '$lib/server/env';

const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), {
		status,
		headers: { 'content-type': 'application/json', 'cache-control': 'no-store, max-age=0' }
	});

/** GET /api/affiliate/me — signed-in partner profile, wallet and direct downline. */
export const GET: RequestHandler = async ({ cookies, platform }) => {
	const resolved = await resolveActor(cookies);
	if ('error' in resolved) return json({ ok: false, error: resolved.error, code: resolved.code }, resolved.status);

	const user = await getUserById(platform, resolved.actor.userId);
	if (!user) return json({ ok: false, error: 'Account not found', code: 'account_not_found' }, 404);

	const profile = await ensureAffiliateProfile(platform, user);
	const wallet = await walletFor(platform, profile.ewinUserId);
	const downline = await downlineFor(platform, profile.ewinUserId);
	const link = `${serverEnv.siteUrl.replace(/\/$/, '')}/login?ref=${profile.code}`;

	return json({
		ok: true,
		profile: {
			ewinUserId: profile.ewinUserId,
			code: profile.code,
			identitySource: profile.identitySource,
			sponsorCode: profile.sponsorCode,
			referralLink: link,
			centralUrl: serverEnv.ewinHubUrl
		},
		wallet,
		downline: downline.map((row) => ({
			name: row.name,
			code: row.code,
			joinedAt: row.createdAt
		}))
	});
};
