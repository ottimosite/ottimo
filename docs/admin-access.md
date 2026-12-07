# Administrator access

Ottimo has two account levels:

| Role | What it can do |
|---|---|
| `client` (default) | Own and work in their workspace. |
| `admin` | List accounts and change platform roles from `/app/admin`. |

The role is stored in `public.account_roles` and is only writable by the service role. A client cannot promote themselves, even through the database API, because the table has no policies and no grants for browser clients.

## Apply the migration

The role table and the guarded `set_account_role` function are added by:

`supabase/migrations/20261206120000_account_roles_and_admin.sql`

- Local: `supabase db reset` applies all migrations to the local stack.
- Hosted: Supabase Dashboard → SQL editor, or `supabase db push` against the project. The migration is additive: it creates the table and backfills existing accounts as `client`.

## Promote the first admin

Do this after the migration and after the account exists with a confirmed email (complete `/start` once so a workspace is also created).

In the Supabase SQL editor, run:

```sql
insert into public.account_roles (user_id, role)
select id, 'admin'
from auth.users
where email = 'you@example.com'
on conflict (user_id) do update
  set role = 'admin',
      granted_at = now();
```

Replace `you@example.com` with the sign-in address. The insert-or-update form works whether the backfill already created a `client` row or not.

Then sign out and back in, or wait up to 60 seconds for the session refresh, so `/app` returns `role: "admin"`.

Open `/app/admin`. The **Admin** link appears in the sidebar only for admin sessions.

## Safety rules

- Only an admin can change a role.
- An admin cannot demote themselves.
- The last admin cannot be demoted.
- Role changes are atomic and record the actor and timestamp in `granted_by` / `granted_at`. There is no separate audit log yet.

## Notes

- A missing role row is treated as `client` by the server, so an account that predates the migration can never be an admin unless promoted.
- The admin console lists account email addresses, workspace names, website counts and the latest audit status. It is server-authoritative: the client gate only hides the UI.