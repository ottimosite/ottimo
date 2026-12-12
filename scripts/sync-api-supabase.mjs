/**
 * Mirror the canonical Supabase project files from @ottimo/api into this app.
 *
 * The API repo owns the schema, pgTAP contracts, email templates and local
 * config intent. The app keeps a local-dev mirror so `supabase start` works
 * from the app checkout. This script makes the mirror explicit and one-way;
 * run it after pulling API changes (or let `npm run test:db` do it).
 *
 * Usage:
 *   node scripts/sync-api-supabase.mjs
 */
import { readFileSync } from 'node:fs'
import { cp, mkdir, rm, stat } from 'node:fs/promises'
import path from 'node:path'

const repoRoot = path.resolve(import.meta.dirname, '..')
const apiDir = path.resolve(
  process.env.OTTIMO_API_DIR ?? path.join(repoRoot, '..', 'ottimo-split', 'api'),
)
const apiSupabase = path.join(apiDir, 'supabase')
const appSupabase = path.join(repoRoot, 'supabase')
const syncedDirs = ['migrations', 'tests', 'templates']

for (const dir of syncedDirs) {
  const source = path.join(apiSupabase, dir)
  const target = path.join(appSupabase, dir)
  try {
    await stat(source)
  } catch {
    throw new Error(`Missing API Supabase directory: ${source}`)
  }
  await rm(target, { recursive: true, force: true })
  await mkdir(target, { recursive: true })
  await cp(source, target, { recursive: true })
  console.log(`Synced supabase/${dir} from @ottimo/api`)
}

// config.toml is local runtime configuration, not schema; warn if the copies
// drift so a local stack does not silently use different ports/settings.
try {
  const appConfig = readFileSync(path.join(appSupabase, 'config.toml'), 'utf8')
  const apiConfig = readFileSync(path.join(apiSupabase, 'config.toml'), 'utf8')
  if (appConfig !== apiConfig) {
    console.warn('warning: supabase/config.toml differs from the API repo; leaving the app local copy in place.')
  }
} catch {
  // No config.toml in one of the trees; not fatal for migrations/tests/templates.
}

console.log('Supabase mirror updated from @ottimo/api')