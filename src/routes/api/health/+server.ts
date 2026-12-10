import type { RequestHandler } from './$types';
import { convexHealth } from '$lib/server/convex';
import { serverEnv } from '$lib/server/env';
import { aiConfigured } from '$lib/server/llm';

const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

export const GET: RequestHandler = async () => {
	const convex = await convexHealth();
	return json({
		service: 'linkedinpark',
		status: 'ok',
		version: '1.3.0',
		time: new Date().toISOString(),
		backend: {
			convex: {
				configured: convex.configured,
				connected: convex.ok,
				error: convex.error ?? (convex.ok ? null : 'unreachable or plan-limited'),
				disabled: convex.disabled ?? null,
				unreachable: convex.unreachable ?? null,
				hint: convex.hint ?? null
			},
			ai: {
				provider: 'agnes',
				configured: aiConfigured()
			},
			// §28/§31.3: registry summary. `configured` means credentials exist;
			// verified availability is only ever proven by live provider calls.
			models: {
				configured: aiConfigured(),
				routingPolicy: 'routing-v1'
			},
			oauth: {
				google: Boolean(serverEnv.googleClientId && serverEnv.googleClientSecret),
				github: Boolean(serverEnv.githubClientId && serverEnv.githubClientSecret),
				// Exact callback URLs the provider consoles must have registered,
				// so redirect_uri_mismatch is diagnosable without source access.
				callbacks: {
					google: `${serverEnv.appBaseUrl}/api/auth/google/callback`,
					github: `${serverEnv.appBaseUrl}/api/auth/github/callback`
				}
			},
			linkedin: {
				provider: 'composio',
				configured: Boolean(serverEnv.composioApiKey && serverEnv.composioAuthConfigId),
				webhook: Boolean(serverEnv.composioWebhookSecret),
				cron: Boolean(serverEnv.cronSecret),
				apiVersion: serverEnv.linkedinApiVersion
			},
			adminConsole: Boolean(serverEnv.superAdminEmail && serverEnv.superAdminPassword),
			affiliate: {
				commissionPercent: serverEnv.affiliateCommissionPercent,
				identityResolver: Boolean(serverEnv.ewinIdentityUrl),
				centralWallet: Boolean(serverEnv.ewinWalletCreditUrl),
				paymentWebhook: Boolean(serverEnv.paymentWebhookSecret)
			},
			ecosystem: {
				name: 'EWIN Project Ecosystem',
				hub: serverEnv.ewinHubUrl,
				url: serverEnv.ecosystemUrl
			}
		}
	});
};
