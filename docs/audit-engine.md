# Ottimo audit engine

The audit engine is an internal bounded module. Ottimo remains a monolithic product and deployment, while collection and analysis stay isolated from UI, persistence and presentation code.

## Engine owns

- target validation and SSRF safeguards
- rendered Chromium collection
- network and browser timing evidence
- axe-core accessibility capture
- performance, accessibility, SEO and technical rules
- evidence, checks, measurements and findings
- structured audit failures

## Product owns

- authentication, projects and persistence
- audit history and prioritisation
- business interpretation and reports
- future AI features

React code must not import Playwright, Node DNS APIs or collectors. Server-side code invokes the engine and translates its AuditReport into Ottimo's domain model.

## Active live audit scope

The live engine currently accepts four categories: performance, accessibility, SEO and technical quality. Usability/experience and AI readiness remain part of the product direction, but the live audit engine does not collect those categories yet. Do not present them as measured in an individual live audit or convert their absence into a score.

The audit category contract is shared by the onboarding controls and server-side job normalisation. Requests with no supported category selection default to the four active categories.

## Runtime boundary

Audit execution is asynchronous and tenant-authenticated:

1. The React application posts a website ID and optional category selection to `/.netlify/functions/audit-start`.
2. `audit-start` verifies the Supabase session, resolves the tenant, checks website ownership and persists a queued job through the Netlify Blobs storage adapter.
3. It invokes `/.netlify/functions/audit-site-background` with the job identity and the server-side `OTTIMO_AUDIT_WORKER_SECRET`. The background worker checks that secret, reloads the tenant-scoped job and website, and updates job and account lifecycle state.
4. The worker calls `runSiteAudit` with a maximum of 10 pages, stores the resulting report and marks the job ready. Retryable failures are retained as job state.
5. Authenticated status and report routes expose only records belonging to the requesting tenant. `audit-status` reads job state; `audits-list` and `audit-get` serve history and report detail.

The start request returns HTTP 202 with a job ID; the browser follows the status flow instead of waiting for Chromium to finish in one synchronous request. The worker secret and Supabase service-role key remain server-side.

## Measurement policy

Unknown measurements remain unavailable. The engine does not manufacture Core Web Vitals, scores or performance values from HTML size or other proxies. Findings distinguish direct evidence, inference and unavailable evidence.

Automated accessibility findings are observations, not proof of full WCAG conformance. Search and technical signals are not rankings, organic traffic or conversion outcomes. AI readiness signals, when introduced, must not imply guaranteed visibility in AI systems.

## Security

User-controlled targets are validated before navigation. Credentials, non-HTTP(S) protocols, non-standard ports and DNS results in private/reserved ranges are rejected. Navigation requests are revalidated during browser redirects. Production infrastructure should additionally enforce network egress policy and rate limits because application-level DNS validation cannot by itself eliminate every DNS-rebinding scenario.

## Growth path

The module can later be extracted into `@ottimo/audit-engine` without changing the product-facing contract if independent deployment becomes useful.
