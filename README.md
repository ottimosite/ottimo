# Ottimo

Ottimo is a performance-first React SaaS platform for web performance, technical SEO, accessibility, usability and AI-readiness. It audits a website, explains what to fix first, and verifies the improvement on re-audit.

- **Live site:** <https://ottimo-site.netlify.app>
- **Hosting:** Netlify (static site + serverless functions)
- **Identity and data:** Supabase project `ottimo` (EU West, `eu-west-1`) — Supabase Auth plus PostgreSQL

`https://ottimo.site` is not attached to the deployment and does not resolve; the live site is the Netlify URL above.

## Accounts and sign-in

Ottimo uses passwordless email sign-in through Supabase Auth. There are no passwords.

- **New account — `/start`:** enter a website name/URL and an email address. The server creates the account and workspace, associates the website, and sends a verification email.
- **Returning user — `/signin`:** enter the account email. A magic-link email is sent.
- **Confirmation — `/auth/confirm`:** the emailed link points at `/.netlify/functions/auth-verify?token_hash=…&type=signup|magiclink`. A GET only redirects to `/auth/confirm` without verifying anything; only pressing **Sign me in** POSTs the token, the server verifies it, completes the account lifecycle, sets the HttpOnly `ottimo_auth` session cookie and lands on `/app/dashboard`. The token is spent only by that explicit submit, so a link preview, prefetcher or scanner cannot consume it first. Stale or already-used links land on `/auth/error` with a one-tap resend.
- **Legacy links:** the implicit-flow hash callback (`#access_token=…`) remains as a fallback for links that still carry a URL fragment.

Email delivery uses custom SMTP configured in the Supabase dashboard. The Confirm-signup and Magic-link templates send their `TokenHash` to the Ottimo verification endpoint (see the auth boundary below), never a provider session in a URL fragment.

Sessions are provider-managed Supabase sessions verified server-side. The browser never stores session secrets or server credentials.

The session loading gate times out after 10 seconds with Try again / Sign in instead of hanging, and a returning user sees the app shell immediately from a cached session (metadata only, never a token) while the session verifies in the background; only a confirmed 401 gates it. If a session expires mid-task, the user is routed to `/signin?expired=1` and returns to where they left off — an audit already running keeps going server-side and the run reattaches on return.

## Websites and audits

Websites belong to exactly one workspace. Any workspace owner can add websites and audit any URL in their own workspace — no platform role is needed for that. The `admin` role only gates the admin console at `/app/admin` (see [docs/admin-access.md](docs/admin-access.md)).

- **Add a website — `/app/websites`:** name and URL. The website is stored in the workspace's `websites` table in Supabase and is then auditable.
- **Run an audit — `/app/audits/new`:** pick a website (or enter a URL). A website record is created automatically when you run the audit, as the page promises.
- **Audit flow:** the app posts a `websiteId` to `/.netlify/functions/audit-start`, which verifies the session, checks the website belongs to the caller's workspace, queues a durable audit job and returns HTTP 202 with a job ID. It then invokes the background worker `audit-site-background`, which re-resolves the website, runs the Chromium audit engine and stores the report. The browser follows job state via `audit-status` instead of waiting on one synchronous request.
- **Live audit scope:** performance, search/SEO, accessibility and technical quality. Usability and AI readiness are product direction; the live engine does not measure them yet and their absence is never turned into a score.
- **INP:** lab audits measure INP with a bounded synthetic interaction pass (up to 16 safe scripted interactions after load measurement) and label the figure as synthetic lab data, not real-user data. A page with nothing to interact with still reports INP as not measured. Real-user INP from the CrUX API is a separate follow-up.
- **Verification:** a fix is only marked verified when a re-audit proves it — a finding that merely disappears is `inconclusive` unless every affected page was measured in the re-audit.
- **Results:** `audits-list` and `audit-get` expose only released, tenant-owned audit data.

The audit engine is documented in [docs/audit-engine.md](docs/audit-engine.md). It never manufactures measurements: unavailable evidence stays unavailable.

## Run locally

Install dependencies first:

```bash
npm install
```

### Full local stack — recommended

```bash
npm run dev
```

