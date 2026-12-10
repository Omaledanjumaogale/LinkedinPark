# LinkedinPark

**The LinkedIn growth operating system.** One governed workspace that harmonises the strongest open LinkedIn engines — Content OS, LinkedIn Content Creator, LinkedIn Content Engine, Ai-LinkedIn-Engine, the Catalyst framework pack and the agentic content system — into a single product for founders and consultants.

> **Plans:** Full Access **₦5,000 / 14 days** and Standard **₦10,000 / 14 days** (Nigerian Naira). Both include every module and are capped at **3 LinkedIn posts per rolling 24 hours**. Composio usage is billed to the deployment owner, never to the customer.

---

## What it is

LinkedinPark is a production SvelteKit 2 + Svelte 5 application. Every workspace starts empty by design: no sample company, no demo accounts, no fabricated metrics. Templates, frameworks and agent definitions are reusable product content; identity, posts, leads, analytics and money are always the signed-in owner's real records.

R2 is the store of record. Convex is an optional mirror with a durable retry outbox. When no AI provider is configured the on-device composer drafts locally and every surface says so instead of implying a live model.

## Live deployment

| | |
| --- | --- |
| Production | **https://linkedinpark.ewinproject.org** |
| Pages.dev | https://linkedinpark.pages.dev |
| Control plane | Convex `efficient-dotterel-461` (eu-west-1) — accounts, entitlements and mirrors. When Convex is paused or over plan limits, R2 stays authoritative and mirrors queue durably. |
| Data plane | Cloudflare R2 `linkedinpark-state` — per-user workspace snapshots, identity, LinkedIn state, affiliate ledger and outboxes |
| Auth | Google + GitHub OAuth, PBKDF2 credentials, 30-day HMAC-signed `lp_session` cookie; R2 identity records |
| Health | `/api/health` · integration truth table at `/admin` → Integrations |
| Super admin | `/admin` — server-validated credentials, 12 h `lp_admin` grant or super-admin user session; unlimited posting |
| Affiliate wallet | `/app/wallet` — 25% of each recorded Full Access payment from a direct downline, mirrored to the central E-WIN wallet |
| Ecosystem | `/api/ecosystem/manifest`, registered in `Omaledanjumaogale/E_WIN_Project_Ecosystem` |

### Static-first request budget

Public pages are prerendered to real HTML and excluded from Worker invocation by `_routes.json`. `/api/*`, `/admin` and unknown `/app/*` slugs stay dynamic. `scripts/verify-static.mjs` fails the build if a static shell, the recovery page or the route exclusions go missing.

```bash
BASE=https://linkedinpark.ewinproject.org
for u in / /login /checkout /app /app/studio /app/billing; do curl -s -o /dev/null -w "%{http_code} %{content_type} $u\n" "$BASE$u"; done
curl -s "$BASE/api/health" | head -c 400
curl -s -o /dev/null -w "%{http_code}\n" "$BASE/api/workspace/state"
```

## Run it

```bash
npm install
cp .env.example .env.local
npm run dev
```

- Landing → **Enter the live workspace** or `/login`
- Checkout → `/checkout` (Full Access) · `/checkout?plan=standard` (Standard)
- Workspace → `/app` and its modules

### Quality checks

```bash
npm test          # node test suite
npm run check     # svelte-check, must be 0 errors / 0 warnings
npm run build     # vite build + static route verification
npm run audit:width
```

## Modules

| Area | Capability |
| --- | --- |
| Command Center | Live metrics, focus queue, content queue, lead signals, profile summary |
| Content Studio | Brief → agent run → live trace → editor → preview → score gate → hooks → publish |
| Research Radar | Trend velocity, daily brief, indexed sources, idea pipeline |
| Calendar | Month/agenda views, scheduling, cadence, best windows, autopilot week |
| Lead Engine | Pipeline, 5-dimension scoring, tiers, AI notes, stage advancement |
| Profile Lab | Section audit, headline lab, CTA playbook, featured sequencing |
| Skill Passport | Evidenced vs self-declared skills linked to the E-WIN identity, pillars as suggestions, JSON export |
| Voice & Brand | Positioning, beliefs, pillars, banned words, guardrails, cadence |
| Library | Posts, ideas and sources with search, filters, duplication and CSV export |
| Agent Roster | 12 specialists with models, tools, latency, runs and traces |
| Automations | Create/configure automations, pause/resume, JSON log export, derived run counters |
| Analytics | Ranked posts, reach/engagement/leads, funnel, formats, hooks, CSV |
| Frameworks | 20 playbooks: hooks, formats, headlines, CTAs |
| Affiliate Wallet | Central E-WIN ID, permanent referral link, downline, 25% ledger |
| Billing | Pass status, usage meters, invoices, seats, effective policy |
| Settings | Workspace, members/roles, integrations, audit, guardrails, reset |

