# Ottimo

Ottimo is an open-source website audit engine and the web app around it. Give it a website and it audits it in a real browser, explains what to fix first, and verifies the improvement on re-audit. The hosted service built on it is Ottimo Performance Verification for small agencies with clients of their own: the agency does the implementation work, Ottimo provides the independent before/after evidence.

- **Live site:** <https://ottimo-site.netlify.app>
- **Hosting:** Netlify (static site + serverless functions)
- **Identity and data:** Supabase project `ottimo` (EU West, `eu-west-1`) — Supabase Auth plus PostgreSQL

`https://ottimo.site` is not attached to the deployment and does not resolve; the live site is the Netlify URL above.

**Discover. Measure. Understand. Improve.**

## Documentation

- [Local development workflow](docs/local-development.md) — cross-repo setup,
  daily work, tests, Supabase, Netlify build and troubleshooting.
- [Deployment](docs/deployment.md) — Netlify configuration, environment
  variables, Supabase setup and post-deploy checks.
- [Local Supabase development](docs/local-supabase-development.md) — database
  contracts, migrations and the local Supabase CLI.
- [Audit engine](docs/audit-engine.md) and
  [architecture](docs/architecture.md) — how measurement and analysis fit together.

## Contributing and license

Ottimo is an open-source project. See [CONTRIBUTING.md](CONTRIBUTING.md) for
the split-repo setup, pull-request and audit-engine rules. The app is MIT
licensed; see [LICENSE](LICENSE). The shared packages are also MIT licensed
(their repositories include a `LICENSE` file).

## Repository split

This app repository is frontend-only. The public `@ottimo/api` repo owns
Netlify functions, server services and Supabase; `@ottimo/contracts`,
`@ottimo/engine` and `@ottimo/components` are shared packages consumed through
local `file:` dependencies.

```text
contracts -> engine -> api/app
components -> app
```

The app pins the API in `api-rev.txt` and the shared packages in
`shared-rev.txt`. Netlify checks out only this repo and prepares the public
pinned checkouts during `prebuild`. See the local development workflow for the
one-time setup and the clean-build simulation.

## What you can do with this code

- **Run a real-browser audit of any website you point it at** — up to 10 pages per audit, one page at a time, across five lenses: Performance, Search / SEO, Accessibility, Technical, and AI readiness. Every number is labelled measured, inferred, or unavailable, and unavailable evidence stays unavailable rather than being invented.
- **Get a prioritised fix list, not just a score.** Each issue carries the evidence behind it (page, element, failing HTML, resource URLs and status), a confidence and an effort derived from that evidence, and a health score with per-lens scores.
- **Verify a fix on re-audit.** A finding is only marked verified when a re-audit proves it. A finding that merely disappears is `inconclusive` unless every affected page was measured in the re-audit.
- **Run it locally on your own machine** for testing and for heavy sites that cannot run under the hosted 1024 MB ceiling — see Run locally below. Local sign-up mail is caught by Mailpit, so nothing leaves your machine.
- **Share a report** with a revocable link, or export it as standalone HTML and print to PDF.
- **Use it as a library-shaped engine:** the audit engine is an internal bounded module (`src/audit-engine/`) — collection and analysis stay isolated from UI, persistence, and presentation — so it can be studied, tested, and later extracted without changing the product-facing contract. The engine always has an open-sourced version, and a closed version coexists alongside it for proprietary features — see `docs/adr-002-audit-engine-visibility.md`, reframed for that coexistence in December 2026.
- **Build on it:** add a website, run audits, read the reports, and extend the lenses, rules, and checks.

## What an audit measures

An audit runs in Chromium, lab data only — there is no real-user (CrUX / Search Console) field data. Every number is labelled as measured, inferred, or unavailable. Unavailable evidence stays unavailable; Ottimo would rather say "unknown" than give you a made-up number.

