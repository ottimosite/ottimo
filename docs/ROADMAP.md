# Ottimo Product & Development Roadmap

> **Status:** Living roadmap  
> **Planning issue:** #146  
> **Last updated:** 2026-12-09

## 1. North-star outcome

Ottimo should make website optimisation understandable and actionable.

The public experience must **educate, inform and convince through clarity and evidence** rather than hype. A prospective customer should quickly understand what Ottimo is, which parts of a website it examines, why those areas matter, what evidence it can observe, what findings mean, what should be fixed first, and how improvements can be verified.

The product journey should become:

**interest → account → email confirmation → audit → understanding → action → verification → repeat**

Payment comes later. The first objective is proving that the core product delivers trustworthy, understandable value.

## 2. Product principles

### Evidence before certainty
Ottimo must distinguish:
- **Measured** — directly observed or calculated from available evidence.
- **Inferred** — derived from evidence and explicitly presented as inference.
- **Unavailable** — evidence could not be obtained.

Never manufacture scores, measurements, rankings, traffic, user behaviour or certainty the audit cannot support.

### Explain before recommending
Important findings should explain:
1. What was observed?
2. Why does it matter?
3. Who/what may be affected?
4. What should be investigated or changed?
5. How confident is the finding?
6. How can the change be verified?

### Easy to digest, thorough underneath
The audit should provide a clear executive summary, prioritised issues, plain-language explanations, evidence/confidence, progressive technical detail, affected scope, recommended actions and verification status.

### Accessibility, performance, SEO and security are product requirements
Ottimo must demonstrate the standards it sells: semantic accessible UX, keyboard/screen-reader support, responsive behaviour, efficient JavaScript/assets/network use, deliberate SEO structure, secure authentication/tenant boundaries and safe handling of user data.

### Trust over hype
Marketing claims must be supportable. Product evidence must identify whether it is measured, inferred or unavailable.

### Progressive complexity
A first-time visitor should not need to understand the entire platform. Complexity should appear when it becomes useful.

## 3. Target customer journey

### A — Discover
The landing page educates visitors about the problem, Ottimo's approach, core audit domains, evidence model, audit experience, value and limitations. The primary CTA enters onboarding.

### B — Start
Collect only:
1. Website name / URL
2. Email address

Avoid unnecessary friction before value is demonstrated.

### C — Account creation
Create the account/workspace and associate the website. Send a confirmation email. The audit remains gated until confirmation.

### D — Confirm
A secure, single-purpose, time-limited confirmation link verifies the account. Invalid, expired and reused tokens receive clear recovery UX.

### E — Audit
Run a thorough analysis across:
1. Performance
2. Search / SEO
3. Accessibility
4. User experience / usability
5. Technical health
6. AI readiness

Unavailable evidence remains explicitly unavailable.

### F — Understand
Open with:
**Overall situation → Priority issues → Domain findings → Evidence → Technical detail**

Do not reduce the entire website to an opaque single number.

### G — Act
Turn findings into prioritised actions with issue, context, evidence, scope, confidence, defensible effort/impact information, recommended action and verification method.

### H — Verify
Support:
**Discover → Understand → Fix → Verify → Repeat**

### I — Monetise later
Introduce pricing/subscriptions only after the core product demonstrates repeatable value. Payment must be enforced server-side and must not distort the evidence model.

## 4. Delivery roadmap

### Phase 0 — Product foundation and direction
**Objective:** establish the product contract and engineering path.

Deliver:
- Living roadmap.
- Product principles.
- Evidence model.
- Customer journey.
- Architecture boundaries.
- Issue/branch/PR/CI/merge discipline.

**Exit:** roadmap is committed; terminology is consistent; major architectural decisions are documented.

### Phase 1 — Public product foundation
**Objective:** make the public Ottimo experience a fast, accessible, evidence-led and technically credible explanation of the product, with a reliable hand-off into onboarding.

Phase 1 is deliberately broader than the landing page. It establishes the public product surface and its engineering quality contract before Phase 2 introduces the full authenticated SaaS lifecycle.

