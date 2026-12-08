# ADR-003: Supabase as the tenant platform — Auth, Postgres, durable state

- Status: Accepted
- Date: 2026-12-08
- Related: #154, #330, #331
- Scope: Supabase as the single platform for identity, relational tenant data, and durable server state

## Context

Ottimo needs one place that holds who a user is, what they own, and the durable state the server functions read and write: workspaces and memberships, websites, audit jobs and lifecycle state, and the audit results themselves. ADR-001 already chose Supabase Auth for identity and Supabase Postgres for account-linked metadata. This record covers what was actually built on top of that choice, and where reality diverged from ADR-001.

What is live today:

- Supabase project `ottimo`, region `eu-west-1` (`README.md`, `supabase/README.md`). This differs from ADR-001, which specified the London (`eu-west-2`) region. The project was created in `eu-west-1`; the region is recorded here as it is, not as ADR-001 specified it.
- Supabase Auth, passwordless magic links, with the token-hash verification flow (`auth-verify`): the emailed link only redirects, and only an explicit "Sign me in" POST verifies the token server-side, completes the account lifecycle, and sets the HttpOnly `ottimo_auth` session cookie.
- Postgres tables, in `supabase/migrations/`: `profiles`, `workspaces`, `workspace_members`, `websites`, `audits`, `audit_findings`, `optimization_actions`, `reports`, `account_roles`, and `tenant_state`.
- Durable tenant state in `public.tenant_state` (PR #330): one row per storage key, `value` jsonb, RLS enabled, `anon` and `authenticated` revoked — service-role only, reached through PostgREST by the Netlify Functions. This replaced Netlify Blobs, whose context was never injected into the Functions runtime, so no lifecycle record was ever persisted there.
- The Netlify Functions talk to Supabase with the service-role key (`SUPABASE_SECRET_KEY`), sent as the PostgREST key. The publishable (anon) key is used only where the server functions call Supabase Auth.

## Decision

Supabase is the tenant platform: Auth for identity, Postgres for all relational tenant data, and `tenant_state` for durable server state. No second database, no second identity store, no blob store.

Two hard-won rules from the sign-in work (2026-12-07) are part of this decision:

1. **The secret key must be the service-role key, never the anon key.** The functions send it verbatim as the PostgREST key, and the anon key is rejected with "Invalid API key". On 2026-12-07 the Netlify variable held the anon key in all three contexts, and every workspace lookup failed with 401 until a fresh service-role JWT was pasted in (see `.env.example`).
2. **`service_role` bypasses RLS but still needs table-level grants.** No migration had ever granted anything to `service_role` (earlier grants went to `authenticated` only), so the first `workspace_members` SELECT failed with 42501 "permission denied for table workspace_members" and no workspace could ever be created. The grants were applied directly to the hosted project on 2026-12-07 and then recorded in `supabase/migrations/20261207195000_grant_service_role_data_access.sql`: `workspaces` SELECT/INSERT/DELETE, `workspace_members` SELECT/INSERT, `websites` SELECT/INSERT, `tenant_state` SELECT/INSERT/UPDATE, `account_roles` SELECT. A fresh environment must apply the migrations; the repo is the record, not the dashboard.

The browser never reads `tenant_state` directly, and no `authenticated` policy may be added to it.

## Alternatives considered

### A. Netlify Blobs for durable tenant state

Was the original store (ADR-001 §3 allowed it for unstructured/derived objects). Rejected in PR #330 and removed: the Blobs context was never injected into the Functions runtime, so every lifecycle read/write failed before any network call and no record was ever persisted. Supabase already held the users and workspaces the state belongs to, and the functions already talked to it with the service-role key.

### B. A second database for audit data

Not chosen. Audit results are tenant-owned records with the same ownership and lifecycle rules as workspaces and websites; splitting them across a second store would duplicate the authorization boundary for no benefit. The `audits`, `audit_findings` and `optimization_actions` tables live in the same Postgres.

### C. Self-hosted Postgres / separate Auth service

Not chosen. The product needs managed identity (verification, sessions, recovery) and a managed database, not another service to operate. ADR-001 already rejected fully self-hosted authentication for the same reason.

## Failure behaviour

- **Wrong secret key:** the functions fail with 401 "Invalid API key" on every Supabase call; sign-in fails at the workspace step. The fix is a fresh service-role key in all three Netlify contexts plus a redeploy — there is no fallback key.
- **Missing grants:** PostgREST returns 42501 "permission denied for table …". Sign-in fails after token verification, at workspace creation. The failure is silent in the product (a generic workspace error) and only visible in the function logs and the migration history.
- **Supabase unavailable:** authentication, workspace resolution, website listing and audit storage all fail together — there is no local fallback and no cached mode. The public pages still render (they are prerendered HTML); the app does not.
- **Region:** data lives in `eu-west-1`, not the `eu-west-2` ADR-001 specified. Any data-location claim in privacy documentation must say `eu-west-1`.
- **Key leak:** a leaked service-role key bypasses RLS on every table. It must be rotated in Supabase and in Netlify immediately; rotation is a manual dashboard step, and there is no automated rotation.

## Consequences

### Positive

- One platform, one authorization boundary: every protected server operation resolves the authenticated user and checks workspace ownership against the same Postgres.
- Durable state is actually durable — tenant state survives deploys and function restarts, unlike the Blobs path which never persisted anything.
- Migrations are the record: a fresh environment gets the schema, the grants and the RLS posture from the repo.
- Local development can run the same schema against local Supabase (`docs/local-supabase-development.md`).

### Costs / trade-offs

- Supabase is a single point of failure for identity and data.
- The service-role key is a high-privilege secret whose misuse bypasses RLS; its handling (paste once, never in the repo, never in the browser) is a manual discipline.
- The `eu-west-1` vs `eu-west-2` variance from ADR-001 is now a fact to carry in privacy documentation, not a decision to revisit without a migration.

## References

- ADR-001 (authentication, workspace model, abuse prevention)
- `supabase/migrations/20261207195000_grant_service_role_data_access.sql`
- `supabase/migrations/20261207190000_tenant_state.sql`
- `.env.example` (variable names only; no values)
- Issue #154: missing ADRs (this record is one of the ADRs it tracks)
