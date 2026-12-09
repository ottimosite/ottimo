# ADR-005: Playwright/Chromium audit worker — server-side browser audits

- Status: Accepted
- Date: 2026-12-08
- Related: #154, #334, #339, #352, #361, #371
- Scope: how audits are executed — the background worker, the Chromium launch, the engine's limits and its SSRF posture

## Context

An Ottimo audit is a real browser visiting a real website. The audit engine (`src/audit-engine/`) drives Chromium with Playwright: it discovers pages (sitemap, then same-origin links), loads each page, collects performance entries, resource timings, axe-core accessibility results and page intelligence, then scores, prioritises and verifies. There is no screenshot-or-fetch substitute that would produce the same evidence.

How it runs:

- The worker is the Netlify background function `audit-site-background` (`netlify/functions/audit-site-background.mts`). `audit-start` queues the job and invokes it with a shared secret (`OTTIMO_AUDIT_WORKER_SECRET`, compared in constant time; a mismatch returns 404, a missing configuration returns 503). The browser follows the status flow instead of waiting for Chromium in one synchronous request.
- Chromium is `@sparticuz/chromium` (`^149.0.0`) driven by `playwright` (`^1.55.0`), both in `dependencies` and listed as `external_node_modules` in `netlify.toml`. Locally the same engine runs with stock Playwright Chromium instead of the `@sparticuz/chromium` build — that is the only thing the local-dev path changes. The background worker still runs: `audit-start` always invokes `audit-site-background`, inside the local Functions server (`netlify functions:serve`). The launch switch is `NETLIFY_DEV` or `OTTIMO_LOCAL_AUDIT=true` (`src/services/site-audit-runner.ts`); `scripts/dev-local.mjs` sets `OTTIMO_LOCAL_AUDIT=true` on the Vite child (which never runs audits) and `NETLIFY_DEV=true` on the Functions child, so `NETLIFY_DEV` is the switch that takes effect in the process that runs audits.
- The launch is low-memory by design (`src/services/site-audit-runner.ts`): graphics off, `--disable-dev-shm-usage` (Lambda/Netlify give Chromium only a tiny `/dev/shm`; shared memory goes to `/tmp` instead), `--disable-gpu`, `--mute-audio`, `--disable-background-networking`.
- Concurrency is 1 (`SERVER_AUDIT_CONCURRENCY = 1`): the collector launches a fresh browser per page, so concurrency 2 meant two full Chromiums alive at once inside 1024 MB.
- Limits (`src/services/audit-safety.ts`, `src/audit-engine/site.ts`): 10 pages by default (clamped to at most 25), 500 resources, 5 MB HTML, 5 redirects, 10 s per-page timeout (at most 15 s), a 240 s run budget (`PAGE_RETRY_BUDGET_MS`) inside the worker's 300 s function timeout. A crawl that finds more pages than the cap records `truncated: true`, and the saved report says how many pages were measured out of how many were discovered.
- INP is measured with a bounded synthetic interaction pass after load measurement (PR #361): up to 16 safe interactions in a 5 s budget, never submitting a form or navigating away, labelled in the report as scripted lab data — not real-user data.

## Decision

Audits run in a server-side Chromium launched by the background worker, one browser at a time, inside the Netlify free plan's 1024 MB (ADR-004). The engine's own code, not the platform, enforces the safety limits.

The SSRF posture is part of this decision, not an afterthought. Every URL the worker fetches is validated (`src/audit-engine/security.ts`): HTTP(S) only, standard ports only, no credentials in the URL, blocked hostnames (`localhost`, `.local`, `.internal` and a blocklist), and a DNS lookup that rejects private or reserved IPv4 and IPv6 addresses. Navigation documents were validated first; PR #355 (M3) extended the same check to every routed subresource (scripts, images, XHR/fetch), aborted with `route.abort()` on failure, so an audited page cannot make the worker fetch an internal URL such as the cloud metadata endpoint. An aborted request surfaces as a uniform request-failed entry with no status, timing or body, so the report carries no reachability signal for the blocked target.

## Alternatives considered

### A. Client-side audits (run Chromium in the visitor's browser)

Rejected. It would expose the engine to the audited site's own scripts, make results depend on the visitor's machine, and leak the audit's network behaviour to the visitor. Server-side execution keeps measurement consistent and the target's responses inside the worker.

### B. A hosted audit API (PageSpeed Insights, a third-party crawler)

Rejected for the core measurement. The engine is the product's technology (ADR-002): its scoring, prioritisation and verification logic are what the verification service sells. A third-party API would also hand the audit's request pattern and the customer's URLs to another vendor, and could not produce the verification loop (re-audit, diff, proof) Ottimo sells.

### C. A dedicated always-on browser service

Not chosen. A standing browser fleet would cost money before there is revenue, and would need its own SSRF boundary anyway. The background function launches Chromium on demand and pays nothing at idle.

## Failure behaviour

- **Chromium runs out of memory:** the classic symptom is `page.goto ERR_INSUFFICIENT_RESOURCES` or a dead browser mid-run (the retest of 2026-12-07 hit exactly this). The engine retries retryable page failures up to 3 attempts and otherwise records a partial audit with a plain-language banner and a "Based on N of M pages" caveat — never a silent pass.
- **A page kills the browser:** the load-phase entries already captured stand as the fallback; the audit completes with what was measured.
- **SSRF attempt:** the request is refused before it is made (navigation) or aborted (subresource). The audit continues with the remaining pages; the blocked target leaves no timing or body in the report.
- **DNS-rebinding (TOCTOU):** the initial navigation is validated once; a hostname that resolves differently afterwards is not re-checked. Unchanged and recorded as a known gap, not fixed by this decision.
- **WebSocket handshakes are not covered:** `page.route` does not route `ws:` connections, so a WebSocket handshake to an internal host is not validated. Out of scope for the M3 fix; a possible follow-up, not a covered case.
- **Worker timeout:** the 240 s run budget sits inside the 300 s function timeout; a run that exceeds it is killed by the platform and the job is left failed/retryable.
- **Broken engine code ships:** a bug in the collector fails every live audit until fixed — PR #371 fixed a `ReferenceError` in the load-phase evaluate that did exactly that. The regression test for it executes the evaluate callbacks in a real browser page, because the fake-page unit tests cannot catch serialisation failures.

## Consequences

### Positive

- Measurement is real browser evidence: timings, resources, accessibility and interaction data from an actual page load, not a fetch-and-guess.
- The SSRF boundary is enforced by the engine itself, on every request type, so adding a new audit capability cannot silently open a fetch oracle.
- The worker fits the free plan, so audits cost nothing at idle and the product can be proven before any infrastructure spend.

### Costs / trade-offs

- Chromium is the heaviest dependency in the product: every worker change has to be checked against the 1024 MB ceiling, and a Chromium or Playwright upgrade can change memory behaviour without warning.
- Audits are slow by nature (tens of seconds for a multi-page run) and asynchronous by design; the product cannot offer an instant synchronous audit.
- The engine's correctness is the product's correctness: a collector bug fails live audits outright, and only a live audit or a real-browser test catches it.

## References

- `src/services/site-audit-runner.ts`
- `src/audit-engine/security.ts`
- `src/audit-engine/site.ts`
- `netlify/functions/audit-site-background.mts`
- `docs/audit-engine.md`
- ADR-002 (audit engine visibility)
- ADR-004 (Netlify hosting)
- Issue #154: missing ADRs (this record is one of the ADRs it tracks)
