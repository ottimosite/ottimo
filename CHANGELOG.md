# Changelog

## Unreleased

### Added

- Returning-user sign-in at `/signin` with passwordless magic links (PR #322).
- Token-hash email confirmation: emailed links only redirect to `/auth/confirm`, and the token is spent only when the user submits the sign-in form (PR #326).
- Supabase `public.tenant_state` table for durable tenant state (PR #330).
- Service-role table grants so the Netlify functions can read/write workspace data (PR #331).
- `OTTIMO_AUDIT_WORKER_SECRET` shared secret between `audit-start` and the background audit worker.
- Server-backed website management: websites are listed from the SQL `websites` table, add-website writes to the server, and running an audit creates the website record if it is missing (in flight at the time of this changelog entry — see the docs-refresh PR description).
- Idempotent audit start: resubmitting an audit returns the active job instead of queueing a duplicate, and a job that has not progressed for 10 minutes is recovered as failed so a fresh audit can be queued.
- Logging through the audit path (`audit-start`, `audit-site-background`, `audit-status`) so a stalled audit is diagnosable from the function logs alone.
- Internal src/audit-engine boundary.
- Server-side rendered browser collection with Playwright.
- axe-core accessibility capture.
- browser timing evidence including TTFB, FCP, LCP, CLS and INP when exposed by the browser.
- structured evidence, checks, measurements, findings and audit errors.
- Netlify server-side audit function and serverless Chromium configuration.
- audit-engine unit coverage and authoring documentation.

### Changed

- Durable tenant state moved from Netlify Blobs to Supabase; Netlify Blobs is no longer used anywhere in the application (PR #330).
- `SUPABASE_SECRET_KEY` must be the service-role key, not the anon key.
- Documentation refresh: README rewritten for the current Netlify + Supabase architecture; stale Blobs, demo-only and implicit-flow references corrected.
- Live audit UI no longer fetches target websites from the React client.
- Audit requests are routed through the server-side audit engine.

### Fixed

- Audit worker memory/timeout config now applies to `audit-site-background`: it was attached to `[functions."audit-site"]`, a function that does not exist, so the worker ran on the 1024 MB default and Chromium crashed with `ERR_INSUFFICIENT_RESOURCES`.
- Session revalidation no longer unmounts the workspace every 60 seconds: the background refresh no longer flips the loading flag, so the "Checking your session…" screen appears only on first load, and a failed background refresh keeps the current session.
- Audit run page no longer cancels its own status poll: the categories filter was rebuilt on every render, changing the effect dependency and cancelling the run as soon as the status update re-rendered, leaving the page on "Queued" forever with no polling and no error. The run page now also surfaces a stalled job after 10 minutes instead of polling forever.
