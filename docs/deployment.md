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

### Netlify build with the split repos

Netlify checks out only this app repository. The app imports the public
`@ottimo/contracts`, `@ottimo/engine`, `@ottimo/components` and `@ottimo/api`
packages from sibling checkouts, so the Netlify build prepares them at pinned
revisions:

- `prebuild` runs `scripts/prepare-netlify-build.mjs`, which clones the
  repositories into `/tmp/ottimo-split` (overridable with
  `OTTIMO_SPLIT_DIR`; using `API_REPO_TOKEN` only when set), builds the shared
  packages, installs API dependencies, and then assembles the 31 functions into
  `.netlify/functions`. The directory is writable because Netlify does not
  allow creating entries beside `/opt/build/repo`; the prep also repoints the
  app's `@ottimo/*` symlinks at the checkout.
- `api-rev.txt` pins the API commit; `shared-rev.txt` pins the three shared
  packages. A moved or missing revision fails the build.
- The split repos are public, so cloning works without a token. If you restrict
  any of them to private again, set `API_REPO_TOKEN` in Netlify → Site settings
  → Environment variables with read access to all four repositories. Do not
  commit it; Netlify masks it in logs. Without it and with a private repo, the
  build stops with a clear error instead of producing a broken deploy.
- Local builds skip this step when the sibling checkouts already exist.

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
