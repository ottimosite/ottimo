import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Guards the audit worker's Netlify function config. The 21:05 retest
 * crashed the worker with ERR_INSUFFICIENT_RESOURCES because the memory
 * setting was attached to [functions."audit-site"] — a function that does
 * not exist — so the real background function ran on the 1024 MB default.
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
  it('gives the audit worker enough memory and time for Chromium', () => {
    const config = readFileSync(join(__dirname, '..', 'netlify.toml'), 'utf-8')
    const worker = functionSection(config, 'audit-site-background')
    expect(worker).toBeDefined()
    expect(Number(worker?.memory)).toBe(2048)
    expect(Number(worker?.timeout)).toBeGreaterThanOrEqual(300)
  })

  it('does not carry config for a function that does not exist', () => {
    const config = readFileSync(join(__dirname, '..', 'netlify.toml'), 'utf-8')
    expect(functionSection(config, 'audit-site')).toBeUndefined()
  })
})
