import { error } from '@sveltejs/kit';

// The catch-all workspace route stays dynamic: it only exists to turn unknown
// /app/* slugs into a proper 404. Every real module page is a sibling static
// route (e.g. /app/studio) and is prerendered by the root layout.
export const prerender = false;

// The app renders client-side against the hydrated workspace snapshot. Any unmatched
// workspace route is a genuine mistake, so show the SvelteKit error page.
export function load({ params }) {
	if (!params.slug) return {};
	error(404, 'Workspace page not found');
}
