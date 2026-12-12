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
import { readFileSync } from 'node:fs'
import { mkdir, readdir, rm } from 'node:fs/promises'
import path from 'node:path'

const repoRoot = path.resolve(import.meta.dirname, '..')
const splitRoot = process.env.NETLIFY === 'true'
  ? process.env.OTTIMO_SPLIT_DIR ?? '/tmp/ottimo-split'
  : path.join(repoRoot, '..', 'ottimo-split')
const apiDir = path.resolve(
  process.env.OTTIMO_API_DIR ?? path.join(splitRoot, 'api'),
)
const pinnedRev = readFileSync(path.join(repoRoot, 'api-rev.txt'), 'utf8').trim()
function readGitHead(repoDir) {
  const headPath = path.join(repoDir, '.git', 'HEAD')
  let head
  try {
    head = readFileSync(headPath, 'utf8').trim()
  } catch {
    throw new Error(`${repoDir} is not a git checkout (missing .git/HEAD). Point OTTIMO_API_DIR at a git checkout of @ottimo/api.`)
  }
  if (!head.startsWith('ref:')) return head
  const ref = head.replace(/^ref:\s*/, '')
  try {
    return readFileSync(path.join(repoDir, '.git', ref), 'utf8').trim()
  } catch {
    const packed = path.join(repoDir, '.git', 'packed-refs')
    try {
      const line = readFileSync(packed, 'utf8')
        .split('\n')
        .find((entry) => entry.trim().endsWith(` ${ref}`))
      if (line) return line.trim().split(/\s+/)[0]
    } catch {
      // Fall through to the error below.
    }
    throw new Error(`Could not resolve ${ref} in ${repoDir}.`)
  }
}
const apiHead = readGitHead(apiDir)
if (apiHead !== pinnedRev) {
  throw new Error(
    `API revision mismatch: app pins ${pinnedRev}, but ${apiDir} is at ${apiHead}.\n` +
      `Check out the pinned commit, set OTTIMO_API_DIR to that checkout, or update api-rev.txt intentionally.`,
  )
}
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