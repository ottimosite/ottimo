# Ottimo MVP Architecture

## Product boundary

Ottimo is an audit and improvement platform. The audit is the product core; the public marketing site supports discovery but must not become the main engineering focus.

The primary journey is:

URL submission → website discovery → audit → evidence → prioritised findings → improvement plan.

## Architectural principles

1. Audit evidence must be separated from presentation.
2. Providers must be replaceable: browser/local providers today, server-side crawler and rendered-browser providers later.
3. Never manufacture measured performance data. Unknown metrics remain unknown.
4. Findings contain evidence, impact, remediation and scope.
5. Site-level and page-level findings are distinct.
6. Automated UX assessment is presented as observable signals, not a claim of complete human UX evaluation.
7. AI interprets trusted audit evidence; it does not invent findings.
8. The UI must remain usable when an audit is partial, failed or still running.

## Target pipeline

Audit request → validation → discovery → page inventory → collection → analysis → finding generation → prioritisation → persisted audit result → results UI.

## Current implementation boundary

The app provides React 19 + TypeScript + Vite, React Router, typed domain models, an AuditProvider abstraction, a deterministic local provider, and an audit results UI. Authentication and durable tenant state are Supabase-backed (Supabase Auth plus the `public.tenant_state` table and the relational workspace/website/audit tables), and live audits run through the server-side Chromium engine behind the Netlify functions. The dashboard, websites and audit pages are server-backed (since PR #336, M1): no page renders local demo data in production, and the seed fallback is gated to e2e/test mode only. The public `/example-audit` page still uses the labelled Wikipedia fixture.

The next stages replace the remaining local/demo surface incrementally rather than discarding the working product shell.

## Provider boundary

The audit service should remain behind a small provider contract. Browser execution is useful for development and constrained environments, but production crawling and rendered performance measurement belong behind server-side services.

No UI component should directly own crawling, parsing or scoring logic.

## Audit lifecycle

The durable account/audit lifecycle is a small state machine (`src/services/account-lifecycle.ts`, states in `src/services/persistence.ts:21`):

`audit_queued → audit_running → audit_ready`, with `audit_failed_retryable` as the retryable failure state.

Transitions: `queue_audit` (from `none` or `audit_ready`), `start_audit` (`audit_queued → audit_running`), `complete_audit` (`audit_running → audit_ready`), `fail_audit_retryable` (`audit_queued`/`audit_running → audit_failed_retryable`), `retry_audit` (`audit_failed_retryable → audit_queued`).

A completed audit may still be partial. Partial coverage must be explicit in result metadata: the report says how many of the discovered pages were measured, failed pages are mapped to plain language, and a retry does not count as a second audit against any future quota.

The audit job itself (queued/running/ready/failed, with a 10-minute stale-job recovery) is a separate concern from this lifecycle state; see `src/services/audit-jobs.ts`.

## Evidence model

Every finding should be traceable to evidence:

- URL/page
- check identifier
- observed value
- expected condition
- source
- audit run
- optional selector/resource reference

This is the foundation for trustworthy recommendations and future AI interpretation.

## Audit evidence model

The audit pipeline is now being separated from its presentation model.

An `AuditRun` represents the lifecycle of one requested analysis and contains:

- discovery context
- page inventory
- evidence records
- check results
- findings
- measurements
- explicit terminal/error state

Evidence records identify the audit run, optional page, check, observation time and source. Each observation is explicitly classified as `measured`, `inferred`, or `unavailable`.

A finding references its evidence rather than embedding an unexplained score. Findings carry impact, recommendation, remediation, scope, affected pages, confidence and measurement status.

### Current orchestration boundary

The orchestration layer follows:

`request → provider → evidence → checks → findings → measurements → result`

Provider failures produce a failed `AuditRun` with an explicit error; they do not manufacture a successful result.

### Scoring rule

Overall and category scores come from rendered measurement by the server-side Chromium engine (see `docs/audit-engine.md`): browser timings and resource evidence for performance, axe-core plus language/alt checks for accessibility, technical SEO signals for search, main-document/resource HTTP behaviour for technical quality, and structured-data/llms.txt/robots.txt signals for AI readiness. Unsupported live scores are represented as unavailable, never invented. CLS is computed per the web-vitals session-window definition; INP is measured in lab audits by the bounded synthetic interaction pass and labelled as synthetic lab data, not real-user data. Usability has no live collector yet and is not scored.

Saved demo fixtures may still contain illustrative scores, but those are fixture data and must not be presented as measured live results.

### Next step

Discovery is already a bounded multi-page page inventory (10-page cap in the worker). The next audit-engine stages are live measurement for the remaining category (usability) and real-user field data (CrUX) to complement the lab figures — both only when their evidence contracts are ready. The evidence model remains provider-agnostic so accessibility, SEO, technical, usability and rendered-performance engines can contribute independently.