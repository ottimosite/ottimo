# Local development workflow

This is the one workflow for developing Ottimo across the split repositories.
The app is the frontend and the piece users normally run; the API is the
public backend; contracts, engine and components are shared packages.

## Repository map

Keep the five checkouts in this layout so the `file:` dependencies resolve:

```text
source/
  ottimo/                 app frontend (ottimosite/ottimo)
  ottimo-split/
    api/                  public backend (ottimosite/api)
    contracts/            @ottimo/contracts
    engine/               @ottimo/engine
    components/           @ottimo/components
```

| Repo | Package | Owns | Depends on |
|---|---|---|---|
| `ottimo` | `ottimo` (public app) | React app, pages, features, client services | contracts, engine/core, components, API functions |
| `api` | `@ottimo/api` (public) | Netlify functions, server services, Supabase migrations/tests | contracts, engine |
| `contracts` | `@ottimo/contracts` | Domain types, categories, plans, URL helpers | nothing |
| `engine` | `@ottimo/engine` | Pure core (`core`) and browser/runtime entry (root) | contracts |
| `components` | `@ottimo/components` | Design system, primitives, styles | nothing |

Dependency direction: `contracts` -> `engine` -> `api`/`app`; `components` is
independent and consumed by the app. The app has no `supabase/` directory and
no API server code; it assembles API functions at build/dev time.

The app's `package.json` points at `../ottimo-split/{contracts,engine,components}`
and the API assembly script defaults to `../ottimo-split/api`. If you move a
checkout, keep those relative paths or set `OTTIMO_API_DIR` for the API
assembly; the shared package paths themselves are fixed by the app dependency
declarations.

## Prerequisites

- Node 24 (`>=24 <25`). Node 26 currently works locally with an EBADENGINE
  warning, but CI and Netlify use Node 24; use 24 for reproducible builds.
- npm (the lockfiles are npm-compatible).
- Git.
- Docker Desktop or another Docker-compatible runtime for local Supabase.
- Playwright Chromium for E2E/audit work:
  `npx playwright install chromium`.

Do not use production Supabase credentials for local development. Local
sign-in mail stays in Mailpit.

## One-time setup

From the app repo, assuming the sibling layout above:

```bash
# Shared packages, in dependency order
cd ../ottimo-split/contracts
npm install
npm run build
npm test

cd ../engine
npm install
npm run build
npm test

cd ../components
npm install
npm run build
npm test

# Backend
cd ../api
npm install
npm run typecheck
npm test

# App
cd ../ottimo
npm install
npx playwright install chromium
```

Then start the local database and write local app values:

```bash
npm run supabase -- start
npm run setup:local
npm run dev
```

The first `supabase start` can take 15–20 minutes while it pulls images. It
starts Postgres, Auth, REST/Storage, Mailpit and Studio. `npm run setup:local`
writes the local Supabase URL, publishable/secret keys, a generated audit-worker
secret and `VITE_AUTH_REQUIRED=true` into the app's ignored `.env` file. It
only writes localhost values and never points at production.

Open <http://127.0.0.1:5173>. Vite serves the app and proxies
`/.netlify/functions/*` to the standalone Functions server on `:9999`. Mailpit is
at <http://127.0.0.1:54324>; Supabase Studio is at
<http://127.0.0.1:54323>.

If the API is somewhere else, set `OTTIMO_API_DIR` before building/starting.
The app still expects `contracts`, `engine` and `components` at its sibling
paths because those are `file:` dependencies.

## Daily development

1. Create a branch from `master` (or `main` in the API) for one item.
2. Change code in the owning repository:
   - contracts/domain/plans/URL rules -> `contracts`
   - scoring, collection, verification, rules -> `engine`
   - UI primitives/styles -> `components`
   - HTTP functions/server services/Supabase migrations -> `api`
   - pages/features/client behavior -> `ottimo`
3. Rebuild shared packages after changing them:
   ```bash
   cd ../ottimo-split/contracts && npm run build
   cd ../engine && npm run build
   cd ../components && npm run build
   ```
   The app consumes their `dist` output. Vite often picks up changes through the
   linked packages, but restart `npm run dev` if a screen still shows old UI.
4. For API function/server changes, run the API checks and restart the app dev
   server so the Functions server picks up the new bundled output:
   ```bash
   cd ../api && npm run typecheck && npm test
   cd ../ottimo
   # stop and restart npm run dev
   ```
5. Run the relevant checks before committing:
   ```bash
   # app
   VITE_AUTH_REQUIRED=false npm test
   npm run lint
   npm run build

   # API
   cd ../api && npm run typecheck && npm test

   # database contracts
   cd ../ottimo && npm run test:db
   ```

### API revision pinning

The app records the deployed API revision in `api-rev.txt`; the assembly script
refuses to build or dev if the API checkout is at a different commit. While
iterating with uncommitted API changes, the API HEAD can stay at the pin. When
you commit an API change, update `api-rev.txt` in the app change (or use a
separate checkout at the pinned revision for local app work) so local and
deployed revisions stay aligned. Do not bypass the check by pointing at an
arbitrary API copy.

### Supabase and schema changes

Canonical migrations and pgTAP contracts live in `api/supabase/`. From the app:

