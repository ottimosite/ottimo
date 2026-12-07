import { describe, expect, it } from 'vitest'
import { SERVER_AUDIT_CONCURRENCY, serverChromiumLaunchArgs } from './site-audit-runner'

describe('server audit worker (free-plan 1024 MB)', () => {
  it('launches Chromium with low-memory flags and no graphics stack', () => {
    const args = serverChromiumLaunchArgs()
    expect(args).toContain('--disable-dev-shm-usage')
    expect(args).toContain('--disable-gpu')
    expect(args).toContain('--disable-webgl')
    expect(args).not.toContain('--use-gl=angle')
    expect(args).not.toContain('--use-angle=swiftshader')
    expect(args).not.toContain('--enable-unsafe-swiftshader')
  })

  it('audits one page at a time', () => {
    expect(SERVER_AUDIT_CONCURRENCY).toBe(1)
  })
})
