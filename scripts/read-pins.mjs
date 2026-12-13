/**
 * Print the pinned revisions as key=value lines for the Quality Gate.
 *
 * The workflow reads api-rev.txt and shared-rev.txt so every sibling
 * checkout is pinned to the same commits as the Netlify prep script and the
 * API assembly check, instead of whatever the default branch happens to be.
 */
import { readFileSync } from 'node:fs'

const api = readFileSync('api-rev.txt', 'utf8').trim()
if (!/^[0-9a-f]{40}$/.test(api)) {
  throw new Error(`api-rev.txt must contain a full 40-character SHA, got: ${api}`)
}

const shared = {}
for (const line of readFileSync('shared-rev.txt', 'utf8').split('\n')) {
  const [name, sha] = line.trim().split(/\s+/)
  if (!name) continue
  if (!/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error(`Invalid shared revision line: ${line}`)
  }
  shared[name] = sha
}

for (const name of ['contracts', 'engine', 'components', 'admin-console']) {
  if (!shared[name]) throw new Error(`shared-rev.txt is missing ${name}`)
  console.log(`${name.replaceAll('-', '_')}=${shared[name]}`)
}
console.log(`api=${api}`)
