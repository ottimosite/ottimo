# ADR-002: Audit engine visibility — open-core engine, closed version alongside

- Status: Accepted
- Date: 2026-12-08
- Amended: 2026-12-11 (open-core reframe, Adrian's decision of 2026-12-09)
- Related: #154, #339, #352, #353
- Scope: audit-engine repository visibility; the public/private boundary between the Ottimo frontend and the audit engine

## Context

Ottimo is a single public repository (`ottimosite/ottimo`) containing the React frontend, the Netlify Functions backend, and the audit engine under `src/audit-engine/`. The live site is deployed on Netlify at `ottimo-site.netlify.app`.

The commercial positioning has moved: Ottimo is now a verification-as-a-service business selling to small agencies with clients of their own, not a generic audit SaaS for individual site owners (see `POSITIONING.md` in the private `abadiu/ottimo-marketing-ops` repository). Adrian's scope decision of 2026-12-11 is agencies in general; Shopify is named once in the public copy, in the FAQ, and is not the positioning. The product is the verification loop — diagnose, prioritise, intervene, verify, demonstrate, monitor — and the audit engine is the technology that powers it.

That raises the question of how the engine, as the product's intellectual property, should be split between an open version and a closed version while the frontend stays public:

- The engine is the IP. Its scoring, prioritisation, verification logic and any future per-app fingerprinting are what has to stay ahead of competitors. Store Auditor and LayerKick already do per-app performance attribution, so attribution alone is not a moat — the engine's quality and the verification it enables are.
- The engine's known measurement problems have since been fixed in the open engine, and shipped publicly. CLS is computed per the web-vitals session-window definition, over the full page lifetime. INP is measured in lab audits by a bounded synthetic interaction pass (up to 16 safe scripted interactions in a 5-second budget) and is labelled synthetic lab data everywhere it is shown, not real-user data; a page with nothing to interact with still reports INP as not measured, and real-user INP from the CrUX API remains a separate, unbuilt follow-up. Re-audit verification requires proof: a finding that merely disappears is `inconclusive` unless every affected page was measured in the re-audit, and actions are matched to findings by fingerprint, never by action id. Subresource and WebSocket SSRF validation has also shipped. Those fixes do not by themselves make the engine the differentiator — the service and the verification loop around the engine still carry the sale — but they are no longer a reason to describe the engine as broken, and none of them is withheld from the open version.
- Building a closed version is a real refactor, not a rename. The Netlify Functions import the engine directly from `src/` today. A closed version means a private package with its own versioning, the Netlify build needing access to a private repository, and new secrets/configuration to manage — the category of change that has caused the most painful incidents in this project (see the service-role key history in the sign-in work).
- For a verification business, a public engine is also a trust asset. Agencies buy proof they can show their clients; an engine whose methodology can be inspected ("audit our auditor") supports that sale, while a closed engine asks buyers to trust a black box.

## Decision

Open-core. The engine will always have an open-sourced version, and a closed version may coexist alongside it — the closed version is added next to the open engine, not extracted instead of it. The frontend stays public and on Netlify.

- **The open engine stays public.** The audit engine in this repository remains open source, usable and inspectable by anyone, including locally. Its developer experience matters: running the engine locally should be genuinely usable and useful, because that is part of the product's value and its trust story ("audit our auditor").
- **The closed version is where proprietary and paid features live.** When a trigger below is met, a closed version is created alongside the open engine — proposed name `ottimosite/ottimo-engine`, to be created by Adrian (the GitHub App cannot create repositories) — carrying the proprietary capability (for example per-app fingerprinting, hosted verification, or other paid differentiators). Creating it does not remove, deprecate or close the open engine.
- **The API idea splits the same way.** An API for the open engine serves local programmatic use; a hosted API, if built, is part of the closed service. No API build is authorised by this ADR — consideration only.

The closed version is created only when one of the triggers below is met, whichever comes first:

1. **First paying agency pilot.** A paying customer makes proprietary capability commercially valuable in a way it is not today, and makes the cost of maintaining two versions worth paying.
2. **The engine gains proprietary bits.** Specifically capability that is new, proprietary and worth charging for — per-app fingerprinting is the standing example — built for the closed version from the start. Working verification is explicitly not such a trigger: correct CLS/INP measurement and verification that actually proves a fix have shipped in the open engine, in public, and stay there. A capability already given to the open engine's users is not later taken back into the closed version.

Until a trigger is met, there is one version and it is public: the engine stays in this repository, in the open, and transparency is the default.

When a trigger is met, the closed version is built alongside: a private package consumed by the hosted service, the Netlify build gaining access to the private repository, versioning introduced between the closed package and the frontend, and any new secrets provisioned through the existing Netlify/Supabase configuration flow, not ad hoc. The open engine and the public frontend remain public through that change; the boundary to keep clean is which features are open and which are closed, recorded explicitly when each closed feature is added.

The frontend's status changes only if it gains proprietary bits of its own (for example, a proprietary agency-facing workflow or client-reporting implementation that becomes the differentiator) or if hosting moves off Netlify in a way that changes the deployment model. Neither is the case today.

## Alternatives considered

### A. Create the closed version now

Rejected. It would force the private-package refactor and the package/versioning overhead before there is proprietary capability to put in it, and it would cost more than it protects while the engine is not yet the moat. The closed version waits for a trigger.

### B. Keep only the open engine forever, with no closed version

Rejected. The open engine is a trust asset and stays, but some capability — per-app fingerprinting, hosted verification, paid differentiators — is the commercial product. Refusing a closed version would either give that capability away or prevent building it. Open-core keeps both: the open engine for transparency and local use, the closed version for what customers pay for.

### C. Close the engine entirely (extract it to a private repository instead of the open one)

Rejected — this was the original framing of this ADR, superseded by Adrian's open-core decision of 2026-12-09. Closing the only engine would give up the trust asset and the local-use story, and it is not necessary: proprietary features can live in the closed version while the open engine remains public.

### D. Dual-license the open engine

Noted, not chosen. Dual-licensing (public code under a restrictive licence, commercial use under a paid licence) would keep the code visible while restricting reuse. It was not chosen because a licence does not stop a competitor reading the implementation, and because it adds legal overhead before there is a paying customer to protect. Revisit if the open engine's licence ever becomes the binding constraint.

## Consequences

### Positive

- The engine fixes proceed without the friction of a repo split, and the open engine's local developer experience stays a first-class concern.
- Transparency remains a selling point for the agency verification service while the engine is still being proven, and it is not traded away later: the open version is permanent, not a pre-revenue phase.
- No new secrets, package versioning, or Netlify private-repo access to manage before there is revenue to justify a closed version.
- The decision and its triggers are explicit, so the closed version is created for a stated reason rather than by drift, and the open/closed boundary is decided feature by feature instead of by moving the whole engine.

### Costs / trade-offs

- Competitors can always read the open engine's implementation, including scoring weights and verification logic. That is accepted: the differentiator must live in the closed version and the service around it, not in hiding the open code.
- Two versions cost more to maintain than one once the closed version exists, and the boundary needs discipline: a feature added to the wrong side is either given away or withheld from the open engine's users. Mitigate by keeping the engine's module boundary clean and recording each closed feature's placement when it is added.
- The private repository does not exist yet; creating it is a manual step for Adrian at trigger time.

## Implementation sequence

No code changes in this decision. When a trigger is met:

1. Adrian creates the private `ottimosite/ottimo-engine` repository for the closed version.
2. Build the closed version alongside the open engine as a private package with its own versioning, starting from the proprietary capability that triggered it. The open engine in this repository is not moved or closed.
3. Give the Netlify build access to the private repository and provision any new secrets through the existing configuration flow.
4. Change the hosted service to consume the closed package for the proprietary features, keeping the function interfaces unchanged and the open engine working standalone.
5. Verify with a full test suite run and a live audit retest before merging.
6. Record the closed version's creation and the initial open/closed boundary in a follow-up ADR.

## References

- Agency positioning: `POSITIONING.md` in `abadiu/ottimo-marketing-ops` (private)
- Executive verdict: `EXECUTIVE-VERDICT.md` in `abadiu/ottimo-marketing-ops` (private)
- Claims register, M-4 (per-app attribution): `CLAIMS-REGISTER.md` in `abadiu/ottimo-marketing-ops` (private)
- Issue #339 (M3): audit worker validated only navigation documents, not subresources — fixed; subresource and WebSocket handshakes are validated against the same SSRF guard.
- Issue #352: CLS and INP were not measured correctly, yet labelled Core Web Vitals — fixed; see the measurement policy in `docs/audit-engine.md` for the shipped definitions and their limits.
- Issue #353: verification could mark an action fixed without proving it — fixed; verification now requires proof, and a disappeared finding is `inconclusive` unless every affected page was measured.
- Issue #154: missing ADRs (this record is one of the ADRs it tracks)