Deliver:
- Active public information architecture and navigation for the five launch pages: Home, Services, Sample Audit, Methodology and Plans. Legacy public routes remain recoverable by redirect but are not part of the active IA.
- Clear value proposition and problem/solution narrative.
- Methodology and evidence-first explanation.
- Core audit domains: performance, search/SEO, accessibility, UX/usability, technical health and AI readiness.
- Representative audit/example-findings experience using clearly illustrative or deterministic fixture data.
- Prioritisation/action/verification concept.
- Trust, privacy, limitations and FAQ.
- Strong primary CTA into onboarding.
- Public route rendering and progressive-enhancement contract.
- Route-level SEO metadata, canonical, robots, sitemap and appropriate structured data.
- Responsive, keyboard and screen-reader accessible experience.
- Public-site performance budgets and lightweight client runtime.
- User-supplied URL validation and SSRF-safe audit-target boundary.
- Production rendered-page QA and generated-HTML coverage.
- CI quality gates for type, lint, tests, build and production E2E.
- Controlled CSS/component architecture cleanup where required by the public surface.
- Phase 1 gap assessment and release checklist.

**Exit:** visitors can answer “What does Ottimo do for my website, and what will I actually get?” without contacting sales; claims are supportable; public routes render meaningful HTML; the CTA enters the Phase 2 onboarding boundary; accessibility, performance, security and interaction checks pass; the production build has been reviewed; and no undocumented Phase 1 gap remains.

### Phase 2 — Production account and SaaS lifecycle
**Objective:** convert interest into a secure, persistent authenticated SaaS relationship safely.

Deliver:
- Website name/URL capture.
- Email capture.
- Account/workspace creation.
- Website association.
- Verification email.
- Audit gating.
- Resend flow.
- Secure sessions.
- Sign-out.
- Tenant boundaries.
- Sign-in for returning users.
- Session restoration and expiry handling.
- Explicit sign-out/session invalidation.
- Server-side workspace, website and audit authorization.
- Account/audit eligibility state machine.
- Security and tenant-isolation regression coverage.

Evaluate external authentication/email/rate-limit/abuse-prevention packages or services where they materially improve security or reliability. Record selection rationale and avoid unnecessary dependencies.

**Exit:** a new user can create and confirm an account and enter a secure session; an existing user can sign in and recover their workspace; sign-out and session expiry remove protected access; authorization prevents cross-workspace access; unconfirmed users cannot access released audits; successful verification unlocks the workflow; failure/recovery paths are tested.

### Phase 3 — Audit engine: trustworthy evidence collection
**Objective:** make auditing technically thorough and operationally reliable.

Core domains:

**Performance:** response timing, resource loading, document/resource characteristics, CWV where reliably obtainable, blocking/expensive resources and observable caching/compression signals.

**Search / SEO:** titles, descriptions, headings, canonical signals, robots directives, sitemap, crawlability, internal links, structured data and indexability-related signals. Never represent technical observations as rankings or organic traffic.

**Accessibility:** semantic structure, accessible names, headings, form labels, keyboard-related signals where testable, contrast where reliably measurable, alternatives, landmarks and automated rules. Automated findings are not proof of full accessibility compliance.

**User experience:** navigation structure, content hierarchy, interaction-friction signals, responsive/mobile behaviour and inferred journey structure. Do not imply actual user behaviour unless observed.

**Technical health:** broken links, redirects, resource failures, HTTP behaviour, metadata consistency and page integrity.

**AI readiness:** structured information, page identity, machine-readable context, semantic structure and discoverability of important content/entities. Avoid implying technical signals guarantee AI-system visibility.

**Exit:** reliable execution, evidence provenance, explicit unavailable states, confidence/provenance on findings, defined limits/graceful degradation, and tests for collectors/parsers/normalisation/failures.

### Phase 4 — Audit experience and reporting
**Objective:** turn raw evidence into a customer-understandable product.

Deliver:
- Audit overview.
- Executive summary.
- Domain summaries.
- Priority findings.
- Finding detail.
- Evidence/provenance.
- Confidence.
- Affected pages.
- Recommended actions.
- Progressive technical detail.
- Loading/error/empty/unavailable states.
- Audit history.

**Exit:** non-technical users can understand major findings while technical users can reach evidence; no unsupported certainty is presented.

### Phase 5 — Recommendations and verification loop
**Objective:** make Ottimo useful after the first audit.

