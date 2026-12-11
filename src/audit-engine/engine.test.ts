import { describe, expect, it } from 'vitest'
import { AuditEngine } from './engine'
import type { PageSnapshot } from './types'
import type { PageCollector } from './collector'
import { AuditSecurityError } from './security'

const snapshot: PageSnapshot = {
  requestedUrl: 'https://example.test',
  finalUrl: 'https://example.test',
  status: 200,
  statusText: 'OK',
  contentType: 'text/html',
  redirectChain: ['https://example.test'],
  html: '<html lang="en"><head><title>Example</title></head><body></body></html>',
  title: 'Example',
  language: 'en',
  secureContext: true,
  timing: { ttfbMs: 90 },
  resources: [],
  requestFailures: [],
  accessibility: { violations: [] },
}

describe('AuditEngine', () => {
  it('returns a completed report from a collector', async () => {
    const collector: PageCollector = { collect: async () => snapshot }
    const report = await new AuditEngine(collector).audit({ url: snapshot.requestedUrl })
    expect(report.run.status).toBe('completed')
    expect(report.page?.finalUrl).toBe(snapshot.finalUrl)
  })

  it('returns a structured failed report when collection fails', async () => {
    const collector: PageCollector = { collect: async () => { throw new Error('navigation timeout') } }
    const report = await new AuditEngine(collector).audit({ url: snapshot.requestedUrl })
    expect(report.run.status).toBe('failed')
    expect(report.error?.code).toBe('timeout')
    expect(report.page).toBeUndefined()
  })
})

describe('AuditEngine error codes (L3)', () => {
  const failing = (error: Error): PageCollector => ({ collect: async () => { throw error } })

  it('produces dns_failure for an unresolvable hostname from the guard', async () => {
    const report = await new AuditEngine(failing(new AuditSecurityError('The audit target hostname could not be resolved.', 'dns_failure'))).audit({ url: snapshot.requestedUrl })
    expect(report.error?.code).toBe('dns_failure')
    expect(report.diagnostics?.stage).toBe('dns')
    expect(report.diagnostics?.retryable).toBe(true)
  })

  it('produces dns_failure for a browser DNS failure', async () => {
    const report = await new AuditEngine(failing(new Error('page.goto: net::ERR_NAME_NOT_RESOLVED at https://example.test/'))).audit({ url: snapshot.requestedUrl })
    expect(report.error?.code).toBe('dns_failure')
  })

  it('produces invalid_url for a target that is not a valid URL', async () => {
    const report = await new AuditEngine(failing(new AuditSecurityError('The audit target is not a valid URL.', 'invalid_url'))).audit({ url: 'not a url' })
    expect(report.error?.code).toBe('invalid_url')
    expect(report.diagnostics?.retryable).toBe(false)
  })

  it('produces response_too_large for the collector size limit', async () => {
    const report = await new AuditEngine(failing(new Error('The target HTML exceeds the collection limit.'))).audit({ url: snapshot.requestedUrl })
    expect(report.error?.code).toBe('response_too_large')
    expect(report.diagnostics?.stage).toBe('collection')
  })

  it('keeps genuine guard rejections as security_blocked', async () => {
    const report = await new AuditEngine(failing(new AuditSecurityError('Internal audit targets are not permitted.'))).audit({ url: snapshot.requestedUrl })
    expect(report.error?.code).toBe('security_blocked')
    expect(report.diagnostics?.retryable).toBe(false)
  })
})
