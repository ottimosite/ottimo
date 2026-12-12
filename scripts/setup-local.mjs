/**
 * Write a local-only `.env` from the running local Supabase stack.
 *
 * Usage (from the repository root, after the stack is running):
 *   npm run setup:local
 *
 * The script checks its prerequisites (Docker running, Supabase CLI
 * installed, local stack up), reads `supabase status`, and writes the
 * local values into `.env`. It only ever writes localhost values — a
 * non-localhost API URL is refused, so this script can never point the
 * app at the hosted project. Existing `.env` content is preserved; only
 * the five managed keys are written, and an existing worker secret is
 * kept rather than regenerated.
 *
 * Run it again after `supabase stop` / `supabase start` if the local
 * keys ever change; the stack is disposable, so the values are too.
 */
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ENV_PATH = path.join(REPO_ROOT, '.env')
const API_DIR = path.resolve(
  process.env.OTTIMO_API_DIR ?? path.join(REPO_ROOT, '..', 'ottimo-split', 'api'),
)
const SUPABASE_PROJECT_DIR = API_DIR

const LOCAL_API_URL = 'http://127.0.0.1:54321'
const APP_URL = 'http://127.0.0.1:5173'
const STUDIO_URL = 'http://127.0.0.1:54323'
const MAILPIT_URL = 'http://127.0.0.1:54324'

/** Keys this script owns in `.env`, in file order. */
const MANAGED_KEYS = [
  'SUPABASE_URL',
  'SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_SECRET_KEY',
  'OTTIMO_AUDIT_WORKER_SECRET',
  'VITE_AUTH_REQUIRED',
]

/**
 * Parse `supabase status` output into the values `.env` needs.
 * Accepts the JSON form (`supabase status -o json`) and both plain-text
 * forms: the old labelled lines ("API URL:", "anon key:",
 * "service_role key:") and the current boxed tables ("Project URL │",
 * "Publishable │", "Secret │"). The boxed form's Publishable value is
 * the anon key and its Secret value is the service-role key.
 * Throws when a value is missing.
 */
export function parseSupabaseStatus(output) {
  const trimmed = output.trim()
  let apiUrl
  let anonKey
  let serviceRoleKey

  if (trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed)
    apiUrl = parsed.API_URL ?? parsed.apiUrl ?? parsed.api_url
    anonKey = parsed.ANON_KEY ?? parsed.anonKey ?? parsed.anon_key
    serviceRoleKey = parsed.SERVICE_ROLE_KEY ?? parsed.serviceRoleKey ?? parsed.service_role_key
  } else {
    // Old labelled lines first, then the current boxed-table rows.
    apiUrl =
      trimmed.match(/^\s*API URL:\s*(\S+)\s*$/im)?.[1] ??
      trimmed.match(/^\s*│\s*Project URL\s*│\s*(\S+)/im)?.[1]
    anonKey =
      trimmed.match(/^\s*anon key:\s*(\S+)\s*$/im)?.[1] ??
      trimmed.match(/^\s*│\s*Publishable\s*│\s*(\S+)/im)?.[1]
    serviceRoleKey =
      trimmed.match(/^\s*service_role key:\s*(\S+)\s*$/im)?.[1] ??
      trimmed.match(/^\s*│\s*Secret\s*│\s*(\S+)/im)?.[1]
  }

  const missing = []
  if (!apiUrl) missing.push('API URL')
  if (!anonKey) missing.push('anon key')
  if (!serviceRoleKey) missing.push('service_role key')
  if (missing.length > 0) {
    throw new Error(`Could not read ${missing.join(', ')} from 'supabase status' output.`)
  }
  return { apiUrl, anonKey, serviceRoleKey }
}

