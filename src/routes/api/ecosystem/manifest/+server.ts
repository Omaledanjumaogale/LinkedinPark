import type { RequestHandler } from './$types';

/**
 * GET /api/ecosystem/manifest
 *
 * Public manifest for the EWIN Project Ecosystem registry
 * (config/application-repositories.json → Omaledanjumaogale/LinkedinPark).
 */
export const GET: RequestHandler = ({ url }) => {
	const origin = url.origin;
	const json = (data: unknown, status = 200) =>
		new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

	return json({
		app: 'LinkedinPark',
		slug: 'linkedinpark',
		ecosystem: 'EWIN Project Ecosystem',
		version: '1.3.0',
		description:
			'The enterprise LinkedIn growth operating system: research radar, voice-locked content studio with a scored review/rewrite pipeline, lead engine, profile lab, automations, analytics and a 25% lifetime subscription affiliate wallet.',
		urls: {
			site: origin,
			workspace: `${origin}/app`,
			wallet: `${origin}/app/wallet`,
			checkout: 'https://ewinproject.org/checkout?source=linkedinpark',
			sitemap: `${origin}/sitemap.xml`,
			health: `${origin}/api/health`,
			affiliate: `${origin}/api/affiliate/me`,
			paymentWebhook: `${origin}/api/payments/subscription/complete`
		},
		stack: {
			framework: 'SvelteKit 2 + Svelte 5',
			design: 'Tailwind CSS 4',
			database: 'Cloudflare R2 (authoritative) + Convex mirror',
			hosting: 'Cloudflare Pages',
			ai: 'AGNES AI (OpenAI-compatible)',
			identity: 'E-WIN central user ID when the resolver is configured, deterministic local fallback otherwise (see /api/health affiliate.identityResolver)',
			wallet: 'Local R2 affiliate ledger of record with durable E-WIN central-wallet mirror outbox when EWIN_WALLET_CREDIT_URL is configured (see /api/health affiliate.centralWallet)'
		},
		capabilities: [
			'content',
			'research',
			'leads',
			'profile',
			'automations',
			'analytics',
			'ai',
			'billing',
			'oauth:google',
			'oauth:github',
			'affiliate:25-percent-lifetime',
			'wallet:local-ledger+ewin-mirror',
			'skill-passport',
			'checkout:ewin',
			'pwa:installable',
			'offline:fallback',
			'payments:subscription'
		],
		accounts: 'E-WIN user ID linked — referrals and commission wallets reconcile with the central E-WIN platform.',
		plan: { name: 'Full Access', price: 5000, currency: 'NGN', interval: '14 days', seats: 3 }
	});
};
