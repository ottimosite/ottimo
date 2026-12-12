/**
 * Run Supabase CLI commands against the API repo's Supabase project.
 *
 * The API repo owns the local schema/config/migrations/tests. This wrapper
 * keeps the app checkout free of a duplicate `supabase/` directory while
 * letting every npm script and docs command use the canonical project.
 *
 * Usage:
 *   npm run supabase -- start
 *   npm run supabase -- status
 *   npm run supabase -- db reset
 *   npm run supabase -- test db
 *
 * Override the API checkout with OTTIMO_API_DIR when the repos are not
 * siblings.
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'

const repoRoot = path.resolve(import.meta.dirname, '..')
const apiDir = path.resolve(
  process.env.OTTIMO_API_DIR ?? path.join(repoRoot, '..', 'ottimo-split', 'api'),
)
const projectDir = apiDir
const npxCommand = process.platform === 'win32' ? 'npx.cmd' : 'npx'

const result = spawnSync(
  npxCommand,
  ['--no-install', 'supabase', '--workdir', projectDir, ...process.argv.slice(2)],
  { stdio: 'inherit', shell: process.platform === 'win32' },
)

if (result.error) throw result.error
process.exit(result.status ?? 1)