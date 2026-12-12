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

The live engine currently accepts five categories: performance, accessibility, SEO, AI readiness and technical quality. Usability/experience remains part of the product direction, but the live audit engine does not collect that category yet. Do not present it as measured in an individual live audit or convert its absence into a score.

The audit category contract is shared by the onboarding controls and server-side job normalisation. Requests with no supported category selection default to the five active categories.

## Runtime boundary

Audit execution is asynchronous and tenant-authenticated:

1. The React application posts a website ID and optional category selection to `/.netlify/functions/audit-start`.
2. `audit-start` verifies the Supabase session, resolves the tenant, checks website ownership and persists a queued job through the Supabase tenant-state table.
3. It invokes `/.netlify/functions/audit-site-background` with the job identity and the server-side `OTTIMO_AUDIT_WORKER_SECRET`. The background worker checks that secret, reloads the tenant-scoped job and website, and updates job and account lifecycle state.
4. The worker calls `runSiteAudit` with a maximum of 10 pages, stores the resulting report and marks the job ready. Retryable failures are retained as job state.
5. Authenticated status and report routes expose only records belonging to the requesting tenant. `audit-status` reads job state; `audits-list` and `audit-get` serve history and report detail.

The start request returns HTTP 202 with a job ID; the browser follows the status flow instead of waiting for Chromium to finish in one synchronous request. The worker secret and Supabase service-role key remain server-side.

## Measurement policy

Unknown measurements remain unavailable. The engine does not manufacture Core Web Vitals, scores or performance values from HTML size or other proxies. Findings distinguish direct evidence, inference and unavailable evidence.

CLS is computed per the web-vitals session-window definition from the raw `layout-shift` entries, over the full page lifetime. INP is computed from grouped `event` timing entries: in a lab audit the worker runs a bounded synthetic interaction pass after load measurement (up to 16 safe scripted interactions in a 5 s budget — clicks and typed input, never a form submit, never a navigation away) and measures INP from the observed event timings. The resulting INP is labelled synthetic lab data everywhere it is shown, not real-user data; with fewer than 50 interactions the p98 estimate is the longest interaction observed. A page with no interactable elements still reports INP as not measured. Real-user field data is the complement, not a replacement: it should come from the CrUX API (M-20), which needs a Google Cloud API key and a server-side lookup and is a separate item.

Verification requires proof: a finding that merely disappears does not verify an action unless every affected page was measured in the re-audit; otherwise the action is `inconclusive` ("not detected in this audit"). Actions are matched to findings by fingerprint, never by action id.

Automated accessibility findings are observations, not proof of full WCAG conformance. Search and technical signals are not rankings, organic traffic or conversion outcomes. AI readiness signals must not imply guaranteed visibility in AI systems.

## Security

User-controlled targets are validated before navigation. Credentials, non-HTTP(S) protocols, non-standard ports and DNS results in private/reserved ranges are rejected. Navigation requests are revalidated during browser redirects. Every routed subresource request (scripts, images, XHR/fetch) is validated against the same SSRF rules and aborted on failure, so an audited page cannot smuggle a request to a private/reserved target through a subresource (PR #355, M3). WebSocket handshakes are validated separately via `page.routeWebSocket` against the same SSRF guard as HTTP subresources (ws(s) targets are mapped to http(s) for validation); blocked handshakes and post-connect socket errors are recorded as failed resources so they surface in findings (PR #407). Production infrastructure should additionally enforce network egress policy and rate limits because application-level DNS validation cannot by itself eliminate every DNS-rebinding scenario.

## Growth path

The module boundary is kept clean so the engine could later be packaged as `@ottimo/audit-engine` without changing the product-facing contract, if independent deployment becomes useful. Visibility is decided in `docs/adr-002-audit-engine-visibility.md`, on open-core terms: the engine always has an open-sourced version in this repository, and a closed version may coexist alongside it for proprietary features when a trigger is met (first paying agency pilot, or new proprietary capability). The open engine is not extracted away or closed.
