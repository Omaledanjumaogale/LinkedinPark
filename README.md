# LinkedinPark

**The LinkedIn growth operating system.** One enterprise workspace that harmonises the strongest open-source LinkedIn engines — Content OS, LinkedIn Content Creator, LinkedIn Content Engine, Ai-LinkedIn-Engine, Catalyst's Linkedin-Engine framework pack and the LinkedIn Autonomous Content Creation Agentic System — into a single governed product.

> **Plans:** Full Access **₦5,000 / 14 days** and Standard **₦10,000 / 14 days** (Nigerian Naira). Both include every module and are capped at **3 LinkedIn posts per rolling 24 hours**; Composio usage is billed to the deployment owner, never to the customer.

---

## What it is

LinkedinPark is a working SvelteKit + Tailwind application. It runs end-to-end in the browser with a seeded demo company (Fieldnote Studio), a deterministic seven-agent generation engine and a hard scoring gate — and when the backend is configured it syncs to Convex, generates with AGNES AI and pushes posts straight into LinkedIn.

## Harmonised feature map

| Source system | Adopted into LinkedinPark |
| --- | --- |
| `salim-ship-it/content-os` | Evidence-first workflow, voice profile, guardrails, pillars, creator analysis, sources & swipe files |
| `AgriciDaniel/linkedin-content-creator` | Content calendar, scheduling, batch generation, carousel/document posts, hashtag panel, LinkedIn preview |
| `tssarathi/linkedin-content-engine` | Research pipeline (GitHub analyser, supervisor, news, trends, fact checker, synthesiser) + strategist/copywriter/editor/optimizer content team |
| `themubiin/Ai-LinkedIn-Engine` | Topic discovery, voice-aligned writing, AI visuals, scheduled publishing, human approval gate |
| `VilhelmVooDoo/Linkedin-Engine` | Profile optimization playbook, hook/format library, lead scoring (5-dimension rubric), DM funnels, CTA playbooks |
| `sarveshtalele/...agentic-system` | Ingestion pipeline (PDF/web/image/text), RAG (chunker, vector store, hybrid retriever), reviewer→rewrite score loop (threshold 86), graph memory |

## Live deployment

| | |
| --- | --- |
| Production site | **https://linkedinpark.ewinproject.org** |
| Pages.dev | https://linkedinpark.pages.dev |
| Backend (control plane) | Convex `efficient-dotterel-461` (eu-west-1) — accounts, sessions, entitlements, LinkedIn connection/page/publication mirrors (never provider tokens). *Status: Convex paused this deployment because the account exceeded free-plan limits; R2 stays authoritative, failed mirrors queue durably and drain automatically when Convex returns.* |
| Bulk data plane | Cloudflare R2 `linkedinpark-state` bucket — full workspace-state snapshots via `/api/sync/state/[slug]` (free storage, zero egress, single-key overwrite) |
| Health | `/api/health` — Convex connectivity, AGNES AI, OAuth, admin console, ecosystem binding |
| Super admin | `/admin` — credentials validated against the Convex backend (hashed, 12 h sessions) |
| Ecosystem manifest | `/api/ecosystem/manifest` |
| LinkedIn publishing | Composio-hosted OAuth → Company Page publishing via `/api/linkedin/{connect,callback,status,pages,select,publish,schedule,cancel,disconnect,webhook}`. Posts use `POST /rest/posts` with an organisation author, `w_organization_social` + `r_organization_admin` scopes, a 3-per-24h quota, idempotent publication ledger and real post URN/permalink. Manual push (copy + composer) still works without credentials |
| Durable queue | R2 outbox drained by an external scheduler hitting `POST /api/cron/dispatch` (header `x-cron-secret`) every 5 minutes, plus the authenticated `/api/linkedin/status?drain=1` opportunistic drain. `.github/workflows/linkedin-dispatch.yml` ships this five-minute schedule (set the `CRON_SECRET` repository secret) and also retries the queued Convex mirror |
| Ecosystem hub | Part of the **EWIN Project Ecosystem** — registered in `Omaledanjumaogale/E_WIN_Project_Ecosystem` |

**Sign-in:** Google and GitHub OAuth (server-side code exchange in Convex; 30-day hashed sessions) plus the instant demo workspace. AGNES AI (`agnes-2.5-flash`) powers live generation with an automatic deterministic fallback; workspace state syncs through the R2 bulk-data plane (Convex fallback) with hash-gated, debounced pushes — unchanged state never generates a backend write.

### Static-first request budget

Built for Cloudflare Pages' shared Functions allowance: every public page is prerendered to a real HTML file and excluded from Worker invocation via `_routes.json`, so pure page loads never consume a Function request and the site keeps serving static shells + the recovery page even if the allowance is exhausted (Cloudflare fails open).

| Static (prerendered, no Worker) | Dynamic (Worker-invoked) |
| --- | --- |
| `/`, `/login`, `/checkout`, `/onboarding` | `/api/*` — auth, OAuth callbacks, AI, LinkedIn, health, manifest, state sync |
| `/app` + all 12 module pages | `/admin`, `/admin/*` — cookie-gated super-admin console |
| `/sitemap.xml`, `404.html` recovery page | `/app/*` unknown slugs — real 404 via the dynamic catch-all |

`scripts/verify-static.mjs` runs as part of `npm run build` and fails the build if any static shell or the recovery page is missing, or if `_routes.json` no longer excludes page loads / include the protected paths.

#### Post-deploy verification checklist

