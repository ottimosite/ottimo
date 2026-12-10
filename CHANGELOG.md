# Changelog

## Unreleased

### Added

- Returning-user sign-in at `/signin` with passwordless magic links (PR #322).
- Token-hash email confirmation: emailed links only redirect to `/auth/confirm`, and the token is spent only when the user submits the sign-in form (PR #326).
- Supabase `public.tenant_state` table for durable tenant state (PR #330).
- Service-role table grants so the Netlify functions can read/write workspace data (PR #331).
- `OTTIMO_AUDIT_WORKER_SECRET` shared secret between `audit-start` and the background audit worker (PR #332).
- Server-backed website management: websites are listed from the SQL `websites` table, add-website writes to the server, and running an audit creates the website record if it is missing (PR #332).
- Idempotent audit start: resubmitting an audit returns the active job instead of queueing a duplicate, and a job that has not progressed for 10 minutes is recovered as failed so a fresh audit can be queued (PR #334).
- Logging through the audit path (`audit-start`, `audit-site-background`, `audit-status`) so a stalled audit is diagnosable from the function logs alone (PR #334).
- Internal src/audit-engine boundary.
- Server-side rendered browser collection with Playwright.
- axe-core accessibility capture.
- Browser timing evidence including TTFB, FCP, LCP, CLS and INP when exposed by the browser.
- structured evidence, checks, measurements, findings and audit errors.
- Netlify server-side audit function and serverless Chromium configuration.
- audit-engine unit coverage and authoring documentation.
- Server-side action updates: action edits in the app now persist through `POST /.netlify/functions/audit-action-update` instead of browser storage (PR #336, M1).
- CLS measured per the web-vitals session-window definition and INP computed from grouped event-timing entries (PR #356, #352).
- INP measured in lab audits by a bounded synthetic interaction pass: after load measurement the worker drives up to 16 safe scripted interactions (5 s budget, never submits a form, never navigates away) and computes INP from the observed event timings, labelled as synthetic lab data, not real-user data (PR #361). A page with no interactable elements still honestly reports INP as not measured. Real-user INP from the CrUX API remains a separate follow-up (M-20).
- Session-expiry handling: when a session expires mid-audit the run page routes to `/signin?expired=1` with a return-to instead of showing an audit failure; the audit keeps running server-side and the run reattaches on return (PR #362, #345, M10).
- Real audit-run progress: the worker writes pages-measured progress into the audit job and the run page shows it via the `audit-status` poll — "N of M pages measured" once discovery has built the page queue, "N pages measured so far" before that. Nothing is estimated or animated (PR #363, #349).
- Running audits are now visible and returnable: the latest queued/running job (and the latest failed job) per website is listed with its state and a link back to the run page, and the audit list no longer goes empty while a job is in flight (PR #369, M9).
- Account management, legal pages and a support contact: change-email, delete-account and data export, Terms and Privacy pages (PR #370, M7, #342).
- Shareable audit reports: a signed, expiring link to a read-only report view — one active link per audit, 30-day expiry, revocable (PR #380, S12, #372).
- Local development from a fresh clone: `npm run setup:local` writes `.env` from the running local Supabase stack, and the local sign-up click-through now completes via a local magic-link template (PR #381).
- Stripe billing with monthly subscriptions: Explore (free, 1 website, 10 audits a month), Improve ($199/month, 1 website) and Partner ($299/month, up to 3 websites), all in US dollars with UK customers paying the GBP equivalent; plan entitlements are enforced server-side in `audit-start` and `websites-add`, with Stripe Checkout, a billing portal, cancellation at period end, and a webhook that sets the workspace plan (PR #388, M5). No Stripe account exists yet, so checkout answers 503 until the keys are set.

### Changed

- Durable tenant state moved from Netlify Blobs to Supabase; Netlify Blobs is no longer used anywhere in the application (PR #330).
- `SUPABASE_SECRET_KEY` must be the service-role key, not the anon key.
- Documentation refresh: README rewritten for the current Netlify + Supabase architecture; stale Blobs, demo-only and implicit-flow references corrected (PR #333).
- Live audit UI no longer fetches target websites from the React client.
- Audit requests are routed through the server-side audit engine.
- Dashboard, websites and audit pages are server-backed: the local demo/Wikipedia data no longer renders as the user's own in production, and the seed fallback is gated to e2e/test mode only (PR #336, M1). The public `/example-audit` page still uses the labelled Wikipedia fixture.
- The unauthenticated `collect-page` fetch proxy and its client discovery services were deleted (PR #337, M2).
- Partial audits are now honest and retryable: the collector checks page liveness after the settle window, the engine retries retryable page failures up to 3 attempts within a 240 s run budget, failures are mapped to plain language at render time, and the report shows a "Based on 5 of 10 pages"-style caveat with a "Retry the audit" action (PR #338, M4).
- Audit subresources are now validated against the same SSRF rules as navigation documents: every routed request is checked and aborted on failure, so a page cannot smuggle a request to a private/reserved target through a script, image or fetch (PR #355, M3, #339). WebSocket handshakes are not covered by `page.route` and remain a known gap.
- Verification now requires proof: a finding that merely disappears no longer verifies an action unless every affected page was measured in the re-audit; otherwise the action is `inconclusive` ("not detected in this audit"), and no-`issueId` actions match by fingerprint, never by action id (PR #358, #353).
- The session loading gate has a 10 s timeout with Try again / Sign in, an escape link on the loading screen, and a cached session (metadata only, never a token) that renders the shell immediately while the session verifies in the background; only a confirmed 401 gates it (PR #359, #343, M8).
- Dead `auth-login` redirect endpoint deleted; `OTTIMO_AUTH_LOGIN_URL` is not set in Netlify and is now unreferenced anywhere (PR #357, #347, M12).
- Audit-engine visibility decided and recorded in ADR-002: the engine stays in the public repo for now and is extracted to a private repo only when a trigger is met (first paying agency pilot, or proprietary engine bits) (PR #354).
- The dead "Open the working audit" call-to-action was removed from the public site (PR #364, M11).
- The 10-page crawl cap is now recorded in the saved report (`truncated` flag) (PR #367, #365).
- The react-router 7.18.7 bump and the repo-owned `Strict-Transport-Security` header reverted by PR #361 were re-applied (PR #368, S17+S18).
- Audit failures at load now show plain-language errors instead of raw engine messages (PR #374).
- INP is now measured on link-only pages, and event entries are read through a PerformanceObserver instead of `getEntriesByType` (PR #375).
- Dead code removed: 59 files changed, 47 deleted, +37/−3,849 (PR #376, S3, #350).
- Personal email addresses removed from the public repo and site; a contact form takes their place (PR #377).
- The `contact_messages` migration is idempotent, so the Supabase deploy check no longer fails on merges (PR #379).
- ADRs added for Supabase as platform, Netlify hosting, the Playwright/Chromium audit worker and email (PR #373, #154).
- Docs catch-up: ROADMAP, CHANGELOG, architecture, README and environment variables brought up to date with what has shipped (PR #366, S1); local audit-path wording corrected in the README and ADR-005 (PR #382).
- The public `/example-audit` sample-audit page and the deterministic Wikipedia fixture behind it were removed, including the seed fallback that served the fixture in e2e/test mode; an empty workspace is now empty in every mode, the `/case-studies` redirect was removed with it, and tests that need a website or an audit save their own data.

### Fixed

- Audit worker runs on the Netlify free plan's 1024 MB default: `netlify.toml` sets only `timeout = 300` for `audit-site-background` — there is no memory setting, because configuring function memory needs a Pro plan. The worker was instead made lighter (`--disable-dev-shm-usage`, graphics off, server concurrency 2→1) so Chromium no longer crashes with `ERR_INSUFFICIENT_RESOURCES` (PR #334). An earlier draft set `memory = 2048` and failed the deploy; that setting was removed, not applied.
- Session revalidation no longer unmounts the workspace every 60 seconds: the background refresh no longer flips the loading flag, so the "Checking your session…" screen appears only on first load, and a failed background refresh keeps the current session (PR #334).
- Audit run page no longer cancels its own status poll: the categories filter was rebuilt on every render, changing the effect dependency and cancelling the run as soon as the status update re-rendered, leaving the page on "Queued" forever with no polling and no error. The run page now also surfaces a stalled job after 10 minutes instead of polling forever (PR #334).
- Storage-key validation rejected the two-segment `audit-jobs/latest/<websiteId>` key, so the new idempotency lookup threw `INVALID_STORAGE_KEY` before any audit could be queued; the key pattern now allows `audit-jobs/(latest/<id>|<id>)` (PR #335).
- The load-phase evaluate callback is self-contained (readVitalEntries scope) (PR #371).
- The `SlidingWindowRateLimiter` and `rateLimitKey` exports removed by the S3 dead-code pass were restored, fixing the contact function (PR #378).

### Known issues

- PR #361 (INP synthetic pass, merged 2026-12-08) reverted PR #360 in full, but PR #368 re-applied the revert on 2026-12-08: `react-router-dom` is back at `^7.18.7` and the repo-owned `Strict-Transport-Security` header is in `netlify.toml` and served live. The DoS and prototype-pollution advisories (fixed in react-router ≥7.18.5) are therefore closed. Issue #351 stays open because its third advisory, the XSS issue GHSA-mjj8-rxh9-q8f5, is fixed only in react-router 8.4.0 — a major-version upgrade that is still to be decided.
