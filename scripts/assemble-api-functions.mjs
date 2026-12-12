/**
 * Assemble the Netlify functions for the single Ottimo site from @ottimo/api.
 *
 * The app repository is frontend-only. The API repository owns
 * `netlify/functions/**` and `src/services/**`; this script bundles each
 * function (and its server services) into `.netlify/functions` at build time.
 * The output is generated and gitignored.
 *
 * Usage:
 *   node scripts/assemble-api-functions.mjs
 *
 * Set OTTIMO_API_DIR to point at a checkout of @ottimo/api when the app and
 * API are not siblings. Deployment should pin that path to a specific API
 * commit, not a moving branch.
 */
import { build } from 'esbuild'
import { mkdir, readdir, rm } from 'node:fs/promises'
import path from 'node:path'

const repoRoot = path.resolve(import.meta.dirname, '..')
const apiDir = path.resolve(
  process.env.OTTIMO_API_DIR ?? path.join(repoRoot, '..', 'ottimo-split', 'api'),
)
const sourceDir = path.join(apiDir, 'netlify', 'functions')
const targetDir = path.join(repoRoot, '.netlify', 'functions')

const entries = (await readdir(sourceDir)).filter((file) => /\.mts?$/.test(file))
if (entries.length === 0) {
  throw new Error(`No API functions found in ${sourceDir}. Set OTTIMO_API_DIR or check the API checkout.`)
}

await rm(targetDir, { recursive: true, force: true })
await mkdir(targetDir, { recursive: true })

await Promise.all(
  entries.map((file) =>
    build({
      entryPoints: [path.join(sourceDir, file)],
      outfile: path.join(targetDir, file.replace(/\.mts?$/, '.mjs')),
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node24',
      external: ['playwright', '@sparticuz/chromium'],
      logLevel: 'warning',
    }),
  ),
)

console.log(`Assembled ${entries.length} API functions into .netlify/functions`)