## Integrations

| Channel | Direction | Configuration | Honest state |
| --- | --- | --- | --- |
| E-WIN central hub | inbound signed instructions | `HUB_INSTRUCTION_SECRET` | Without it `POST /api/hub/instructions` returns `503 {configured:false}`; instructions queue for review and never auto-execute |
| GuruBot agent OS | outbound handoff | `GURUBOT_HANDOFF_URL`, `GURUBOT_API_TOKEN` (optional `GURUBOT_AGENT_ID`, `GURUBOT_WORKSPACE_ID`) | `/api/gurubot/handoff` reports `configured:false` and refuses to send until both exist |
| Convex | mirror + outbox | `PUBLIC_CONVEX_URL` | Health and queued count are probed live; R2 writes never depend on it |
| Composio / LinkedIn | publish | `COMPOSIO_API_KEY`, `COMPOSIO_LINKEDIN_AUTH_CONFIG_ID`, `COMPOSIO_WEBHOOK_SECRET` | Connections and pages report disconnected until OAuth completes |
| Payments | inbound webhook | `PAYMENT_WEBHOOK_SECRET` (`EBOOK_PAYMENT_WEBHOOK_SECRET` for the legacy alias) | HMAC required; idempotent on `paymentId` |
| Central wallet | outbound credits | `EWIN_WALLET_CREDIT_URL`, `EWIN_WALLET_TOKEN` | Local ledger stays credited and retries through the outbox |

`/admin` → **Integrations & ecosystem** probes all of the above on demand and links the last GuruBot handoff outcome. Configuration is never inferred from copy.

## Affiliate policy

Every account carries a permanent central E-WIN user id and an `CB-XXXXXXXX` code (legacy `LP-` codes still resolve). When a payment succeeds for a referred account, the direct sponsor is credited **25%** of the payment in integer kobo. The ledger is idempotent on `paymentId` and mirrored to the central wallet through a durable outbox.

```
POST /api/payments/subscription/complete
x-ewin-signature: <hex HMAC-SHA256 of the raw body>
x-ewin-timestamp: <unix ms, optional>
{ paymentId, buyerEmail | buyerEwinUserId, amountNaira | amountKobo, currency: "NGN", productId, status: "success" }
```

The legacy `/api/payments/ebook/complete` route is a signed compatibility alias for platforms that still emit `ebookId`; it records the same commission. E-book catalogue pricing and settlement are owned by the central E-WIN hub, not this application.

## Production stack

- **SvelteKit 2 + Svelte 5** runes, **Tailwind CSS 4** design system (`src/app.css`)
- **Cloudflare Pages** via `@sveltejs/adapter-cloudflare`, custom domain `linkedinpark.ewinproject.org`
- **Cloudflare R2** authoritative store; **Convex** optional mirror
- **AGNES AI** `agnes-2.5-flash` with deterministic on-device fallback
- **Composio** LinkedIn OAuth + Company Page publishing (`w_organization_social`, `r_organization_admin`)

## Environment

See `.env.example` for the complete, sanitised list. Never commit real credentials. On Cloudflare Pages:

```bash
npx wrangler pages secret put <NAME> --project-name linkedinpark
```

`APP_BASE_URL` and `LINKEDIN_API_VERSION` are plain vars in `wrangler.toml`. Rotating `ADMIN_SESSION_SECRET` signs every session out. `GURUBOT_HANDOFF_URL` must be the exact HTTPS endpoint that accepts the JSON brief — no path is guessed.

## Repository

```text
src/routes/+page.svelte             # marketing site
src/routes/app/                     # workspace modules
src/routes/admin/                   # super-admin control plane
src/routes/api/                     # auth, generation, workspace, LinkedIn, hub, health
src/lib/components/AppShell.svelte  # navigation shell, plan state, mobile bar
src/lib/data/                       # empty-state seed + reusable templates
src/lib/server/                     # R2, identity, sessions, payments, hub, GuruBot, models
convex/                             # optional mirror functions
scripts/                            # static verifier, mobile audit, admin password
tests/                              # node:test suite
```

© 2026 LinkedinPark. The LinkedIn growth operating system.