```bash
npm run supabase -- db reset   # local only; rebuilds from API migrations
npm run test:db                # 4 files / 44 assertions
```

A schema change must update the API migration and its database contract
together. Never run `db reset --linked` or apply migrations directly to hosted
Supabase outside the reviewed deployment process. Local Supabase is disposable.

## Test matrix

| Repo | Command | Current coverage |
|---|---|---|
| `ottimo` | `VITE_AUTH_REQUIRED=false npm test` | 246 unit/component tests |
| `ottimo` | `npm run test:e2e` | Playwright rendered journeys (starts the local environment) |
| `ottimo` | `npm run lint` | ESLint; two pre-existing fast-refresh warnings |
| `ottimo` | `npm run build` | TypeScript, Vite, public pages, 31 assembled functions |
| `ottimo` | `npm run test:db` | 4 pgTAP files / 44 assertions against local Supabase |
| `api` | `npm run typecheck` | strict typecheck |
| `api` | `npm test` | 50 files / 414 tests, including 33 security tests |
| `api` | `npm run test:security` | auth/persistence/function security subset |
| `contracts` | `npm test` / `npm run build` / `npm run typecheck` | 5 tests |
| `engine` | `npm test` / `npm run build` / `npm run typecheck` | 223 tests |
| `components` | `npm test` / `npm run build` / `npm run typecheck` | 18 tests, including axe checks |

`npm run test:e2e` starts the full local Vite + Functions environment; it needs
Supabase running and a valid local `.env`. It is slower than the unit suite.

## Netlify build

Netlify checks out only the app repository. Its `prebuild` runs
`scripts/prepare-netlify-build.mjs`, which clones the pinned API and shared
repos into `/tmp/ottimo-split` (overridable with `OTTIMO_SPLIT_DIR`), builds
the shared packages, installs API dependencies, repoints the app's `@ottimo/*`
symlinks at that checkout, and assembles the 31 functions into
`.netlify/functions` before `npm run build` publishes `dist`.

The split repos are public, so the Netlify prep clones them without a token.
If you restrict any of them to private again, set `API_REPO_TOKEN` in Netlify →
Site settings → Environment variables with read access to all four repos; the
prep uses it when present and otherwise clones publicly. `api-rev.txt` pins the
API; `shared-rev.txt` pins contracts, engine and components.

To simulate the clean Netlify build locally:

```bash
# In a temporary directory containing only the app checkout
npm ci
NETLIFY=true OTTIMO_SPLIT_DIR="${TMPDIR:-/tmp}/ottimo-split" npm run build
```

On Netlify the default is `/tmp/ottimo-split`; the variable is only there so
the simulation can use a writable temp directory on Windows too.

This is the same path Netlify uses: no sibling checkouts are present, so the
prep script fetches and builds everything at the pinned revisions. A successful
build must produce `dist/` and `.netlify/functions/` with 31 function files.

## Troubleshooting

- **`API revision mismatch`** — the API checkout is not at `api-rev.txt`. Check
 out the pinned commit, update `api-rev.txt` intentionally with the API change,
 or point `OTTIMO_API_DIR` at the correct checkout.
- **Cannot find `@ottimo/contracts`, `@ottimo/engine` or
  `@ottimo/components`** — the sibling checkouts are missing or the app is not
  in the expected `source/ottimo` layout. Run `npm install` in the app after
  the checkouts exist; rebuild the shared package if its `dist` is stale.
- **`Authentication is not configured` / auth endpoints 503** — Supabase is not
  running, `npm run setup:local` was not run, or `.env` has stale local keys.
  Start Supabase, rerun setup, restart `npm run dev`.
- **Audits return 503 `AUDIT_SERVICE_NOT_CONFIGURED`** —
  `OTTIMO_AUDIT_WORKER_SECRET` is missing or the two functions see different
  values. Regenerate it through `npm run setup:local` and restart dev.
- **Port already in use** — stop the old dev server first. Do not run two
  `npm run dev` processes on `:5173`/`:9999`.
- **Stale API behavior after changing a function** — restart the Functions
  server/dev server; the function bundle is assembled at startup.
- **Docker Desktop is paused** — unpause it before starting Supabase. The local
  stack is disposable; `npm run supabase -- db reset` destroys local data.
- **Node engine warning** — use Node 24 for CI/Netlify parity. Node 26 currently
  runs locally but emits `EBADENGINE` because the app declares `>=24 <25`.

## Stop and start

Stop the dev terminal with Ctrl+C. Stop local Supabase with:

```bash
npm run supabase -- stop
```

Start it again with `npm run supabase -- start`, then `npm run dev`. To rebuild
local database state from migrations, use `npm run supabase -- db reset` (local
only). Keep one dev server and one Supabase stack; do not start duplicate
containers for the same local environment.

## Rules

- Never commit `.env`, real keys, tokens, webhook secrets or production
  credentials. `.env.example` and variable names only.
- Keep database changes in the API migrations/tests; the app has no schema
  mirror.
- Keep the dependency direction intact. Engine core must not import Playwright,
  Supabase, Netlify or Node server APIs; the app must not import Node server
  modules.
- Update this file and the relevant repo README when a command, port, pin or
  environment variable changes.
- CI is the merge gate. A green build plus the relevant test suites is the
  minimum; do not merge around a failing check.
