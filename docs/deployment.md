# Deploying Ottimo

Ottimo deploys as a Vite single-page application plus serverless functions
(`netlify/functions/`), backed by Supabase Auth and PostgreSQL. The reference
hosting setup is Netlify, configured by `netlify.toml` in the repo root; the
same build can be hosted anywhere that can run the functions and serve the
static output.

## Build

- Node.js 24
- Install: `npm install`
- Build command: `npm run build`
- Publish directory: `dist`
- Production deploys are created from the `master` branch.

## Routing

Ottimo uses client-side routing. `netlify.toml` configures rewrites to
`/index.html` scoped to the authenticated application (`/app/*`) plus the
explicit client routes `/start`, `/signin`, `/auth/error` and `/auth/confirm`,
so direct navigation and refreshes work on application routes. Public pages
are generated as real HTML files and are not covered by the SPA fallback, so
they stay directly crawlable. Unknown routes return a real 404.

The rewrite is not a redirect: the browser URL remains unchanged and React
Router resolves the route in the application.

## Environment variables

Set these in your hosting environment (on Netlify: Site settings →
Environment variables). Changing one requires a redeploy to take effect.
Document non-secret variable names in `.env.example` and configure real
values only in the hosting environment. Never commit secrets.

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key used for Auth API calls |
| `SUPABASE_SECRET_KEY` | **Service-role key** (not the anon key — PostgREST rejects the anon key). Server-only; never expose it to the browser |
| `OTTIMO_AUDIT_WORKER_SECRET` | Shared secret between `audit-start` and `audit-site-background`; audits return 503 without it |
| `OPENROUTER_API_KEY` | Optional. Enables the AI explanation panel; without it the panel falls back honestly and `ai-explain` answers 503 |
| `STRIPE_SECRET_KEY` | Optional. Stripe secret key for billing; until it is set, checkout and the billing portal answer 503 and the free plan keeps working |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret for `/.netlify/functions/billing-webhook`; without it the webhook cannot verify signatures |
| `STRIPE_PRICE_IMPROVE` | Stripe price id for the Improve plan |
| `STRIPE_PRICE_PARTNER` | Stripe price id for the Partner plan |

## Supabase setup

1. Create a Supabase project and apply the schema: `npm run supabase -- link` then
   `npm run supabase -- db push` (preview first with `--dry-run`). Never run
   `db reset --linked` against a hosted project.
2. In the Supabase dashboard, set the Auth Site URL to your deployed site URL
   and add the redirect URLs for `/.netlify/functions/auth-verify`, `/app/**`
   and `/**`.
3. Configure custom SMTP for sign-in mail, and set the Confirm-signup and
   Magic-link templates to send their `TokenHash` to
   `/.netlify/functions/auth-verify` (see the README's authentication
   boundary).

## After deploying, verify

1. The home page loads over HTTPS, and a public nested route loads directly.
2. An application route loads directly; refreshing it does not 404.
3. Sign-in via a magic link lands on `/app/dashboard`.
4. An audit can be started for a website in the signed-in workspace.
5. Static assets load, and browser console errors are investigated rather
   than ignored.

## Pull requests

Use a feature branch for product work. CI (the Quality Gate) is the merge
gate: a PR is not done until all checks are green. There is no deploy
preview in the reference setup — local verification plus CI are the
pre-merge gates, and the production deploy after merge is the live check.
