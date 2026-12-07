import type { RequestHandler } from './$types';
import { json } from '$lib/server/http';
import { serverEnv } from '$lib/server/env';
import { convexHealth } from '$lib/server/convex';
import { convexOutboxStatus } from '$lib/server/convex-sync';
import { durableStoreAvailable } from '$lib/server/r2';
import { hubConfigured, listInstructions } from '$lib/server/hub';
import { gurubotStatus } from '$lib/server/gurubot';
import { verifyAdminRequest } from '$lib/server/session';

/**
 * Super-admin integration truth table.
 *
 * Every flag below is derived from live configuration + a real probe. Nothing
 * is inferred from brand copy: a channel is `configured` only when its
 * credential exists, and reachability is reported separately so a configured
 * but offline service never looks healthy.
 */

export const prerender = false;

export const GET: RequestHandler = async ({ cookies, platform }) => {
	if (!(await verifyAdminRequest(cookies))) {
		return json({ ok: false, error: 'Super-admin console session required.', code: 'admin_required' }, 401);
	}

	const [convex, outbox, instructions, gurubot] = await Promise.all([
		convexHealth(),
		convexOutboxStatus(platform),
		listInstructions(platform, 5),
		gurubotStatus(platform)
	]);

	const cf = (platform?.env ?? {}) as Record<string, unknown>;
	const branch = typeof cf.CF_PAGES_BRANCH === 'string' ? cf.CF_PAGES_BRANCH : null;
	const commit = typeof cf.CF_PAGES_COMMIT_SHA === 'string' ? cf.CF_PAGES_COMMIT_SHA.slice(0, 12) : null;
	const deploymentUrl = typeof cf.CF_PAGES_URL === 'string' ? cf.CF_PAGES_URL : null;

	return json({
		ok: true,
		checkedAt: Date.now(),
		deployment: { branch, commit, url: deploymentUrl, environment: cf.CF_PAGES ? 'cloudflare-pages' : 'local' },
		store: {
			r2: durableStoreAvailable(platform),
			authoritative: 'r2',
			note: 'R2 is the store of record; Convex is a best-effort mirror with a durable outbox.'
		},
		convex: {
			configured: Boolean(serverEnv.convexUrl),
			host: (() => { try { return new URL(serverEnv.convexUrl).host; } catch { return null; } })(),
			health: convex.ok,
			disabled: Boolean(convex.disabled),
			error: convex.error ?? null,
			outbox
		},
		hub: {
			url: serverEnv.ewinHubUrl,
			configured: hubConfigured(),
			channel: '/api/hub/instructions',
			pendingInstructions: instructions.filter((item) => !['merged', 'deployed', 'verified', 'rejected', 'cancelled'].includes(item.status)).length,
			latest: instructions[0] ? { requestId: instructions[0].requestId, title: instructions[0].title, status: instructions[0].status, receivedAt: instructions[0].receivedAt } : null
		},
		gurubot,
		linkedin: {
			composioConfigured: Boolean(serverEnv.composioApiKey && serverEnv.composioAuthConfigId),
			webhookConfigured: Boolean(serverEnv.composioWebhookSecret),
			cronConfigured: Boolean(serverEnv.cronSecret),
			apiVersion: serverEnv.linkedinApiVersion
		},
		payments: {
			webhookConfigured: Boolean(serverEnv.paymentWebhookSecret),
			commissionPercent: serverEnv.affiliateCommissionPercent,
			centralWalletConfigured: Boolean(serverEnv.ewinWalletCreditUrl),
			centralIdentityConfigured: Boolean(serverEnv.ewinIdentityUrl)
		},
		auth: {
			google: Boolean(serverEnv.googleClientId && serverEnv.googleClientSecret),
			github: Boolean(serverEnv.githubClientId && serverEnv.githubClientSecret),
			sessionSecretConfigured: serverEnv.sessionSecretConfigured,
			superAdminConfigured: Boolean(serverEnv.superAdminEmail && serverEnv.superAdminPassword)
		}
	});
};
