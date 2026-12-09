import { describe, expect, it } from 'vitest'
import { DEFAULT_AUDIT_SAFETY_LIMITS, clampAuditLimits } from './audit-safety'

describe('audit safety controls', () => {
  it('clamps untrusted execution limits to server-safe bounds', () => {
    expect(clampAuditLimits({ maxPages: 999, maxConcurrency: 99, timeoutMs: 999999 }).maxPages).toBe(25)
    expect(clampAuditLimits({ maxPages: -2, maxConcurrency: 0, timeoutMs: 1 }).maxConcurrency).toBe(1)
    expect(DEFAULT_AUDIT_SAFETY_LIMITS.maxResources).toBe(500)
  })
})