Deliver:
- Prioritised recommendations.
- Defensible effort/impact/confidence.
- Lifecycle: Open, In progress, Resolved, Verification required, Verified, Unable to verify.
- Re-audit.
- Before/after evidence.
- Change history.

**Exit:** customer can complete **Finding → Action → Re-audit → Verification** inside Ottimo.

### Phase 6 — Website/workspace intelligence
Deliver:
- Website history.
- Audit comparison.
- Domain trends.
- Recurring issues.
- Resolved issues.
- Outstanding priorities.
- Website context.
- Reporting/export where useful.

**Exit:** Ottimo becomes useful for repeated optimisation rather than one-off audits.

### Phase 7 — Trust, education and growth
Deliver:
- Educational content.
- Methodology documentation.
- Concept/explanation pages.
- Evidence-led case studies.
- Audit examples.
- Product documentation.
- Privacy/security information.
- Search-friendly content architecture.

Use real, verifiable product evidence rather than generic claims.

### Phase 8 — Monetisation
Deliver:
- Pricing.
- Plans/entitlements.
- Payment provider integration.
- Checkout.
- Subscription management.
- Billing portal.
- Invoices/receipts.
- Usage/plan limits.
- Cancellation/downgrade flows.

**Dependency:** do not make payment the centre of development before the audit/recommendation loop provides a compelling reason for customers to return.

## 5. External libraries, services and repositories

External packages, libraries and services are explicitly allowed where they materially improve Ottimo.

Evaluate candidates for authentication, email, crawling/parsing, accessibility testing, performance measurement, structured-data parsing, visualisation, validation, rate limiting, background jobs, payment and observability against:

1. Necessity
2. Maintenance
3. Security
4. Quality improvement
5. Runtime/bundle cost
6. Architectural fit
7. Vendor lock-in
8. Failure behaviour
9. Explainability/trust of output
10. Testability/reproducibility

Do not add dependencies simply because they are popular.

## 6. Engineering quality gates

Every implementation Issue should consider:
- Correctness and type safety.
- Error handling and regression tests.
- Semantic/keyboard/screen-reader accessibility.
- Bundle, rendering, network and data-loading cost.
- SEO structure and metadata.
- Authentication, authorisation, tenant isolation, validation, secrets, cookies, CSRF where applicable, rate limiting and abuse prevention.
- Loading, error, empty, unavailable, success and recovery UX.
- Responsive/mobile behaviour.
- CI.

No implementation is complete until required CI checks are green.

## 7. Development workflow

**Issue → Plan → Feature branch → Implementation → Pull Request → CI → Fix if needed → Green CI → Merge → Status update → Next step**

Planned work must not be written directly to `master`.

Each implementation Issue should define problem, objective, scope, acceptance criteria, technical considerations, tests, risks and dependencies.

## 8. Change-control rule

This is a living roadmap. It may change when product evidence, customer feedback, technical constraints or architectural discoveries justify a different direction.

When direction changes:
1. Record the reason.
2. Update this roadmap.
3. Update relevant GitHub Issues.
4. Create new Issues where required.
5. Preserve completed history rather than rewriting it.
6. Explain material product/architecture trade-offs.
7. Continue through branch → PR → CI → merge.

A changed roadmap is not a failure. An undocumented change of direction is.

## 9. Current priority sequence

The public product foundation has been delivered and the master quality gate has passed. Phase 2 has also landed incrementally, including the durable asynchronous audit workflow in PR #315 — and since then the account lifecycle itself: onboarding is implemented and returning-user sign-in exists at `/signin` (PR #322), the token-hash confirm flow (PR #326) and the move of durable tenant state from Netlify Blobs to Supabase (PR #330, with service-role table grants in PR #331). Sign-in was verified end to end on the live site on 2026-12-07.

