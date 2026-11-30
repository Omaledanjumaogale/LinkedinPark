import adapter from '@sveltejs/adapter-cloudflare';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: vitePreprocess(),
	kit: {
		adapter: adapter({
			platformProxy: { persist: false },
			// Static-first request budget: only paths that genuinely need server
			// work invoke a Worker function. Everything else is excluded via
			// `<all>` (build output, static files, prerendered pages), so pure
			// page loads never consume Functions requests and the site keeps
			// serving static shells + 404.html even if the shared allowance is
			// exhausted (Cloudflare fails open with nothing to run).
			//   /api/*   — auth, OAuth callbacks, AI, LinkedIn, health, manifest
			//   /admin   — cookie-gated super-admin console (+ /admin/*)
			//   /app/*   — unknown workspace slugs get a real 404; every real
			//              module page is prerendered and still served statically
			routes: {
				include: ['/api/*', '/admin', '/admin/*', '/app/*'],
				exclude: ['<all>']
			}
		}),
		alias: {
			$lib: 'src/lib'
		}
	}
};

export default config;