```bash
BASE=https://linkedinpark.ewinproject.org
# 1. static pages: 200 + text/html, no Worker needed
for u in / /login /checkout /app /app/studio /app/billing; do curl -s -o /dev/null -w "%{http_code} %{content_type} $u\n" "$BASE$u"; done
# 2. recovery page for unknown public routes (404 with navigation, not “Not Found”)
curl -s "$BASE/no-such-page" | grep -q "Service temporarily limited" && echo "recovery page OK"
# 3. protected backend still served by the Worker
 curl -s "$BASE/api/health" | grep -q '"status":"ok"' && echo "api OK"
# 4. state sync endpoint
curl -s "$BASE/api/sync/state/linkedinpark"   # {"ok":true,"available":…}
```

## Run it

```bash
npm install
npm run dev
```

Open the printed URL.

- Landing page → **Enter the live workspace**, or go directly to `/login?demo=1`
- Checkout: `/checkout` activates the ₦5,000 / 14-day Full Access pass; `/checkout?plan=standard` activates the ₦10,000 / 14-day Standard pass (simulated)
- Workspace: `/app` — 13 full modules

### Quality checks

```bash
npm run check     # svelte-check + TypeScript
npm run build     # Cloudflare Pages build
npm run preview
```

## Modules

| Area | Capability |
| --- | --- |
| Command Center | Metrics, reach chart, focus queue, content queue, lead signals, profile summary |
| Content Studio | Brief → 7-agent run → live trace → editor → preview → 4-dimension score gate → hooks → publish |
| Research Radar | Trend velocity cards, daily research brief, source library with indexing, idea pipeline |
| Calendar | Month/agenda views, scheduling modal, cadence, best windows, autopilot week planning |
| Lead Engine | Pipeline + scored list, 5-dimension scoring, tiers, AI connection notes, stage advancement |
| Profile Lab | Section audit with diagnosis/rewrite, headline formula lab, CTA playbook, featured sequencing |
| Voice & Brand | Positioning, beliefs, pillars, banned words, guardrails, evidence approvals, cadence |
| Library | Posts/ideas/sources with search, filters, duplication, CSV export |
| Agent Roster | 12 specialists with models/tools/latency, run history, full traces, model routing |
| Automations | 4 live automations, pause/resume, audit trail |
| Analytics | 12-week chart, funnel, format performance, top hooks, audience donut, analyst synthesis |
| Frameworks | 20-item playbook library (hooks, formats, headlines, CTAs) |
| Billing | ₦5,000 / 14-day Full Access pass, usage meters, invoices, seats |
| Settings | Workspace, members/roles, integrations, audit trail, guardrails, demo reset |

## The pipeline

```
Ingestion → Cleaning → Keywords → Hybrid RAG retrieval
→ Strategist → Copywriter → Reviewer (score gate ≥ 86)
→ Rewrite Agent (max 2 iterations) → Optimizer → Human approval → Publish
```

Scoring follows the four-dimension rubric: Hook Power, Voice Authenticity, Value Density, Engagement Potential (0–25 each, 100 total).

## Production stack

- **SvelteKit 2 + Svelte 5** — application framework, runes-based reactivity
- **Tailwind CSS 4** — design system (`src/app.css`)
- **Convex** — live backend (`convex/`): workspaces, users + OAuth sessions, agent runs, posts, leads, voice profiles, audits, `workspaceState` snapshot sync, super-admin sessions, ecosystem heartbeat
- **AGNES AI** — `agnes-2.5-flash` via the Convex AI action (`/api/ai/generate`) with deterministic fallback
- **Cloudflare Pages** — `@sveltejs/adapter-cloudflare`, `wrangler.toml`, custom domain `linkedinpark.ewinproject.org`
- **OAuth** — Google + GitHub code exchange in Convex (`/api/oauth/exchange`)
- **Demo mode** — seeded state in `localStorage` (`linkedinpark.workspace.v1`), auto-replaced by live backend state when connected

## Environment

See `.env.example`. Demo mode is opt-in: set `PUBLIC_DEMO_MODE=true` (already set in `wrangler.toml` for the deployed site). Provider keys are only needed for live generation and publishing.

Publishing requires `COMPOSIO_API_KEY`, `COMPOSIO_LINKEDIN_AUTH_CONFIG_ID`, `COMPOSIO_WEBHOOK_SECRET`, `APP_BASE_URL` and `CRON_SECRET`. On Cloudflare Pages add them with `npx wrangler pages secret put <NAME> --project-name linkedinpark`; `APP_BASE_URL` and `LINKEDIN_API_VERSION` are plain vars in `wrangler.toml`. The Composio auth config must grant `w_organization_social` and `r_organization_admin` (Community Management API) — `w_member_social` is never requested.

`COMPOSIO_API_KEY` is the deployment owner's key: Composio usage and charges for hosted LinkedIn connections are billed to that account, not to customers. Customers pay only the one-time 14-day pass (Full Access ₦5,000 or Standard ₦10,000); both plans are capped at 3 LinkedIn posts per rolling 24 hours.

## Repository

```text
src/routes/+page.svelte        # Marketing site
src/routes/admin/              # Super-admin console (EWIN control plane)
src/routes/api/auth/…          # Google/GitHub OAuth + session/logout
src/routes/api/sync/state/     # R2-backed workspace-state sync (bulk data plane)
src/routes/api/linkedin/…      # Composio connect/callback, pages, publish, schedule, webhook
src/routes/api/cron/dispatch   # Protected outbox + Convex-mirror drain
src/routes/login|checkout      # Demo sign-in / plan activation
src/routes/onboarding/         # 4-step workspace setup
src/routes/app/…               # 13 workspace modules
src/lib/engine.ts              # Generation, scoring, lead scoring, formatting
src/lib/store.svelte.ts        # Reactive state, actions, persistence
src/lib/data/seed.ts           # Seeded demo company
src/lib/components/            # App shell, previews, traces, charts, modals
convex/                        # Production schema + queries/mutations
```

© 2026 LinkedinPark. The LinkedIn growth operating system.
