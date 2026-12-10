import { env as publicEnv } from '$env/dynamic/public';
import type { RequestHandler } from './$types';

// Prerendered at build time: sitemaps are crawled, not browsed, so they should
// never consume a Worker request.
export const prerender = true;

export const GET: RequestHandler = () => {
	// Canonical production domain. PUBLIC_SITE_URL is honoured when it points at
	// a real host; a local dev value (localhost) must never be baked into the
	// prerendered sitemap, and the *.pages.dev deployment alias is not canonical.
	const configured = (publicEnv.PUBLIC_SITE_URL || '').replace(/\/$/, '');
	const base =
		configured && !/localhost|127\.0\.0\.1|\.local($|:|\/)/.test(configured)
			? configured
			: 'https://linkedinpark.ewinproject.org';
	const routes = ['', '/login', '/checkout', '/onboarding'];
	const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${routes.map((route) => `\t<url><loc>${base}${route}</loc></url>`).join('\n')}
</urlset>`;

	return new Response(body, {
		headers: { 'content-type': 'application/xml' }
	});
};
