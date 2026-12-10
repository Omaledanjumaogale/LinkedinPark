// Build-time gate for the static-first Cloudflare deployment.
//
// Fails the build if:
//   1. any key public route is missing a prerendered HTML file in the
//      adapter output, or the fail-open recovery page is missing;
//   2. `_routes.json` does not exclude those static routes from Worker
//      invocation, or does not include the protected backend paths.
//
// Wired into `npm run build` so a broken static shell can never ship.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = '.svelte-kit/cloudflare';

// key public route -> the static HTML file the build must produce
const STATIC_ROUTES = {
	'/': 'index.html',
	'/login': 'login.html',
	'/checkout': 'checkout.html',
	'/onboarding': 'onboarding.html',
	'/app': 'app.html',
	'/app/studio': 'app/studio.html',
	'/app/radar': 'app/radar.html',
	'/app/calendar': 'app/calendar.html',
	'/app/library': 'app/library.html',
	'/app/leads': 'app/leads.html',
	'/app/profile': 'app/profile.html',
	'/app/passport': 'app/passport.html',
	'/app/voice': 'app/voice.html',
	'/app/agents': 'app/agents.html',
	'/app/automations': 'app/automations.html',
	'/app/analytics': 'app/analytics.html',
	'/app/frameworks': 'app/frameworks.html',
	'/app/billing': 'app/billing.html',
	'/app/settings': 'app/settings.html',
	'/app/wallet': 'app/wallet.html',
	'/offline': 'offline.html',
	'/sitemap.xml': 'sitemap.xml'
};

const RECOVERY_PAGE = '404.html';

const errors = [];

// 1. static shells exist
for (const [route, file] of Object.entries(STATIC_ROUTES)) {
	if (!existsSync(join(OUT, file))) {
		errors.push(`missing static shell for ${route} (expected ${OUT}/${file})`);
	}
}
if (!existsSync(join(OUT, RECOVERY_PAGE))) {
	errors.push(`missing fail-open recovery page (${OUT}/${RECOVERY_PAGE})`);
}

// PWA installability assets must ship with every deployment.
for (const asset of [
	'manifest.webmanifest',
	'sw.js',
	'_headers',
	'icons/icon-192.png',
	'icons/icon-512.png',
	'icons/maskable-512.png',
	'icons/apple-touch-icon.png',
	'splash/iphone-1170x2532.png',
	'splash/iphone-1290x2796.png'
]) {
	if (!existsSync(join(OUT, asset))) errors.push(`missing PWA asset ${OUT}/${asset}`);
}

// 2. _routes.json rules
if (existsSync(join(OUT, '_routes.json'))) {
	const routes = JSON.parse(readFileSync(join(OUT, '_routes.json'), 'utf8'));
	const exclude = routes.exclude ?? [];
	const include = routes.include ?? [];

	for (const route of Object.keys(STATIC_ROUTES).filter((r) => r !== '/sitemap.xml')) {
		const excluded = exclude.includes(route) || exclude.includes('/*') || exclude.some((p) => p.endsWith('*') && route.startsWith(p.slice(0, -1)));
		if (!excluded) errors.push(`_routes.json does not exclude static route ${route}`);
	}
	for (const required of ['/api/*', '/admin', '/admin/*', '/app/*']) {
		if (!include.includes(required)) errors.push(`_routes.json must include protected path ${required}`);
	}
} else {
	errors.push('_routes.json was not generated');
}

if (errors.length > 0) {
	console.error('\n✗ static-deployment verification failed:\n');
	for (const e of errors) console.error(`  - ${e}`);
	console.error('');
	process.exit(1);
}

console.log(
	`✓ static deployment verified: ${Object.keys(STATIC_ROUTES).length} static shells + ${RECOVERY_PAGE} + installable PWA assets, _routes.json excludes page loads and protects /api/* and /admin`
);
