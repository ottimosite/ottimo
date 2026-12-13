/**
 * Prepare the split repositories for a Netlify build.
 *
 * Netlify checks out only this app repository. The app consumes the public
 * `@ottimo/contracts`, `@ottimo/engine`, `@ottimo/components`,
 * `@ottimo/admin-console` and `@ottimo/api`
 * packages from sibling checkouts, so a clean Netlify build has to fetch and
 * build them at the pinned revisions before the app build runs. These
 * repositories are public, so no repository token is required.
 *
 * Locally, the sibling checkouts already exist and this script is a no-op.
 * On Netlify it clones the pinned commits into a writable directory
 * (`/tmp/ottimo-split` by default) and repoints the app's `@ottimo/*`
 * symlinks at that checkout, because Netlify does not allow creating a
 * sibling directory beside `/opt/build/repo`.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, cpSync } from 'node:fs'
import path from 'node:path'

const repoRoot = path.resolve(import.meta.dirname, '..')
const isNetlify = process.env.NETLIFY === 'true'
const splitRoot = isNetlify
  ? process.env.OTTIMO_SPLIT_DIR ?? '/tmp/ottimo-split'
  : path.resolve(repoRoot, '..', 'ottimo-split')

if (!isNetlify) {
  console.log('Netlify build prep: skipped (local checkout).')
  process.exit(0)
}

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const git = process.platform === 'win32' && existsSync('C:/Program Files/Git/cmd/git.exe')
  ? 'C:/Program Files/Git/cmd/git.exe'
  : 'git'

console.log('Netlify build prep: cloning the public split repos without a token.')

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
  const shell = process.platform === 'win32' && command.endsWith('.cmd')
  execFileSync(command, args, { cwd, stdio: 'inherit', shell })
}

function ensureRepo(name, repo, sha) {
  const target = path.join(splitRoot, name)
  const gitDir = path.join(target, '.git')

  if (!existsSync(gitDir)) {
    mkdirSync(splitRoot, { recursive: true })
    const url = `https://github.com/${repo}.git`
    execFileSync(git, ['clone', '--quiet', url, target], { stdio: 'inherit' })
    run(target, git, ['checkout', '--quiet', sha])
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
    const hasLock = existsSync(path.join(dir, 'package-lock.json'))
    run(dir, npm, [hasLock ? 'ci' : 'install', '--no-audit', '--no-fund'])
  }
  run(dir, npm, ['run', buildScript])
}

function repointSharedPackages() {
  const modulesDir = path.join(repoRoot, 'node_modules', '@ottimo')
  for (const name of ['contracts', 'engine', 'components', 'admin-console']) {
    const target = path.join(splitRoot, name)
    if (!existsSync(target)) continue
    const link = path.join(modulesDir, name)
    rmSync(link, { recursive: true, force: true })
    try {
      symlinkSync(target, link, 'dir')
    } catch (error) {
      // Windows may refuse symlink creation without developer mode. Copy the
      // built package and its CSS entry instead; Netlify runs on Linux and
      // takes the symlink path.
      if (!['EPERM', 'EACCES', 'EXDEV'].includes(error.code)) throw error
      mkdirSync(link, { recursive: true })
      cpSync(path.join(target, 'package.json'), path.join(link, 'package.json'))
      cpSync(path.join(target, 'dist'), path.join(link, 'dist'), { recursive: true })
      const styles = path.join(target, 'src', 'styles')
      if (existsSync(styles)) {
        cpSync(styles, path.join(link, 'src', 'styles'), { recursive: true })
      }
    }
  }
}

mkdirSync(splitRoot, { recursive: true })

const shared = readRevisions(path.join(repoRoot, 'shared-rev.txt'))
const built = new Set()

for (const { name, sha } of shared) {
  const repo = {
    contracts: 'ottimosite/contracts',
    engine: 'ottimosite/engine',
    components: 'ottimosite/components',
    'admin-console': 'ottimosite/admin-console',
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
repointSharedPackages()
console.log(`Prepared @ottimo/api at ${apiSha.slice(0, 7)}`)