- **Five lenses, live:** Performance, Search / SEO, Accessibility, Technical, AI readiness.
- **Experience / usability** is product direction. The live engine does not measure it yet, and its absence is never turned into a score.
- **Scope:** up to 10 pages per audit, one page at a time, one Chromium at a time. Dozens of checks across the five lenses, with per-page findings, evidence (page, element, failing HTML, resource URLs and status), and an overall health score with category scores.
- **Partial audits are handled honestly:** failed pages are retried up to 3 attempts within a 240-second run budget. If pages still cannot be measured, the report says so in plain language ("5 pages couldn't be loaded"), offers a retry, and the hero score carries a caveat such as "Based on 5 of 10 pages". Partial audits count as an attempt against the monthly audit cap.
- **INP:** lab audits measure INP with a bounded synthetic interaction pass (up to 16 safe scripted interactions in a 5-second budget, after load measurement — clicks and typed input, never a form submit, never a navigation away). The figure is labelled synthetic lab data everywhere it is shown, not real-user data. A page with nothing to interact with still reports INP as not measured. Real-user INP from the CrUX API is a separate, unbuilt follow-up.
- **CLS** is computed per the web-vitals session-window definition, over the full page lifetime.
- **Confidence and effort** on each issue are derived from the evidence the audit already carries (PR #406): confidence from the evidence type — direct observation high, lab timing or a server-fetched file medium, unresolvable evidence low; effort from scope — a site-level or single-resource fix low, a page finding by affected-page count.
- **The entry page counts double** in the health score (its checks are weighted 2×, disclosed in the report's methodology line); stored scores from earlier audits are not rewritten. Findings and the priority queue use one scale. The report's structure section is labelled "Site structure" — it describes observed page relationships, it does not claim to have driven a user journey.
- **Verification requires proof:** a fix is only marked verified when a re-audit proves it. A finding that merely disappears is `inconclusive` ("not detected in this audit") unless every affected page was measured in the re-audit. Actions are matched to findings by fingerprint, never by action id.
- **Accessibility findings are observations, not a WCAG compliance guarantee.** Search and technical signals are not rankings, traffic, or conversion outcomes. AI-readiness signals must not imply guaranteed visibility in AI systems.
- **Technology detection** matches real library filenames, tokens, and distinctive markers — never bare substrings. Currently detected, live: WordPress, WooCommerce, Shopify, React, Next.js, Vue, Angular, Svelte, Nuxt, jQuery, Tailwind, Bootstrap, Google Analytics / Tag Manager, Cloudflare, Astro, and Netlify.

The engine is documented in [docs/audit-engine.md](docs/audit-engine.md).

**Not yet built:** scheduled audits or automated monitoring (monitoring on the hosted service is hands-on, by a person), audit alerts, teams, or an API / agent interface. There is no API, no MCP endpoint, and no API keys. Re-audit comparison *is* built: stored audits carry a comparison against the previous audit of the same site, and the report shows what changed.

## Accounts and sign-in

Ottimo uses passwordless email sign-in through Supabase Auth. There are no passwords.

- **New account — `/start`:** enter a website name/URL and an email address. The server creates the account and workspace, associates the website, and sends a verification email.
- **Returning user — `/signin`:** enter the account email. A magic-link email is sent.
- **Confirmation — `/auth/confirm`:** the emailed link points at `/.netlify/functions/auth-verify?token_hash=…&type=signup|magiclink`. A GET only redirects to `/auth/confirm` without verifying anything; only pressing **Sign me in** POSTs the token, the server verifies it, completes the account lifecycle, sets the HttpOnly `ottimo_auth` session cookie, and lands on `/app/dashboard`. The token is spent only by that explicit submit, so a link preview, prefetcher, or scanner cannot consume it first. Stale or already-used links land on `/auth/error` with a one-tap resend.
- **Sessions** are provider-managed Supabase sessions, verified server-side per request. No session secret is readable by JavaScript or stored in localStorage — the session lives in the HttpOnly `ottimo_auth` cookie, and the browser caches session metadata only, never a token. Server credentials never reach the browser.
- **Sensitive actions** (email change, account export, account deletion) require a fresh magic-link sign-in within the last 15 minutes. An email change is staged through the user's own token and only takes effect after the new address confirms — it is never applied directly.
- The session loading gate times out after 10 seconds with Try again / Sign in instead of hanging. A returning user sees the app shell immediately from a cached session (metadata only, never a token) while the session verifies in the background; only a confirmed 401 gates it.
- If a session expires mid-task, the user is routed to `/signin?expired=1` and returns to where they left off — an audit already running keeps going server-side, and the run page reattaches on return.

Email delivery uses custom SMTP configured in the Supabase dashboard. The Confirm-signup and Magic-link templates send their `TokenHash` to the Ottimo verification endpoint, never a provider session in a URL fragment.

## Websites and audits

Websites belong to exactly one workspace. Any workspace owner can add websites and audit any URL in their own workspace — no platform role is needed for that. The `admin` role only gates the admin console at `/app/admin`.

- **Add a website — `/app/websites`:** name and URL. The website is stored in the workspace's `websites` table in Supabase. Websites can also be removed and renamed.
- **Run an audit — `/app/audits/new`:** pick a website (or enter a URL). A website record is created automatically when you run the audit.
- **Audit flow:** the app posts a `websiteId` to `/.netlify/functions/audit-start`, which verifies the session, checks the website belongs to the caller's workspace, checks the audit caps (see Limits below), queues a durable audit job, and returns HTTP 202 with a job ID. It then invokes the background worker `audit-site-background`, which re-resolves the website, runs the Chromium audit engine, and stores the report. The browser follows job state via `audit-status` instead of waiting on one synchronous request.
- **Progress is real, never fabricated:** the run page shows "N of M pages measured" once discovery has built the page queue, and "N pages measured so far" before that. Running audits are listed in the app and are returnable; a run with no progress for over an hour resolves to a terminal failed state instead of spinning forever; a failed run shows a plain-language error with the appropriate next step, not a blind reload.
- **Results:** `audits-list` and `audit-get` expose only released, tenant-owned audit data.
- **Sharing a report:** with a verified session, `audit-share-create` creates one active share link per audit (`/s/<token>`, 30-day expiry, revocable with immediate effect). The public share view needs no session and returns the same 404 for unknown, expired, and revoked tokens.
- **Export:** an audit report can be exported as standalone HTML ("Export report") and printed to PDF with Print → Save as PDF. There is no one-click server-side PDF.
- **Demo data:** there is none. The dashboard, websites, and audit pages are server-backed, and every report shown is a real audit. The public `/example-audit` sample-audit page, the deterministic Wikipedia fixture (`src/data/fixtures/wikipedia.ts`), and the seed fallback were removed in PR #427 — do not expect a sample report, and do not make CI fetch Wikipedia.

## Limits

These shape what the code's user can do, hosted or local:

- **10 pages per audit, 10 audits a month** on the hosted deployment. Audit attempts — including failed and partial runs — count against the monthly cap.
- **300 seconds** for the background audit worker, **1024 MB** of function memory on the hosted free tier — see Hard constraints below.
- **Concurrency 1.** One page at a time, one Chromium at a time.

## Stack

No Next.js. No Tailwind. The stack is:

- **Frontend:** React 19 + TypeScript + Vite, React Router 7 (7.18.7), a lightweight CSS design system
- **Hosting:** Netlify, free/dev plan — static site plus serverless functions assembled from `@ottimo/api` into `.netlify/functions` at build time
- **Audit engine:** Playwright 1.55 + Chromium (`@sparticuz/chromium` 149) + axe-core 4.10, in the background function `audit-site-background`
- **Identity and data:** Supabase, project `ottimo`, `eu-west-1`, Nano — Supabase Auth plus PostgreSQL
- **Tests:** Vitest 5 + Testing Library, Playwright end-to-end, pgTAP database contracts
- **Node:** 24 (`>=24 <25`, enforced in CI and Netlify)

## Hard constraints

Read these before proposing a change to the audit worker. They are not preferences.

- **Netlify function memory is 1024 MB, and cannot be raised on the free plan.** A deploy asking for `memory = 2048` fails ("Configuring function memory requires a Pro plan or higher", deploy `6b172861`). The worker must therefore stay light enough for 1024 MB — see the low-memory Chromium launch in the API repo's `src/services/site-audit-runner.ts`. The background function timeout is 300 seconds.
- **Concurrency 1.** One page at a time, one Chromium at a time.
- **Heavy pages fail in production.** Gymshark fails deterministically at first navigation — the renderer runs out of memory under the 1024 MB ceiling, and the M4 retry (3 attempts) dies the same way each time. This is page weight, not a Shopify block: Bleame, also a heavy Shopify store, completed. A lighter worker or a bigger host is the only real fix for this class; retrying harder cannot fix a resource ceiling.
- **Local dev is the key path for heavy audits.** A laptop runs stock Playwright Chromium with the machine's full RAM, no Netlify ceiling. Local is for testing and proof only — production stays as it is, and the VPS question stays open until the service needs it. Proven locally on 10 Dec 2026: Gymshark, which fails in production under the ceiling, completes locally.

## Run locally

Prerequisites: Git, Node 24, npm, Docker Desktop (on Windows, start it first — it needs its WSL2 backend), a checkout of this app repo, and a checkout of the public `@ottimo/api` repo as a sibling `../ottimo-split/api` (or set `OTTIMO_API_DIR`). The Supabase CLI is pinned as a devDependency (`supabase` 2.117.0) and installed by `npm install` — do not install it separately or globally.

```bash
npm install
npm run supabase -- start
npm run setup:local
npm run dev
```

- The first `supabase start` downloads the container images and takes about 15–20 minutes. It starts the full local stack — Postgres, Auth, API, Mailpit, Studio. Note: `npm run supabase -- db start` only starts Postgres, which is not enough — `npm run setup:local` reads the API URL, keys, and Mailpit URL from `supabase status`, and with only Postgres running the app shows "Authentication is not configured".
- `npm run setup:local` writes the local values into `.env` from `npm run supabase -- status` (local API `http://127.0.0.1:54321`, local Publishable and Secret keys, a generated `OTTIMO_AUDIT_WORKER_SECRET`, and `VITE_AUTH_REQUIRED=true`). It only writes localhost values, so it can never point the app at the hosted project. Run it again after a `supabase stop` / `start` if the local keys ever change.
- `npm run dev` starts Vite and a standalone Netlify Functions server together. The functions are assembled from the API commit recorded in `api-rev.txt` by `scripts/assemble-api-functions.mjs` into `.netlify/functions`; the build fails if the API checkout is at a different revision. Set `OTTIMO_API_DIR` to point at another API checkout. Vite proxies `/.netlify/functions/*` to the local Functions server. Open `http://127.0.0.1:5173`.
- Install Playwright's Chromium browser on first setup: `npx playwright install chromium`
- Sign-up mail never leaves the machine: the local stack's Mailpit catches it at **http://127.0.0.1:54324**. Sign up in the app, open Mailpit, find the sign-in email, click the link, then press **Sign me in** on `/auth/confirm` — you land on `/app/dashboard` with a real workspace in the local database.
- Without `.env`, the app says "Authentication is not configured" and auth endpoints answer 503. That is the symptom of a fresh clone with no `.env` — run the setup above, do not go looking for the old file.
- Local audits run in-process in the functions server, so they only live as long as it does: stopping `npm run dev` or the laptop sleeping kills any audit in flight. Closing the browser page is fine — the job stays listed in Audits — but the terminal must stay running.
- Local Supabase is disposable and separate from the hosted project. Rebuild it with `npm run supabase -- db reset` (destroys local state and reapplies the migrations in order). Stop it with `npm run supabase -- stop`.
- **Never put production credentials in `.env`, and never commit `.env`.** The file is gitignored. Local development must use the local Supabase URL and local keys, never production values.

Other modes: `npm run dev:vite` is frontend only (no serverless audit
endpoints); `npm run dev:functions` is functions only. For normal development,
prefer `npm run dev`. The full cross-repo workflow — shared-package rebuild
order, API revision pinning, the full test matrix and the clean Netlify-build
simulation — is in [docs/local-development.md](docs/local-development.md). The
full local Supabase guide is [docs/local-supabase-development.md](docs/local-supabase-development.md).

### Netlify build

Netlify checks out only this app repository. Its `prebuild` prepares the public
split repos at pinned revisions — `api-rev.txt` and `shared-rev.txt` — by cloning
them into `/tmp/ottimo-split` (overridable with `OTTIMO_SPLIT_DIR`), building
the shared packages, installing API dependencies, repointing the app's
`@ottimo/*` symlinks, and assembling the 31 functions. The split repos are
public, so cloning needs no token. If you restrict any of them to private
again, set `API_REPO_TOKEN` in Netlify Site settings → Environment variables
with read access to all four repos; without it the build fails clearly. Local
builds use the existing sibling checkouts and skip this step.

### Environment variables

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key used for Auth API calls |
| `SUPABASE_SECRET_KEY` | **Service-role key** (not the anon key). The functions send it as the PostgREST key; the anon key is rejected with `Invalid API key` |
| `OTTIMO_AUDIT_WORKER_SECRET` | Shared secret between `audit-start` and `audit-site-background`. Audits return 503 `AUDIT_SERVICE_NOT_CONFIGURED` without it |
| `OTTIMO_LOCAL_AUDIT` | Local-only. `true` makes the audit runner launch stock Playwright Chromium instead of the `@sparticuz/chromium` build. Set only by `scripts/dev-local.mjs`. Never set in Netlify |
| `VITE_AUTH_LOGIN_URL` | Client-side, build-time. Where the app sends a user who needs to sign in. Defaults to `/signin` |
| `VITE_AUTH_REQUIRED` | Client-side, build-time. Forces authentication outside production when `true`. Authentication is always required in production builds regardless |
| `OPENROUTER_API_KEY` | Server-side only, optional. Lights up the AI panel via `ai-explain`, which verifies the finding belongs to the caller's workspace, uses the stored finding text, and caps use at 50/day per tenant and per user. Without it the function answers 503 `AI_NOT_CONFIGURED` and no upstream call is made |
| `SITE_URL` | Build-time. Canonical site URL used when generating the public pages. Defaults to `https://ottimo-site.netlify.app` |

`OTTIMO_AUTH_LOGIN_URL` is not a live variable: the dead `auth-login` endpoint that used it was deleted (PR #357) and the variable is unreferenced anywhere. Do not set it.

In Netlify these are set in Site settings → Environment variables (Production — branch deploys and deploy previews are off; only production builds run). Changing one requires a redeploy to take effect. See `.env.example` and [docs/deployment.md](docs/deployment.md).

## Commands

Available scripts (`package.json`):

```bash
npm run dev            # Vite + local Netlify Functions server
npm run dev:vite       # frontend only
npm run dev:functions  # functions only
npm run setup:local    # write local Supabase values into .env
npm run build          # tsc + vite build + generate public pages
npm run build:e2e      # build for end-to-end tests
npm run preview        # vite preview
npm run test           # vitest run
npm run test:e2e       # playwright test (starts the full local environment)
npm run test:security  # security regression suite
npm run test:performance  # public performance budget check
npm run test:css-architecture  # CSS architecture check
npm run test:db           # run pgTAP contracts against the API project
npm run lint              # eslint .
```

`npm run test:e2e` starts the full local Vite + Netlify Functions environment and runs Chromium against representative rendered journeys.

## Architecture

- React + TypeScript + Vite, React Router for public/app routes; lightweight CSS design system
- Typed domain models in `src/types`; audit, authentication, persistence, and runtime integrations in `src/services`
- Replaceable audit boundary: `AuditProvider`. There is no local mock provider — local audits run through the same server path as production, with stock Playwright Chromium
- Server-side authenticated tenant repository; durable tenant state in Supabase (see Database), not Netlify Blobs
- The audit engine is an internal bounded module: collection and analysis stay isolated from UI, persistence, and presentation code. React code must not import Playwright, Node DNS APIs, or collectors. Server-side code invokes the engine and translates its report into Ottimo's domain model. The module could later be extracted into `@ottimo/audit-engine` without changing the product-facing contract — that decision is recorded in `docs/adr-002-audit-engine-visibility.md`. Per the 9 December open-core decision, the open engine always stays public, and a closed version coexists alongside it for proprietary features; the ADR was reframed to match in December 2026.

### Project structure

```text
src/
  components/       shared UI + layouts (now @ottimo/components)
  features/         dashboard, websites, audits, recommendations, platform views
  lib/              validation and formatting utilities
  pages/            public website pages
  services/         client-side audit, auth and persistence integrations
  styles/           global responsive design system
  types/            domain models
  tests/            unit / component tests
tests/
  e2e/              rendered browser journeys
docs/               architecture, deployment, local Supabase, ADRs

The public `@ottimo/api` repo owns `netlify/functions/**`, `src/services/**`
(server-side) and `supabase/**`. This app repo is frontend-only; `prebuild`
bundles the API functions into `.netlify/functions` for the single Netlify site.

## Database

The canonical database definition is in `@ottimo/api/supabase/migrations/`; this app checkout intentionally has no `supabase/` directory. Database contracts live in `@ottimo/api/supabase/tests/` (pgTAP). Run `npm run test:db` to run them against the local stack; `npm run supabase -- db reset` rebuilds from the API migrations. A schema change must update the API migration and its database contract together. Do not add obsolete tables merely to make an old test pass. Hosted migrations are deployed deliberately after review and merge — do not use the hosted database as the normal development database, and never run `npm run supabase -- db reset --linked` against it.

- **Durable tenant state** lives in Supabase, in `public.tenant_state` (`api/supabase/migrations/20261207190000_tenant_state.sql`) — one row per storage key (lifecycle, audits, audit jobs, usage), written by the Netlify functions with the service-role key. Netlify Blobs was removed in PR #330 and is no longer used anywhere.
- **Live relational tables** — `workspaces`, `workspace_members`, `websites`, `account_roles`, `contact_messages`, `rate_limit_buckets`. A user belongs to a workspace through membership; the earliest-created workspace is the tenant a sign-in resolves to. One website belongs to exactly one workspace.
- **Unwritten table — `audits`.** The `audits` table exists in the initial migration, but nothing writes it: audit reports live in `tenant_state` under the `tenant/<id>/audits` storage key, not in this table. Do not list it as a live table, and do not build on it expecting rows to appear; any code that reads it is reading a table that stays empty.
- **Dead tables — do not call these the source of truth.** `profiles`, `audit_findings`, `optimization_actions`, and `reports` exist in the initial migration, but no live code reads or writes them. They have not been dropped yet — that needs a live database check first.
- `service_role` bypasses row-level security, but PostgreSQL still requires table-level grants: without them every PostgREST call from the functions fails with 42501 "permission denied for table …". A grants migration exists (`api/supabase/migrations/20261207195000_grant_service_role_data_access.sql`, PR #331), but do not treat the repo migrations as the whole truth about live grants — repo/live grant drift is an open unverified item, and a live database check is still needed.

Production secrets and storage credentials are managed through the deployment environment and are never committed.

## Security

Auditing means the platform fetches URLs users submit. Treat this as first-class.

- **SSRF:** user-controlled targets are validated before navigation and revalidated on every redirect and every discovered page. Credentials, non-HTTP(S) protocols, non-standard ports, and DNS results in private/reserved ranges are rejected. Subresource requests are routed at browser-context level, so popups are covered by the same validation, service workers are blocked, and WebSocket handshakes are validated too (PRs #355, #407, #441). Application-level DNS validation cannot by itself eliminate every DNS-rebinding scenario — production infrastructure should additionally enforce network egress policy and rate limits.
- **Tenant isolation:** `tenant/<id>/…` keys plus an envelope `tenantId` checked on every read; repository queries filter by `workspace_id` / `user_id`; `saveAudit` enforces website ownership. Row-level security is on all tables, and data access is service-role-only through the Netlify functions: migration `20261211220000` revokes the `authenticated` PostgREST grants and policies, so the browser has no direct table path and plan caps cannot be bypassed around the functions.
- **Resource protection:** timeouts, request limits, page limits, concurrency limits, response-size limits, retry policies, and cancellation — plus rate limits and the monthly audit cap above. Rate limits are durable and shared across function instances (Postgres-backed, keyed by IP and email where an email is involved, keys hashed), and audit attempts — including failed and partial runs — count against the monthly cap.
- **Headers:** `netlify.toml` sets HSTS (`max-age=31536000; includeSubDomains; preload`), Content-Security-Policy, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, Referrer-Policy, and Permissions-Policy. HSTS is repo-owned in `netlify.toml`, not left to the platform default.
- **Secrets:** none in the repo. The service key never leaves the server; the worker secret is compared in constant time. The open `collect-page` fetch proxy (M2) was deleted, not patched — the endpoint returns 404.
- **AI:** AI must never invent measurements, silently modify audit results, or become a source of measurement truth. Deterministic discovery, evidence, and audit logic come first; AI may explain findings grounded in actual audit evidence. The AI panel is wired to OpenRouter through a server-side function (`ai-explain`) and is inert without `OPENROUTER_API_KEY`: no key, no upstream call, the panel falls back honestly and the function answers 503 `AI_NOT_CONFIGURED`. `ai-explain` verifies the audit and finding belong to the caller's workspace, explains the stored finding (not client-supplied text), and is capped at 50 requests/day per tenant and per user.

## Testing and CI — the gate

CI runs the Quality Gate on pull requests to `master` and on pushes to `master` (`.github/workflows/quality.yml`): it checks out `@ottimo/api`, `@ottimo/contracts`, `@ottimo/engine` and `@ottimo/components`, builds the shared packages, installs both app and API dependencies, and runs unit tests, the security regression suite, lint, CSS architecture, build, the public performance budget, and rendered-page end-to-end tests. The build enforces `api-rev.txt` against the API checkout, so a moved API revision fails CI. Database migrations and pgTAP contracts are validated by the `@ottimo/api` repo's Database tests workflow on changes under `supabase/**`; this app checkout has no `supabase/` path. The split repos are public, so Actions
checks them out without a token; if you restrict visibility again, set
`API_REPO_TOKEN` with read access to all four repos.

**CI is the gate for merging.** A PR is not done until all checks are green. There is no Netlify deploy preview to check — branch deploys and deploy previews are off, so local verification plus GitHub Actions CI are the pre-merge gates and the production deploy after merge is the live check. Do not merge around a failing check, and do not claim green without observing the checks.

Contributing rules (see [CONTRIBUTING.md](CONTRIBUTING.md)):

- One item, one PR, one branch from `master` (`feat/…`, `fix/…`, `docs/…`). Never work on two items at once, and do not run parallel work on overlapping files.
- No merge except by Adrian himself, or under his delegated watcher flow.
- Snapshot pushes list **only** the files the item changed. After pushing, read the PR diff back and confirm it contains only those files. A whole-tree snapshot push can silently revert other work — PR #361 did exactly that to PR #360 — which is why the list-only rule exists.
- Do not remove, weaken, or bypass tests to make a build pass. Do not claim a feature is complete because it compiles. A fix does not count until the end-to-end result lands.
- For every completed task, report what changed, why it matters, what was tested, what passed, what failed, what remains incomplete, and any decisions requiring Adrian's input. Never claim something is deployed without verifying the deployment.

Deployment is documented in [docs/deployment.md](docs/deployment.md). Database work is documented in [docs/local-supabase-development.md](docs/local-supabase-development.md) and the API repo's [supabase README](../ottimo-split/api/supabase/README.md). Accessibility is a baseline, not an add-on: semantic HTML, keyboard support, visible focus, sufficient contrast, reduced-motion support, and automated axe-core checks.

