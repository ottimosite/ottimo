import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Guards the audit worker's Netlify function config. The site is on the
 * Netlify free plan, where configuring function memory needs a Pro plan:
 * deploy 6b172861 failed on `memory = 2048` with "Configuring function
 * memory requires a Pro plan or higher". The worker therefore runs on the
  * 1024 MB default and must stay light — see the low-memory Chromium launch
  * in the API repo's `src/services/site-audit-runner.ts`.
 */
function functionSection(config: string, name: string): Record<string, string> | undefined {
  const lines = config.split('\n')
  const header = `[functions."${name}"]`
  const start = lines.findIndex(line => line.trim() === header)
  if (start === -1) return undefined
  const values: Record<string, string> = {}
  for (const line of lines.slice(start + 1)) {
    const trimmed = line.trim()
    if (trimmed.startsWith('[')) break
    const match = /^([a-z_]+)\s*=\s*(.+)$/.exec(trimmed)
    if (match) values[match[1]] = match[2].trim()
  }
  return values
}

describe('netlify function config', () => {
  it('gives the audit worker time for Chromium without a plan-gated memory setting', () => {
    const config = readFileSync(join(__dirname, '..', 'netlify.toml'), 'utf-8')
    const worker = functionSection(config, 'audit-site-background')
    expect(worker).toBeDefined()
    expect(worker?.memory).toBeUndefined()
    expect(Number(worker?.timeout)).toBeGreaterThanOrEqual(300)
  })

  it('does not carry config for a function that does not exist', () => {
    const config = readFileSync(join(__dirname, '..', 'netlify.toml'), 'utf-8')
    expect(functionSection(config, 'audit-site')).toBeUndefined()
  })
})
