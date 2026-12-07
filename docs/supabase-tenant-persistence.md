# Phase 2: Supabase tenant persistence

> **Current state (Dec 2026):** durable tenant state lives in the `public.tenant_state` table in Supabase, written by the Netlify functions with the service-role key (PR #330). Netlify Blobs is no longer used anywhere in the application. The `service_role` table grants the functions need live in `supabase/migrations/20261207195000_grant_service_role_data_access.sql` (PR #331): `service_role` bypasses row-level security but still requires table-level grants, and no earlier migration had granted it any.

Issue #281 establishes the authoritative relational boundary for Ottimo's account and tenant metadata.

## Model

```text
Supabase Auth user
       |
       v
profiles (application lifecycle)
       |
       v
workspaces
       |
       +--> workspace_members
       |
       +--> websites
                |
                v
          audits
```

Durable tenant state (lifecycle, audits, audit jobs) is stored alongside these tables in `public.tenant_state` — one row per storage key, `tenant/<id>/…`, with the value as a versioned JSON envelope. Website records themselves live in the `websites` table, not in the envelope.

Supabase Auth remains the identity authority. The public schema stores the application relationships and lifecycle state Ottimo needs.

## Ownership rules

- A user may be a member of a workspace through `workspace_members`.
- A website belongs to exactly one workspace.
- An audit record belongs to exactly one workspace and one website.
- The composite website/workspace foreign key prevents mismatched tenant ownership.
- RLS policies scope data access to authenticated workspace membership.
- The application server remains responsible for explicit authorization checks on every protected operation.

## Why the temporary blob repository is not authoritative

The abandoned #283 implementation stored the workspace/user relationship inside a Netlify Blob envelope. That was a prototype, but it is not the authoritative identity store selected by ADR-001.

This migration moves identity/tenant metadata to relational PostgreSQL so uniqueness, foreign keys and ownership relationships are database-enforced.

Durable tenant state (lifecycle, audits, audit jobs) lives in the `public.tenant_state` table in Supabase, written by the Netlify functions with the service-role key; Netlify Blobs is no longer used anywhere in the application. Websites are the exception: they live in the relational `public.websites` table, which is the single source of truth the audit flow reads (`audits-list`, `audit-start`, the worker save check). The `tenant/<id>/websites` envelope in `tenant_state` is never written in production and must not be read as the website list — listing from it returned `[]` for every server account, which made every audit fail with "not part of your workspace".

## Deployment

The migration should be tested locally with the Supabase CLI before being pushed to the linked project. The remote database should only be changed through versioned migrations.
