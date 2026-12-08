# ADR-004: Netlify hosting — free/dev plan, Functions, deploy previews

- Status: Accepted
- Date: 2026-12-08
- Related: #154, #334
- Scope: hosting, serverless functions, deploy previews, and the free-plan limits that constrain the audit worker

## Context

Ottimo is a React 19 + TypeScript + Vite SPA deployed on Netlify as site `ottimo-site` (`https://ottimo-site.netlify.app`). The live site is the Netlify deployment; `https://ottimo.site` does not resolve and is not attached to Netlify.

The hosting surface, as configured in `netlify.toml` and `docs/deployment.md`:

- Build `npm run build`, publish `dist`, Node 24.
- Serverless functions in `netlify/functions`, esbuild bundler, with `playwright` and `@sparticuz/chromium` as external node modules.
- The audit worker is the background function `audit-site-background` (see ADR-005).
- The SPA fallback is deliberately scoped: `/app/*` plus named routes (`/start`, `/signin`, `/auth/error`, `/auth/confirm`) rewrite to `/index.html`; public pages are prerendered to real HTML so they are directly crawlable.
- Security headers are explicit in `netlify.toml`, including `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`, which matches the header Netlify already serves by default — kept explicit so the repo owns the posture instead of relying on a platform default.
- Production deploys are created from `master`. Every pull request gets a Netlify Deploy Preview, and the preview is part of the merge gate (all checks green, including the preview).
- The four server variables (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `OTTIMO_AUDIT_WORKER_SECRET`) are set in Netlify in all three contexts — Production, Deploy Previews, Branch deploys. Changing one requires a redeploy. Values live only in Netlify, never in the repo (`.env.example` holds names only).

## Decision

Stay on the Netlify free/dev plan (`nf_team_dev`) and make the product fit inside it, rather than upgrading to Pro.

The plan's binding limit is function memory: the default is 1024 MB, and configuring more needs a Pro plan or higher with credit-based pricing. This was discovered the hard way on 2026-12-07: `netlify.toml` set `memory = 2048` on the audit worker and the deploy failed with "Configuring function memory requires a Pro plan or higher with credit-based pricing" and "The following serverless functions failed to deploy: audit-site-background". Adrian decided the same evening to stay on the free plan and lighten the worker instead of upgrading. `netlify.toml` now sets only `timeout = 300` on `audit-site-background` and carries a comment recording why no memory value may be set there. The worker was made light enough for 1024 MB instead (ADR-005).

## Alternatives considered

### A. Upgrade to Netlify Pro for configurable function memory

Rejected by Adrian on 2026-12-07. The product has no revenue yet, and the worker fits in 1024 MB once Chromium is launched with low-memory flags and one browser at a time. Revisit if a measured audit workload no longer fits, or when there is revenue to pay for it — not before.

### B. Move hosting off Netlify (e.g. a VPS or another serverless platform)

Not chosen. Netlify is doing three jobs at once — static hosting with deploy previews, the Functions runtime the whole backend is written against, and the deployment pipeline. Moving would mean rewriting the backend boundary and losing deploy previews, for a problem (memory) that was solved by lightening the worker.

### C. Split the worker onto a separate compute service

Not chosen. It would add a second deployment, a second secret flow, and a network boundary between `audit-start` and the worker, to solve a limit the worker already fits inside.

## Failure behaviour

- **Memory exhaustion:** Chromium under 1024 MB fails with `page.goto ERR_INSUFFICIENT_RESOURCES` or a dead browser mid-run. The audit engine retries retryable page failures (up to 3 attempts, 240 s run budget) and otherwise records a partial audit with a plain-language banner — it does not hang or report a false pass.
- **Function timeout:** `timeout = 300` is the hard ceiling for a run; the engine's 240 s budget sits inside it. A run that exceeds it is killed by the platform, and the job is left failed/retryable rather than half-reported.
- **Misconfigured memory:** any `memory` value in `netlify.toml` fails the whole deploy, not just the worker. The comment in `netlify.toml` exists so nobody re-adds it.
- **Missing environment variable:** the functions fail closed — `audit-start` returns 503 `AUDIT_SERVICE_NOT_CONFIGURED` without the worker secret, and the worker returns 503 without the Supabase variables. A changed variable needs a redeploy to take effect.
- **Platform outage:** the site and the functions go down together; there is no standby host. The public pages are static files on Netlify's CDN, so a Functions outage alone does not take the public site down.

## Consequences

### Positive

- Zero hosting cost while the product is unproven; deploy previews give every PR a live check for free.
- One deployment model for the whole product: static site, functions and previews from a single repository and a single `netlify.toml`.
- The memory constraint forced a lighter worker, which also made audits faster and more predictable.

### Costs / trade-offs

- The 1024 MB ceiling is a permanent design constraint until a paid plan is justified: every worker change has to be checked against it, and there is no headroom to buy with configuration.
- Netlify is a second platform dependency alongside Supabase; a Netlify outage or pricing change hits hosting, functions and previews at once.
- Background functions cap at 300 s on this plan (the platform allows up to 900 s for background functions, but the configured timeout is 300 s); a longer audit cannot be bought with a setting change alone.

## References

- `netlify.toml`
- `docs/deployment.md`
- ADR-005 (Playwright/Chromium audit worker)
- Issue #154: missing ADRs (this record is one of the ADRs it tracks)
