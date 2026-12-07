import { env } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import { normalizeCommissionPercent } from '$lib/affiliate-rules';

/**
 * Server-only environment access. Nothing in this module may be imported by
 * client code. Secrets come from Cloudflare Pages secrets / .env.local.
 */

export const serverEnv = {
	get siteUrl(): string {
		return publicEnv.PUBLIC_SITE_URL || 'http://localhost:4174';
	},
	get convexUrl(): string {
		return (
			publicEnv.PUBLIC_CONVEX_URL ||
			(env.CONVEX_HTTP_ACTIONS_URL || publicEnv.PUBLIC_CONVEX_SITE_URL || '').replace('.convex.site', '.convex.cloud')
		);
	},
	get convexActionsUrl(): string {
		return (
			env.CONVEX_HTTP_ACTIONS_URL ||
			(publicEnv.PUBLIC_CONVEX_URL || publicEnv.PUBLIC_CONVEX_SITE_URL || '').replace('.convex.cloud', '.convex.site')
		);
	},
	get deployKey(): string {
		return env.CONVEX_DEPLOY_KEY || '';
	},
	get superAdminEmail(): string {
		return (env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
	},
	get superAdminName(): string {
		return (env.SUPER_ADMIN_NAME || 'Omale Danjuma Ogale').trim();
	},
	get superAdminTitle(): string {
		return (env.SUPER_ADMIN_TITLE || 'Founder / AI Consultant / Agentic Business Strategist').trim();
	},
	get superAdminPassword(): string {
		return env.SUPER_ADMIN_PASSWORD || '';
	},
	get sessionSecret(): string {
		return env.ADMIN_SESSION_SECRET || 'linkedinpark-dev-session-secret';
	},
	get sessionSecretConfigured(): boolean {
		return Boolean(env.ADMIN_SESSION_SECRET);
	},
	get agnesKey(): string {
		return env.AGNES_API_KEY || '';
	},
	get agnesBase(): string {
		return (env.AGNES_API_BASE_URL || 'https://apihub.agnes-ai.com/v1').replace(/\/$/, '');
	},
	get agnesModel(): string {
		return env.AGNES_MODEL || 'gpt-4o-mini';
	},
	get googleClientId(): string {
		return env.GOOGLE_CLIENT_ID || '';
	},
	get googleClientSecret(): string {
		return env.GOOGLE_CLIENT_SECRET || '';
	},
	get githubClientId(): string {
		return env.GITHUB_CLIENT_ID || '';
	},
	get githubClientSecret(): string {
		return env.GITHUB_CLIENT_SECRET || '';
	},
	get linkedinClientId(): string {
		return env.LINKEDIN_CLIENT_ID || '';
	},
	get linkedinClientSecret(): string {
		return env.LINKEDIN_CLIENT_SECRET || '';
	},
	get linkedinRedirectUri(): string {
		return env.LINKEDIN_REDIRECT_URI || '';
	},
	get ewinHubUrl(): string {
		return publicEnv.PUBLIC_EWIN_HUB_URL || 'https://ewinproject.org';
	},
	get ecosystemUrl(): string {
		return publicEnv.PUBLIC_EWIN_ECOSYSTEM_URL || 'https://linkedinpark.ewinproject.org';
	},
	/** Central E-WIN identity resolver. When set, LinkedinPark adopts the
	 * platform-wide user id instead of deriving a local fallback. */
	get ewinIdentityUrl(): string {
		return (env.EWIN_IDENTITY_RESOLVE_URL || '').trim();
	},
	get ewinServiceToken(): string {
		return env.EWIN_SERVICE_TOKEN || '';
	},
	/** Central E-WIN wallet credit endpoint used for the 25% lifetime commission. */
	get ewinWalletCreditUrl(): string {
		return (env.EWIN_WALLET_CREDIT_URL || '').trim();
	},
	get ewinWalletToken(): string {
		return env.EWIN_WALLET_TOKEN || env.EWIN_SERVICE_TOKEN || '';
	},
	/** Shared secret for the subscription payment webhook (legacy name kept for compat). */
	get paymentWebhookSecret(): string {
		return env.PAYMENT_WEBHOOK_SECRET || env.EBOOK_PAYMENT_WEBHOOK_SECRET || '';
	},
	get affiliateCommissionPercent(): number {
		return normalizeCommissionPercent(env.AFFILIATE_COMMISSION_PERCENT);
	},
	get composioApiKey(): string {
		return env.COMPOSIO_API_KEY || '';
	},
	get composioAuthConfigId(): string {
		return env.COMPOSIO_LINKEDIN_AUTH_CONFIG_ID || '';
	},
	get composioWebhookSecret(): string {
		return env.COMPOSIO_WEBHOOK_SECRET || '';
	},
	get cronSecret(): string {
		return env.CRON_SECRET || '';
	},
	get hubInstructionSecret(): string {
		return env.HUB_INSTRUCTION_SECRET || '';
	},
	/** GuruBot agent-OS connector (central E-WIN automation fabric). */
	get gurubotHandoffUrl(): string {
		return (env.GURUBOT_HANDOFF_URL || env.GURUBOT_API_URL || '').trim();
	},
	get gurubotToken(): string {
		return env.GURUBOT_API_TOKEN || '';
	},
	get gurubotAgentId(): string {
		return (env.GURUBOT_AGENT_ID || 'linkedinpark').trim();
	},
	get gurubotWorkspaceId(): string {
		return (env.GURUBOT_WORKSPACE_ID || '').trim();
	},
	get appBaseUrl(): string {
		return (env.APP_BASE_URL || publicEnv.PUBLIC_SITE_URL || 'http://localhost:4174').replace(/\/$/, '');
	},
	get linkedinApiVersion(): string {
		return env.LINKEDIN_API_VERSION || '202506';
	}
};

export function oauthCallback(provider: 'google' | 'github' | 'linkedin', origin: string): string {
	return `${origin}/api/auth/${provider}/callback`;
}
