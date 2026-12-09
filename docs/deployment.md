# Ottimo deployment

## Production

Ottimo is deployed as a Vite single-page application.

- Production branch: `master`
- Live site: <https://ottimo-site.netlify.app>
- Build command: `npm run build`
- Publish directory: `dist`
- Node.js: 24
- Hosting: Netlify

`https://ottimo.site` is not attached to the deployment and does not resolve; the live site is the Netlify URL above.

The repository remains the source of truth. Production deployments are created from `master`; feature branches and pull requests should use Netlify Deploy Previews.

## Current React Router fallback

Ottimo uses client-side routing. `netlify.toml` configures rewrites to `/index.html` scoped to the authenticated application (`/app/*`) plus the explicit client routes `/start`, `/signin`, `/auth/error` and `/auth/confirm`, allowing direct navigation and refreshes on routes such as `/services`, `/app/dashboard`, `/app/audits/new`, and `/app/audits/:id`. Public pages are generated as real HTML files and are not covered by the SPA fallback, so they stay directly crawlable.

The rewrite is not a redirect: the browser URL remains unchanged and React Router resolves the route in the application.

## Environment variables

The production functions require eight server variables, set in Netlify → Site settings → Environment variables (Production, Deploy Previews and Branch deploys). Changing one requires a redeploy to take effect. Document non-secret variable names in `.env.example` and configure real values only in Netlify's environment settings. Never commit secrets.

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key used for Auth API calls |
| `SUPABASE_SECRET_KEY` | **Service-role key** (not the anon key — PostgREST rejects the anon key with `Invalid API key`). The service role also needs the table grants in `supabase/migrations/20261207195000_grant_service_role_data_access.sql` |
| `OTTIMO_AUDIT_WORKER_SECRET` | Shared secret between `audit-start` and `audit-site-background`; audits return 503 without it |
| `STRIPE_SECRET_KEY` | **Secret key** for Stripe billing (M5). Until it is set, checkout and the billing portal answer 503 and the free plan keeps working |
| `STRIPE_WEBHOOK_SECRET` | Webhook signing secret (`whsec_...`) for `/.netlify/functions/billing-webhook`; without it the webhook cannot verify signatures |
| `STRIPE_PRICE_IMPROVE` | Price id for the Improve plan — $199/month, 1 website |
| `STRIPE_PRICE_PARTNER` | Price id for the Partner plan — $299/month, up to 3 websites |

Supabase Auth itself is configured in the Supabase dashboard: Site URL `https://ottimo-site.netlify.app`, custom SMTP for verification emails, and the Confirm-signup / Magic-link templates sending `TokenHash` to `/.netlify/functions/auth-verify` (see the README's authentication boundary).

## Production verification

After a production deployment, verify at minimum:

1. The home page loads over HTTPS.
2. A public nested route loads directly.
3. An application route loads directly.
4. Refreshing a nested route does not return a host-level 404.
5. Static assets load successfully.
6. The URL onboarding flow opens from the public site.
7. The audit demo can be opened without external credentials.
8. Browser console errors are investigated rather than ignored.
9. Mobile navigation remains keyboard and touch usable.
10. The production build still passes the repository quality gate.
11. Sign-in via a magic link lands on `/app/dashboard`.
12. An audit can be started for a website in the signed-in workspace.

## Pull requests

Use a feature branch for product work. Netlify should create a Deploy Preview for the pull request. Review the preview before merging to `master`.

Recommended flow:

```text
feature branch
    -> pull request
    -> GitHub quality gate
    -> Netlify Deploy Preview
    -> functional / responsive review
    -> merge to master
    -> Netlify production
```
