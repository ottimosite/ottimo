# ADR-002: Audit engine visibility — public frontend, private engine on trigger

- Status: Accepted
- Date: 2026-12-08
- Related: #154, #339, #352, #353
- Scope: audit-engine repository visibility; the public/private boundary between the Ottimo frontend and the audit engine

## Context

Ottimo is a single public repository (`ottimosite/ottimo`) containing the React frontend, the Netlify Functions backend, and the audit engine under `src/audit-engine/`. The live site is deployed on Netlify at `ottimo-site.netlify.app`.

The commercial positioning has moved: Ottimo is now a verification-as-a-service business selling to small Shopify-focused agencies, not a generic audit SaaS for individual site owners (see `POSITIONING.md` in the private `abadiu/ottimo-marketing-ops` repository). The product is the verification loop — diagnose, prioritise, intervene, verify, demonstrate, monitor — and the audit engine is the technology that powers it.

That raises the question of whether the engine, as the product's intellectual property, should be private while the frontend stays public:

- The engine is the IP. Its scoring, prioritisation, verification logic and any future per-app fingerprinting are what has to stay ahead of competitors. Store Auditor and LayerKick already do per-app performance attribution, so attribution alone is not a moat — the engine's quality and the verification it enables are.
- The engine is not yet the differentiator. It has known measurement problems: CLS and INP are not computed to the Core Web Vitals definitions (#352), and re-audit verification can mark an action fixed without proving it (#353, including a fingerprint-comparison bug). The subresource SSRF fix (#339, M3) is in flight. Until those are fixed, the service and the verification loop around the engine are the differentiator, not the engine code itself.
- A split is a real refactor, not a rename. The Netlify Functions import the engine directly from `src/` today. Extracting it means a private package with its own versioning, the Netlify build needing access to a private repository, and new secrets/configuration to manage — the category of change that has caused the most painful incidents in this project (see the service-role key history in the sign-in work).
- For a verification business, a public engine is also a trust asset. Agencies buy proof they can show their clients; an engine whose methodology can be inspected ("audit our auditor") supports that sale, while a closed engine asks buyers to trust a black box.

## Decision

Keep the single public repository for now. The frontend stays public and on Netlify.

Extract the audit engine into a private repository — proposed name `ottimosite/ottimo-engine`, to be created by Adrian (the GitHub App cannot create repositories) — only when one of the triggers below is met, whichever comes first:

1. **First paying agency pilot.** A paying customer makes the engine commercially valuable in a way it is not today, and makes the cost of the split worth paying.
2. **The engine gains proprietary bits.** Specifically per-app fingerprinting, or working verification (correct CLS/INP measurement and verification that actually proves a fix, i.e. #352 and #353 resolved in a way that becomes the differentiator).

Until a trigger is met, transparency is the default: the engine stays public, in the same repository as the frontend.

When a trigger is met, the split is: the engine becomes a private package consumed by the public repository; the Netlify build gains access to the private repository; versioning is introduced between engine and frontend; and any new secrets are provisioned through the existing Netlify/Supabase configuration flow, not ad hoc. The frontend remains public on Netlify through the split.

The frontend's status changes only if it gains proprietary bits of its own (for example, a proprietary agency-facing workflow or client-reporting implementation that becomes the differentiator) or if hosting moves off Netlify in a way that changes the deployment model. Neither is the case today.

## Alternatives considered

### A. Split now

Rejected. It would slow the P0 engine fixes (M3, #352, #353) mid-flight by forcing the extraction refactor and the package/versioning overhead onto work that is already in progress, and it would cost more than it protects while the engine is not yet the moat. The IP it would protect is currently the part of the product known to be wrong.

### B. Keep the engine public forever

Rejected. The engine is the IP and competitors already do attribution. Once the engine is correct and gains proprietary capability, leaving it public hands competitors the implementation of the thing that has to stay ahead. Transparency is valuable as a trust asset, but it is not worth giving away the differentiator once one exists.

### C. Dual-license the public engine

Noted, not chosen. Dual-licensing (public code under a restrictive licence, commercial use under a paid licence) would keep the code visible while restricting reuse. It was not chosen because a licence does not stop a competitor reading the implementation, and because it adds legal overhead before there is a paying customer to protect. Revisit if the engine becomes valuable but the transparency benefit still outweighs a private repository.

## Consequences

### Positive

- The P0 engine fixes proceed without the friction of a repo split.
- Transparency remains a selling point for the agency verification service while the engine is still being proven.
- No new secrets, package versioning, or Netlify private-repo access to manage before there is revenue to justify it.
- The decision and its triggers are explicit, so the split happens for a stated reason rather than by drift.

### Costs / trade-offs

- Until a trigger is met, competitors can read the engine's implementation, including scoring weights and verification logic.
- The extraction, when it happens, will be a larger change than it would be today, because the engine and the functions will have grown more coupled in the meantime. Mitigate by keeping the engine's boundary clean: Netlify Functions should import the engine as a module with a stable interface, not reach into its internals.
- The private repository does not exist yet; creating it is a manual step for Adrian at trigger time.

## Implementation sequence

No code changes in this decision. When a trigger is met:

1. Adrian creates the private `ottimosite/ottimo-engine` repository.
2. Extract `src/audit-engine/` (and its tests) into the private repository as a package, with its own versioning.
3. Give the Netlify build access to the private repository and provision any new secrets through the existing configuration flow.
4. Change the public repository's Netlify Functions to consume the engine package instead of the local source, keeping the function interfaces unchanged.
5. Verify with a full test suite run, a Netlify deploy preview, and a live audit retest before merging.
6. Record the extraction in a follow-up ADR superseding this one.

## References

- Agency positioning: `POSITIONING.md` in `abadiu/ottimo-marketing-ops` (private)
- Executive verdict: `EXECUTIVE-VERDICT.md` in `abadiu/ottimo-marketing-ops` (private)
- Claims register, M-4 (per-app attribution): `CLAIMS-REGISTER.md` in `abadiu/ottimo-marketing-ops` (private)
- Issue #339 (M3): audit worker validates only navigation documents, not subresources
- Issue #352: CLS and INP are not measured correctly, yet labelled Core Web Vitals
- Issue #353: verification can mark an action fixed without proving it
- Issue #154: missing ADRs (this record is one of the ADRs it tracks)