/** The local API URL must be a localhost URL — never a hosted project. */
export function assertLocalApiUrl(apiUrl) {
  let parsed
  try {
    parsed = new URL(apiUrl)
  } catch {
    throw new Error(`Local Supabase API URL is not a valid URL: ${apiUrl}`)
  }
  if (parsed.protocol !== 'http:' || (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost')) {
    throw new Error(
      `Refusing to write a non-local Supabase URL into .env: ${apiUrl}. ` +
        'This script is for the local stack only — check that the local stack is the one running.',
    )
  }
  return apiUrl
}

export function generateWorkerSecret() {
  return randomBytes(32).toString('hex')
}

function envLine(key, value) {
  return `${key}=${value}`
}

/**
 * Upsert the managed keys into existing `.env` content, preserving every
 * other line (comments, blank lines, unmanaged keys) in place. An existing
 * non-empty worker secret is kept; the other managed keys are always set
 * to the given values. Returns the new file content.
 */
export function buildEnvContent(existingContent, values) {
  const lines = existingContent ? existingContent.replace(/\r\n/g, '\n').split('\n') : []
  // Drop a trailing empty line produced by the final newline, so the file
  // is rebuilt with exactly one trailing newline.
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()

  const wanted = { ...values }
  if (wanted.OTTIMO_AUDIT_WORKER_SECRET === undefined) delete wanted.OTTIMO_AUDIT_WORKER_SECRET

  const seen = new Set()
  const out = []
  for (const line of lines) {
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/)
    if (match && MANAGED_KEYS.includes(match[1]) && Object.hasOwn(wanted, match[1])) {
      // Keep an existing worker secret instead of regenerating it.
      if (match[1] === 'OTTIMO_AUDIT_WORKER_SECRET' && match[2].trim() !== '') {
        out.push(line)
      } else {
        out.push(envLine(match[1], wanted[match[1]]))
      }
      seen.add(match[1])
    } else {
      out.push(line)
    }
  }
  for (const key of MANAGED_KEYS) {
    if (Object.hasOwn(wanted, key) && !seen.has(key)) out.push(envLine(key, wanted[key]))
  }
  return out.join('\n') + '\n'
}

function run(command, args, { allowFailure = false } = {}) {
  const result = spawnSync(command, args, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  })
  if (result.error) throw result.error
  if (!allowFailure && result.status !== 0) {
    throw new Error(`'${command} ${args.join(' ')}' failed${result.stderr ? `: ${result.stderr.trim()}` : '.'}`)
  }
  return result
}

function checkPrerequisites() {
  // Docker must be running: the local stack is containers.
  try {
    const info = run('docker', ['info'], { allowFailure: true })
    if (info.status !== 0) throw new Error('docker info failed')
  } catch {
    throw new Error(
      'Docker does not appear to be running. Start Docker Desktop (on Windows it needs its WSL2 backend) and try again.',
    )
  }
  // The CLI is a devDependency, so npx resolves the pinned local install
  // instead of downloading one. --no-install refuses to fetch.
  const version = run('npx', ['--no-install', 'supabase', '--version'], { allowFailure: true })
  if (version.status !== 0) {
    throw new Error(
      "The Supabase CLI is not installed. Run 'npm install' from the repository root, then try again.",
    )
  }
}

function readLocalStatus() {
  const result = run('npx', ['--no-install', 'supabase', '--workdir', SUPABASE_PROJECT_DIR, 'status'], {
      allowFailure: true,
    })
    if (result.status !== 0) {
      throw new Error(
        "The local Supabase stack is not running ('supabase status' failed). " +
          `Start it with 'npm run supabase -- start' against ${SUPABASE_PROJECT_DIR} — the first start downloads the container images and takes about 15–20 minutes — then run 'npm run setup:local' again.`,
      )
    }
    return parseSupabaseStatus(result.stdout)
}

function main() {
  if (!existsSync(path.join(SUPABASE_PROJECT_DIR, 'supabase', 'config.toml'))) {
    throw new Error(
      `Could not find a Supabase project at ${path.join(SUPABASE_PROJECT_DIR, 'supabase')}. ` +
        'Check out the @ottimo/api repo, or point OTTIMO_API_DIR at it.',
    )
  }
  checkPrerequisites()
  const status = readLocalStatus()
  assertLocalApiUrl(status.apiUrl)

  const existing = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, 'utf8') : ''
  const values = {
    SUPABASE_URL: status.apiUrl || LOCAL_API_URL,
    SUPABASE_PUBLISHABLE_KEY: status.anonKey,
    SUPABASE_SECRET_KEY: status.serviceRoleKey,
    OTTIMO_AUDIT_WORKER_SECRET: generateWorkerSecret(),
    VITE_AUTH_REQUIRED: 'true',
  }
  const content = buildEnvContent(existing, values)
  writeFileSync(ENV_PATH, content, 'utf8')

  console.log(`Wrote local values to ${ENV_PATH} (VITE_AUTH_REQUIRED=true, so the next 'npm run dev' signs in for real instead of demo mode).`)
  console.log(`App:      ${APP_URL}`)
  console.log(`Studio:   ${STUDIO_URL}`)
  console.log(`Mailpit:  ${MAILPIT_URL} (sign-up mail lands here)`)
  console.log(`Next: run 'npm run dev', then sign up in the app and open the link from Mailpit.`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main()
  } catch (error) {
    console.error(`setup:local failed: ${error instanceof Error ? error.message : 'unknown error'}`)
    process.exit(1)
  }
}
