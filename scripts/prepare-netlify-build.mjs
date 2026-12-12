/**
 * Prepare the split repositories for a Netlify build.
 *
 * Netlify checks out only this app repository. The app consumes private
 * `@ottimo/contracts`, `@ottimo/engine`, `@ottimo/components` and `@ottimo/api`
 * packages from sibling checkouts, so a clean Netlify build has to fetch and
 * build them at the pinned revisions before the app build runs.
 *
 * Locally, the sibling checkouts already exist and this script is a no-op.
 * On Netlify it clones the pinned commits into `../ottimo-split` (the same
 * path the `file:` dependencies in package.json point at), builds the shared
 * packages, and installs the API dependencies needed by the function bundler.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const repoRoot = path.resolve(import.meta.dirname, '..')
const splitRoot = path.resolve(repoRoot, '..', 'ottimo-split')
const isNetlify = process.env.NETLIFY === 'true'

if (!isNetlify) {
  console.log('Netlify build prep: skipped (local checkout).')
  process.exit(0)
}

const token = process.env.API_REPO_TOKEN
if (!token) {
  throw new Error(
    'Netlify build needs API_REPO_TOKEN with read access to ottimosite/api, ' +
      'ottimosite/contracts, ottimosite/engine and ottimosite/components.',
  )
}

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const git = process.platform === 'win32' && existsSync('C:/Program Files/Git/cmd/git.exe')
  ? 'C:/Program Files/Git/cmd/git.exe'
  : 'git'

function readRevisions(file) {
  return readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const [name, sha] = line.split(/\s+/)
      if (!name || !/^[0-9a-f]{40}$/.test(sha)) {
        throw new Error(`Invalid revision line in ${file}: ${line}`)
      }
      return { name, sha }
    })
}

function gitOutput(cwd, args) {
  return execFileSync(git, args, { cwd, encoding: 'utf8' }).trim()
}

function run(cwd, command, args) {
  execFileSync(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' })
}

function ensureRepo(name, repo, sha) {
  const target = path.join(splitRoot, name)
  const gitDir = path.join(target, '.git')

  if (!existsSync(gitDir)) {
    mkdirSync(splitRoot, { recursive: true })
    const url = `https://x-access-token:${encodeURIComponent(token)}@github.com/${repo}.git`
    execFileSync(git, ['clone', '--quiet', url, target], { stdio: 'inherit' })
  } else {
    const current = gitOutput(target, ['rev-parse', 'HEAD'])
    if (current !== sha) {
      run(target, git, ['fetch', '--quiet', '--all', '--prune'])
      run(target, git, ['reset', '--hard', sha])
      run(target, git, ['clean', '-fdx'])
    }
  }

  const actual = gitOutput(target, ['rev-parse', 'HEAD'])
  if (actual !== sha) {
    throw new Error(`${name} is at ${actual}, expected pinned ${sha}`)
  }
  return target
}

function installAndBuild(dir, buildScript = 'build') {
  if (!existsSync(path.join(dir, 'node_modules'))) {
    run(dir, npm, ['ci', '--no-audit', '--no-fund'])
  }
  run(dir, npm, ['run', buildScript])
}

mkdirSync(splitRoot, { recursive: true })

const shared = readRevisions(path.join(repoRoot, 'shared-rev.txt'))
const built = new Set()

for (const { name, sha } of shared) {
  const repo = {
    contracts: 'ottimosite/contracts',
    engine: 'ottimosite/engine',
    components: 'ottimosite/components',
  }[name]
  if (!repo) throw new Error(`Unknown shared repo ${name} in shared-rev.txt`)

  const dir = ensureRepo(name, repo, sha)
  const dist = path.join(dir, 'dist', 'index.js')
  if (existsSync(dist) && built.has(name)) continue

  installAndBuild(dir)
  built.add(name)
  console.log(`Prepared @ottimo/${name} at ${sha.slice(0, 7)}`)
}

const apiSha = readFileSync(path.join(repoRoot, 'api-rev.txt'), 'utf8').trim()
if (!/^[0-9a-f]{40}$/.test(apiSha)) throw new Error('api-rev.txt must contain a full 40-character SHA')
const apiDir = ensureRepo('api', 'ottimosite/api', apiSha)
if (!existsSync(path.join(apiDir, 'node_modules'))) {
  run(apiDir, npm, ['ci', '--no-audit', '--no-fund'])
}
console.log(`Prepared @ottimo/api at ${apiSha.slice(0, 7)}`)
