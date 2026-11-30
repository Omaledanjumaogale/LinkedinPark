import type { RequestHandler } from './$types';

// Prerendered at build time: sitemaps are crawled, not browsed, so they should
// never consume a Worker request.
export const prerender = true;

export const GET: RequestHandler = () => {
	const base = 'https://linkedinpark.pages.dev';
	const routes = ['', '/login', '/checkout', '/app'];
	const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${routes.map((route) => `\t<url><loc>${base}${route}</loc></url>`).join('\n')}
</urlset>`;

	return new Response(body, {
		headers: { 'content-type': 'application/xml' }
	});
};
