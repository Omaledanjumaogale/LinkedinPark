import type { RequestHandler } from './$types';
import { resolveActor } from '$lib/server/auth';
import { getUserById } from '$lib/server/identity';
import { ensureAffiliateProfile, listCommissionEntries, syncCommission, walletFor } from '$lib/server/referral';
import { serverEnv } from '$lib/server/env';

const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** POST /api/affiliate/sync — retry this partner's pending central-wallet credits now. */
export const POST: RequestHandler = async ({ cookies, platform }) => {
	const resolved = await resolveActor(cookies);
	if ('error' in resolved) return json({ ok: false, error: resolved.error, code: resolved.code }, resolved.status);
	if (!serverEnv.ewinWalletCreditUrl) {
		return json({ ok: false, error: 'Central E-WIN wallet credit is not configured yet.', code: 'central_wallet_not_configured' }, 503);
	}

	const user = await getUserById(platform, resolved.actor.userId);
	if (!user) return json({ ok: false, error: 'Account not found' }, 404);
	const profile = await ensureAffiliateProfile(platform, user);
	const entries = await listCommissionEntries(platform, profile.ewinUserId);
	let synced = 0;
	let retrying = 0;
	for (const entry of entries.filter((row) => row.status !== 'credited')) {
		const updated = await syncCommission(platform, entry);
		if (updated.status === 'credited') synced += 1;
		else retrying += 1;
	}
	return json({ ok: true, synced, retrying, wallet: await walletFor(platform, profile.ewinUserId) });
};
