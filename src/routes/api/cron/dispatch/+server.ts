import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { serverEnv } from '$lib/server/env';
import { listActors, runOutbox } from '$lib/server/linkedin';
import { drainConvexOutbox } from '$lib/server/convex-sync';
import { drainAffiliateOutbox } from '$lib/server/referral';

/**
 * GET|POST /api/cron/dispatch
 *
 * Cloudflare Pages Functions do not support Cron Triggers, so a scheduled
 * worker (GitHub Actions, cron-job.org, Cloudflare Worker cron, etc.) calls
 * this endpoint with CRON_SECRET. It drains the durable outbox for every actor
 * whose next run is due. Individual publishes still enforce the 3-per-24h cap,
 * so an over-eager schedule cannot exceed the product limit.
 */

function authorized(request: Request): boolean {
	const secret = serverEnv.cronSecret;
	if (!secret) return false;
	const header = request.headers.get('x-cron-secret') ?? '';
	const bearer = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
	const provided = header || bearer;
	if (provided.length !== secret.length) return false;
	let diff = 0;
	for (let index = 0; index < secret.length; index += 1) diff |= provided.charCodeAt(index) ^ secret.charCodeAt(index);
	return diff === 0;
}

async function dispatch(request: Request, platform: App.Platform | undefined) {
	if (!serverEnv.cronSecret) {
		return json({ ok: false, error: 'CRON_SECRET is not configured.', code: 'cron_not_configured' }, 503);
	}
	if (!authorized(request)) {
		return json({ ok: false, error: 'Unauthorized.', code: 'unauthorized' }, 401);
	}
	const actors = await listActors(platform);
	const totals = { actors: actors.length, processed: 0, published: 0, failed: 0, dead: 0 };
	for (const actor of actors) {
		const result = await runOutbox(platform, actor, 20);
		totals.processed += result.processed;
		totals.published += result.published;
		totals.failed += result.failed;
		totals.dead += result.dead;
	}
	const [convexOutbox, affiliateOutbox] = await Promise.all([
		drainConvexOutbox(platform, 5),
		drainAffiliateOutbox(platform, 10)
	]);
	return json({ ok: true, ...totals, convex: convexOutbox, affiliate: affiliateOutbox, at: new Date().toISOString() });
}

export const GET: RequestHandler = ({ request, platform }) => dispatch(request, platform);
export const POST: RequestHandler = ({ request, platform }) => dispatch(request, platform);