Website management is server-backed (PR #332): any workspace owner can add websites and audit any URL in their own workspace, and the first live server-side audit completed on 2026-12-07 at 22:56 — 95/100 on the portfolio site, partial (5 of 10 pages measured). Since then the inspection top items have shipped: demo data no longer renders as the user's own (PR #336, M1), the unauthenticated `collect-page` proxy is deleted (PR #337, M2), partial audits are honest and retryable (PR #338, M4), subresource requests are validated against the SSRF rules (PR #355, M3), CLS/INP are measured per the web-vitals definitions (PR #356, #352) with INP now measured in lab audits by a synthetic interaction pass (PR #361), verification requires proof (PR #358, #353), the session gate has a timeout, escape and cached session (PR #359, #343), the dead `auth-login` endpoint is deleted (PR #357, #347), session expiry mid-audit routes back to sign-in with return-to (PR #362, #345), the audit run now shows real progress (PR #363, #349), and audit-engine visibility is decided in ADR-002 (PR #354). Since then: account management, legal pages and a support contact (PR #370, M7), running audits made visible and returnable (PR #369, M9), the dead "Open the working audit" call-to-action removed (PR #364, M11), the 10-page cap recorded in saved reports (PR #367, #365), missing ADRs added (PR #373, #154), plain-language audit errors (PR #374), INP measured on link-only pages (PR #375), dead code removed (PR #376, S3), personal email removed with a contact form (PR #377), the rate-limiter exports restored (PR #378), the contact-messages migration made idempotent (PR #379), shareable audit reports (PR #380, S12), local development from a fresh clone (PR #381), and the react-router 7.18.7 bump and HSTS header re-applied after the PR #361 revert (PR #368, S17+S18). Issues #152, #153, #274, #275 and #276 are closed as completed; #151 and #154 remain open (rewritten 2026-12-08).

Still pending: a fresh `/start` onboarding retest for a brand-new user and the live dashboard check after M1. Live retests ran on 2026-12-09: the portfolio audit scored 96/100 with INP measured at 88 ms ("Good"), Gymshark failed with the plain-language browser-closed message, and the contact form passed; Bleame failed twice with the same browser-closed message, so its INP remains unmeasured. The M4 live retest (a fresh audit proving the retry within the run) is deferred until after 13 December 2026. Running-audit visibility shipped in PR #369 (M9); issue #344 stays open for verification. The PR #361 revert was re-applied by PR #368 on 2026-12-08 (react-router 7.18.7, repo-owned HSTS header live); issue #351 stays open because the XSS advisory needs react-router 8.x.

The live audit engine currently measures four categories: performance, search/SEO, accessibility and technical quality. Experience/usability and AI readiness remain product direction until their live evidence collectors are implemented. The onboarding in-memory rate limiter is per runtime instance; a shared or provider-level abuse-control decision remains open under #154. CSS architecture issue #167 remains open for evidence-based final reassessment.

Unless new evidence changes the plan:

1. Verify and close #351: react-router 7.18.7 and the HSTS header are live since PR #368; the remaining XSS advisory needs react-router 8.x — decide whether to take the major-version upgrade or narrow the issue.
2. Verify and close #344: the audit-run progress indicator shipped in PR #363 (#349) and running-audit visibility in PR #369 (M9).
3. Complete and verify the remaining Phase 2 account, verification, session, audit-gating and authorization criteria in #151 and #154.
4. Resolve the durable/distributed onboarding abuse-control approach under #154 before claiming production-wide rate limiting.
5. Expand live audit measurement only when evidence contracts and collectors are ready for usability and AI readiness; preserve explicit unavailable and inferred states. Add real-user field data (CrUX) as the complement to lab INP. The 10-page crawl cap (`truncated` flag) is recorded in the saved report since PR #367.
6. Improve audit reporting so customers can move from findings to evidence, affected pages and prioritized actions. Shareable reports (S12) shipped in PR #380 and are live.
7. Connect findings to action lifecycle, re-audit and verification.
8. Strengthen website history, comparisons and recurring-issue intelligence.
9. Complete the evidence-based CSS architecture reassessment in #167 after the full quality gate and rendered QA.
10. Build evidence-led education and growth content.
11. Introduce payment and commercial entitlements after the audit and improvement loop gives customers a reason to return.
12. Expand automation, reporting and advanced capabilities.

This ordering can change, but the roadmap must be updated before a new direction becomes the development path.

## 10. Definition of the finished product

A potential customer can:

**Understand Ottimo → enter website and email → create and confirm an account → receive a trustworthy audit → understand important problems → see the evidence → know what to fix first → make changes → re-audit → verify improvement → continue using Ottimo.**

The experience should feel:

**Fast. Clear. Evidence-led. Accessible. Useful. Trustworthy.**

Ottimo should demonstrate those same qualities in its own implementation.
