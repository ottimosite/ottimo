# Ottimo MVP Architecture

## Product boundary

Ottimo is an audit and improvement platform. The audit is the product core; the public marketing site supports discovery but must not become the main engineering focus.

The primary journey is:

URL submission → website discovery → audit → evidence → prioritised findings → improvement plan.

## Architectural principles

1. Audit evidence must be separated from presentation.
2. The audit boundary must stay replaceable (`AuditProvider`), but there is one live path today: the server-side Chromium engine behind the Netlify functions. There is no local mock or deterministic provider; local audits run through the same server path as production, with stock Playwright Chromium.
3. Never manufacture measured performance data. Unknown metrics remain unknown.
4. Findings contain evidence, impact, remediation and scope.
5. Site-level and page-level findings are distinct.
6. Automated UX assessment is presented as observable signals, not a claim of complete human UX evaluation.
7. AI interprets trusted audit evidence; it does not invent findings.
8. The UI must remain usable when an audit is partial, failed or still running.

## Target pipeline

Audit request → validation → discovery → page inventory → collection → analysis → finding generation → prioritisation → persisted audit result → results UI.

## Current implementation boundary

The app provides React 19 + TypeScript + Vite, React Router, typed domain models, an `AuditProvider` abstraction, and an audit results UI. Authentication and durable tenant state are Supabase-backed (Supabase Auth plus the `public.tenant_state` table and the relational workspace and website tables; audit reports themselves live in `tenant_state`, not in a relational audits table — see the README's Database section), and live audits run through the server-side Chromium engine behind the Netlify functions. The dashboard, websites and audit pages are server-backed: there is no demo data, no sample audit, no fixture and no seed fallback — every report shown is a real audit, and an empty workspace is empty. The public `/example-audit` page and the deterministic Wikipedia fixture behind it were removed in PR #427.

## Provider boundary

The audit service should remain behind a small provider contract. Crawling and rendered performance measurement belong behind server-side services, in production and in local development alike: local audits run through the same functions and engine as production, with stock Playwright Chromium instead of the hosted Chromium build. That sameness is deliberate — a local result should mean the same thing as a production result, apart from the hosted memory ceiling.

No UI component should directly own crawling, parsing or scoring logic.

## Audit lifecycle

The durable account/audit lifecycle is a small state machine (`src/services/account-lifecycle.ts`, states in `src/services/persistence.ts:21`):

`audit_queued → audit_running → audit_ready`, with `audit_failed_retryable` as the retryable failure state.

Transitions: `queue_audit` (from `none` or `audit_ready`), `start_audit` (`audit_queued → audit_running`), `complete_audit` (`audit_running → audit_ready`), `fail_audit_retryable` (`audit_queued`/`audit_running → audit_failed_retryable`), `retry_audit` (`audit_failed_retryable → audit_queued`).

A completed audit may still be partial. Partial coverage must be explicit in result metadata: the report says how many of the discovered pages were measured, and failed pages are mapped to plain language. Audit attempts count against the monthly cap — including failed and partial runs, and including a retry started as a new audit. Attempt metering is deliberate: it is what stops repeated heavy or failing audits from being free to run and expensive to serve. Do not 'fix' the metering to match any older wording that says a retry is free; that wording was wrong.

The audit job itself (queued/running/ready/failed) is a separate concern from this lifecycle state, with two stale thresholds in `src/services/audit-jobs.ts`: starting a new audit recovers a job with no progress for 10 minutes so it cannot block the user, and a run with no progress for over an hour resolves to a terminal failed state when it is next read. The README's over-an-hour wording is the read-path threshold; the 10-minute bound applies only at audit-start.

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

There are no saved demo fixtures and no illustrative scores anywhere in the product: every score shown comes from a real audit, or is shown as unavailable.

### Next step

Discovery is already a bounded multi-page page inventory (10-page cap in the worker). The next audit-engine stages are live measurement for the remaining category (usability) and real-user field data (CrUX) to complement the lab figures — both only when their evidence contracts are ready. The evidence model remains provider-agnostic so accessibility, SEO, technical, usability and rendered-performance engines can contribute independently.