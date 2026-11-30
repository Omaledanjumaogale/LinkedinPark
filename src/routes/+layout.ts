// Static-first deployment: every page that does not need per-request server
// work is prerendered to a real HTML file at build time. The Cloudflare
// adapter then excludes those paths from `_routes.json`, so a plain page
// load never invokes a Worker function. This keeps the deployment inside the
// Functions request allowance and — because Cloudflare "fails open" — visitors
// still get the full page even when the allowance is exhausted.
//
// Routes that must stay dynamic opt out in their own files:
//   - /admin          (admin/+page.server.ts) — cookie session checks
//   - /app/[slug]     (app/[slug]/+page.ts)   — unknown-slug 404 handling
//   - /api/*          (endpoints)             — auth, AI, LinkedIn, health
export const prerender = true;
