import { defineEnvVars } from '@sveltejs/kit/env';

const optionalPublic = {
	public: true,
	static: false,
	schema: (value: string | undefined) => value ?? ''
};

// Runtime-public configuration (safe in the client bundle). Provider secrets
// stay server-side in Convex / Pages env, never declared public.
const optionalPrivate = { schema: (value: string | undefined) => value };

export const variables = defineEnvVars({
	PUBLIC_CONVEX_SITE_URL: optionalPublic,
	PUBLIC_CONVEX_URL: optionalPublic,
	PUBLIC_EWIN_ECOSYSTEM_URL: optionalPublic,
	PUBLIC_EWIN_HUB_URL: optionalPublic,
	PUBLIC_SITE_URL: optionalPublic,
	// Every private key below is read at runtime via $app/env/private
	// (src/lib/server/env.ts). Undeclared keys never reach kit3's dynamic
	// private env and silently read as undefined — they MUST be declared here.
	ADMIN_SESSION_SECRET: { schema: (value: string | undefined) => value },
	AFFILIATE_COMMISSION_PERCENT: { schema: (value: string | undefined) => value },
	AGNES_API_BASE_URL: { schema: (value: string | undefined) => value },
	AGNES_API_KEY: { schema: (value: string | undefined) => value },
	AGNES_MODEL: { schema: (value: string | undefined) => value },
	APP_BASE_URL: { schema: (value: string | undefined) => value },
	COMPOSIO_API_KEY: { schema: (value: string | undefined) => value },
	COMPOSIO_LINKEDIN_AUTH_CONFIG_ID: { schema: (value: string | undefined) => value },
	COMPOSIO_WEBHOOK_SECRET: { schema: (value: string | undefined) => value },
	CONVEX_DEPLOY_KEY: { schema: (value: string | undefined) => value },
	CONVEX_HTTP_ACTIONS_URL: { schema: (value: string | undefined) => value },
	CRON_SECRET: { schema: (value: string | undefined) => value },
	EBOOK_PAYMENT_WEBHOOK_SECRET: { schema: (value: string | undefined) => value },
	EWIN_IDENTITY_RESOLVE_URL: { schema: (value: string | undefined) => value },
	EWIN_SERVICE_TOKEN: { schema: (value: string | undefined) => value },
	EWIN_WALLET_CREDIT_URL: { schema: (value: string | undefined) => value },
	EWIN_WALLET_TOKEN: { schema: (value: string | undefined) => value },
	GITHUB_CLIENT_ID: { schema: (value: string | undefined) => value },
	GITHUB_CLIENT_SECRET: { schema: (value: string | undefined) => value },
	GOOGLE_CLIENT_ID: { schema: (value: string | undefined) => value },
	GOOGLE_CLIENT_SECRET: { schema: (value: string | undefined) => value },
	GURUBOT_AGENT_ID: { schema: (value: string | undefined) => value },
	GURUBOT_API_TOKEN: { schema: (value: string | undefined) => value },
	GURUBOT_API_URL: { schema: (value: string | undefined) => value },
	GURUBOT_HANDOFF_URL: { schema: (value: string | undefined) => value },
	GURUBOT_WORKSPACE_ID: { schema: (value: string | undefined) => value },
	HUB_INSTRUCTION_SECRET: { schema: (value: string | undefined) => value },
	LINKEDIN_API_VERSION: { schema: (value: string | undefined) => value },
	LINKEDIN_CLIENT_ID: { schema: (value: string | undefined) => value },
	LINKEDIN_CLIENT_SECRET: { schema: (value: string | undefined) => value },
	LINKEDIN_REDIRECT_URI: { schema: (value: string | undefined) => value },
	PAYMENT_WEBHOOK_SECRET: { schema: (value: string | undefined) => value },
	SUPER_ADMIN_EMAIL: { schema: (value: string | undefined) => value },
	SUPER_ADMIN_NAME: { schema: (value: string | undefined) => value },
	SUPER_ADMIN_PASSWORD: { schema: (value: string | undefined) => value },
	SUPER_ADMIN_TITLE: { schema: (value: string | undefined) => value },
	// R2 binding object for durable state (cast in src/lib/server/r2.ts).
	linkedinpark_state: { schema: (value: string | undefined) => value }
});