This starts Vite and a standalone Netlify Functions server together. Vite proxies `/.netlify/functions/*` to the local Functions server.

Open `http://127.0.0.1:5173`.

Ottimo standardises on Node.js 24 for local development, CI and Netlify. Keep local Node aligned with the Node 24 runtime.

On first setup, install Playwright's Chromium browser:

```bash
npx playwright install chromium
```

### Frontend-only Vite mode

```bash
npm run dev:vite
```

Use this when you only need the React frontend. Serverless audit endpoints are not available in this mode.

### Functions-only debugging

```bash
npm run dev:functions
```

For normal development, prefer `npm run dev`.

### Environment variables

Demo mode needs no environment variables, but it is only a shell: `AuthBoundary` serves a hard-coded demo session (`demo-user` / `demo-tenant`) and no audit runs in it. For real local development, the server functions need the Supabase values below — run `npm run setup:local` to write them into `.env` from the running local Supabase stack (see [Local Supabase development](#local-supabase-development)); never commit real values.

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key used for Auth API calls |
| `SUPABASE_SECRET_KEY` | **Service-role key** (not the anon key). The functions send it as the PostgREST key; the anon key is rejected with `Invalid API key` |
| `OTTIMO_AUDIT_WORKER_SECRET` | Shared secret between `audit-start` and `audit-site-background`. Audits return 503 `AUDIT_SERVICE_NOT_CONFIGURED` without it |
| `OTTIMO_LOCAL_AUDIT` | Local-only. `true` makes the audit runner launch stock Playwright Chromium instead of the `@sparticuz/chromium` build — that is all it changes. The background worker still runs: `audit-start` always invokes `audit-site-background`, inside the local Functions server. Set on the Vite child by `scripts/dev-local.mjs` (Vite never runs audits); the switch that actually takes effect in the Functions process is `NETLIFY_DEV=true`, set by `dev-local.mjs` on the Functions child. Never set in Netlify |
| `VITE_AUTH_LOGIN_URL` | Client-side, build-time. Where the app sends a user who needs to sign in. Defaults to `/signin` |
| `VITE_AUTH_REQUIRED` | Client-side, build-time. Forces authentication outside production when `true`. Authentication is always required in production builds regardless |
| `SITE_URL` | Build-time. Canonical site URL used when generating the public pages. Defaults to `https://ottimo-site.netlify.app` |

`OTTIMO_AUTH_LOGIN_URL` is not a live variable: the dead `auth-login` endpoint that used it was deleted (PR #357) and the variable is unreferenced anywhere. Do not set it.

In Netlify these are set in Site settings → Environment variables (Production, Deploy Previews and Branch deploys). Changing one requires a redeploy to take effect.

## Local Supabase development

Ottimo has a version-controlled Supabase database workflow for local schema development and testing.

The complete guide is [docs/local-supabase-development.md](docs/local-supabase-development.md).

Quick start:

```bash
npx supabase db start
npx supabase db reset
npx supabase test db
```

Local Supabase runs independently from the hosted project and is disposable. Docker Desktop or another Docker-compatible runtime is required.

The canonical database changes live in `supabase/migrations/`. Database contracts live in `supabase/tests/` (pgTAP).

For database work, use:

```bash
npx supabase db reset
npx supabase test db
npm test
npm run lint
npm run build
```

Do not use the hosted database as the normal development database. Hosted migrations are deployed deliberately after review and merge.

## Commands

```bash
npm run dev
npm run dev:vite
npm run dev:functions
npm run build
npm run preview
npm run test
npm run test:e2e
npm run lint
```

`npm run test:e2e` starts the full local Vite + Netlify Functions environment and runs Chromium against representative rendered journeys.

## Architecture

- React + TypeScript + Vite, React Router for public/app routes
- Lightweight CSS design system
- Typed domain models in `src/types`
- Replaceable audit boundary: `AuditProvider`; there is no local mock provider — local audits run through the same server path as production, with stock Playwright Chromium (see `OTTIMO_LOCAL_AUDIT` above)
- Server-side authenticated tenant repository
- Durable tenant state in Supabase (see below), not Netlify Blobs
- Vitest + Testing Library; Playwright + axe-core

## Project structure

```text
src/
  components/       shared UI + layouts
  data/             deterministic fixtures
  features/         dashboard, websites, audits, recommendations, platform views
  lib/              validation and formatting utilities
  pages/            public website pages
  services/         audit, authentication, persistence and runtime integrations
  styles/           global responsive design system
  types/            domain models
  tests/             unit/component tests
netlify/
  functions/        serverless functions (auth, onboarding, audits, admin)
supabase/
  migrations/       canonical database schema changes
  tests/             pgTAP database contracts
tests/
  e2e/              rendered browser journeys
```

## Demo behaviour

In production no page renders local demo data: the dashboard, websites and audit pages are server-backed, and the seed fallback is gated to e2e/test mode only. The deterministic Wikipedia fixture below is used by the public `/example-audit` sample-audit page and by e2e/test runs, where it is labelled as a fixture.

The snapshot is deliberately conservative: structural observations are retained as evidence, while unavailable browser measurements remain unavailable rather than being invented.

## Wikipedia real-site snapshot

The deterministic fixture lives in `src/data/fixtures/wikipedia.ts`. It records the public Wikipedia portal observed on 20 September 2026.

To refresh it, capture the public portal again, record the new capture date and source observations, update the fixture and update its tests. Do not make CI fetch Wikipedia directly.

## Production persistence

Durable tenant state lives in Supabase, in the `public.tenant_state` table (`supabase/migrations/20261207190000_tenant_state.sql`) — one row per storage key (lifecycle, audits, audit jobs), written by the Netlify functions with the service-role key. Netlify Blobs was removed in PR #330 and is no longer used anywhere in the application.

The relational tables are the source of truth for identity and ownership:

- `workspaces`, `workspace_members` — a user belongs to a workspace through membership; the earliest-created workspace is the tenant a sign-in resolves to
- `websites` — one website belongs to exactly one workspace
- `audits`, `audit_findings`, `optimization_actions`, `reports`
- `account_roles` — `admin` or `client`; see [docs/admin-access.md](docs/admin-access.md)
- `profiles` — application profile per Auth user

`service_role` bypasses row-level security, but PostgreSQL still requires table-level grants: without them every PostgREST call from the functions fails with 42501 "permission denied for table …". The grants live in `supabase/migrations/20261207195000_grant_service_role_data_access.sql` (PR #331). No RLS policy is needed for `service_role`.

Production secrets and storage credentials are managed through the deployment environment and are never committed.

## Authentication boundary

The authenticated application uses a server-side session boundary. The browser never stores session secrets or server credentials.

Production authentication is provider-managed through Supabase Auth:

- `SUPABASE_URL`: server-only Supabase project URL.
- `SUPABASE_PUBLISHABLE_KEY`: server-held publishable Auth key used for Auth API calls.
- `SUPABASE_SECRET_KEY`: server-only privileged key used for workspace/tenant persistence. This must be the **service-role key** — the anon key is rejected by PostgREST, and the service role needs the table grants in `20261207195000_grant_service_role_data_access.sql`.
- `OTTIMO_AUDIT_WORKER_SECRET`: server-only shared secret used to authenticate the internal background audit worker invocation.
- `/.netlify/functions/onboarding-start`: accepts an email and website URL, creates the account/workspace/website and requests a provider-managed passwordless email. Used by `/start`.
- `/.netlify/functions/auth-start`: accepts an email and requests a provider-managed passwordless email. Used by `/signin`.
- `/.netlify/functions/auth-resend`: repeats the provider-managed email request through the same enumeration-resistant boundary.
- `/.netlify/functions/auth-verify?token_hash=...&type=signup|magiclink`: a GET only redirects to `/auth/confirm` without verifying anything; the confirm form POSTs back to `auth-verify`, which verifies the provider token server-side, completes the verified lifecycle, establishes the `ottimo_auth` HttpOnly session cookie and lands on `/app/dashboard`. The token is spent only by that explicit submit, so a link preview, prefetcher or scanner cannot consume it first. The implicit-flow hash callback remains as a fallback for links that still carry `#access_token`.
- `/.netlify/functions/auth-callback`: accepts a provider session from the implicit-flow hash callback (`#access_token=…`) and establishes the `ottimo_auth` HttpOnly session cookie. Fallback only, for links that still carry a URL fragment.
- `/.netlify/functions/auth-session`: verifies the provider session and requires a confirmed email plus an Ottimo workspace.
- `/.netlify/functions/auth-signout`: revokes the provider session and clears the local HttpOnly cookie.
- `/.netlify/functions/contact-message`: accepts the public /contact form (JSON from the React form, url-encoded from the prerendered shell), rate-limits it, and stores the message in `public.contact_messages`. No email is sent; see `supabase/migrations/20261208235000_contact_messages.sql`.
- `/.netlify/functions/audit-start`: requires a verified session and an owned website, then queues a durable audit job. Returns 503 `AUDIT_SERVICE_NOT_CONFIGURED` when the worker secret is not set.
- `/.netlify/functions/audit-status?jobId=...`: returns tenant-scoped queued/running/ready/failed job state.
- `/.netlify/functions/audits-list` and `/.netlify/functions/audit-get?id=...`: expose only released tenant-owned audit data.
- `/.netlify/functions/audit-share-create`: with a verified session, creates a shareable report link for an owned audit (one active link per audit, 30-day expiry) and returns its URL; with `?auditId=...` it returns the current share status for that audit.
- `/.netlify/functions/audit-share-get?token=...`: public, no session — returns only `{ audit, websiteName }` for a valid share token, and the same 404 for unknown, expired and revoked tokens.
- `/.netlify/functions/audit-share-revoke`: with a verified session, revokes the active share link for an owned audit with immediate effect.
- `/.netlify/functions/admin-users`: lists accounts and changes platform roles; admin-only.
- The audit worker runs as a Netlify Background Function; its initial HTTP invocation returns immediately while the crawl can continue within the background execution limit.

The Supabase Confirm signup / Magic Link email template must send its `TokenHash` to the Ottimo verification endpoint (`{{ .SiteURL }}/.netlify/functions/auth-verify?token_hash={{ .TokenHash }}&type=signup` for Confirm signup, `&type=magiclink` for Magic Link) rather than exposing a provider session in a URL fragment. The endpoint redirects to `/auth/confirm`, where the token is only spent when the user submits the sign-in form. Supabase's provider-managed token lifecycle remains authoritative; Ottimo does not create, persist or log verification tokens.

The start/resend boundary intentionally returns an opaque accepted response for provider account-state errors, while Supabase and the server boundary enforce request throttling. No real email delivery or provider credentials are required by the automated tests.

## Performance and accessibility checklist

- Mobile-first responsive layout
- Semantic HTML and landmarks
- Skip link and visible focus states
- Keyboard-friendly controls
- Reduced-motion support
- Minimal third-party dependencies
- Route-based application structure
- No external fonts required
- Stable dimensions and simple CSS visualisations
- Deterministic local data
- Rendered desktop/mobile smoke coverage
- Automated axe-core accessibility checks

## Engineering workflow

GitHub is the single source of truth for Ottimo planning and delivery. See [docs/engineering-workflow.md](docs/engineering-workflow.md) for the branch, issue, PR and quality-gate workflow.

CI runs the Quality Gate on pull requests to `master` (`.github/workflows/quality.yml`): unit tests, the security regression suite, lint, CSS architecture, build, the public performance budget and rendered-page e2e. Pull requests touching `supabase/**` also run the pgTAP database tests (`.github/workflows/database-tests.yml`) against a fresh local Supabase.

## Production security boundary

The deployed browser surface applies baseline security headers through `netlify.toml` (Content-Security-Policy, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, Referrer-Policy, Permissions-Policy). `Strict-Transport-Security` is currently served by Netlify's platform default (`max-age=31536000; includeSubDomains; preload`); the explicit repo-owned header added in PR #360 was reverted by the PR #361 merge and re-applying it is pending (see CHANGELOG).

Session tokens are provider-managed Supabase sessions and are verified server-side. An application-level error boundary contains unexpected render failures without treating them as audit results or modifying persisted evidence.

Deployment is documented in [docs/deployment.md](docs/deployment.md). Database work is documented in [docs/local-supabase-development.md](docs/local-supabase-development.md) and [supabase/README.md](supabase/README.md).
