import { describe, expect, it } from 'vitest'
import { plainPageFailureMessage } from './page-failures'

describe('plainPageFailureMessage', () => {
  it('translates the raw closed-browser error into plain language', () => {
    const message = plainPageFailureMessage({
      code: 'browser_error',
      message: 'page.content: Target page, context or browser has been closed',
    })
    expect(message).toBe('The browser closed while loading this page.')
    expect(message).not.toMatch(/page\.content/i)
  })

  it('recognises the closed-browser message even under a different code', () => {
    expect(plainPageFailureMessage({
      code: 'audit_failed',
      message: 'page.content: Target page, context or browser has been closed',
    })).toBe('The browser closed while loading this page.')
  })

  it.each([
    ['timeout', 'This page took too long to load.'],
    ['security_blocked', 'This page couldn’t be audited for safety reasons.'],
    ['http_error', 'This page returned an error.'],
    ['navigation_failed', 'This page couldn’t be loaded.'],
    ['dns_failure', 'This page’s address couldn’t be found.'],
    ['invalid_url', 'This page’s address isn’t valid.'],
    ['response_too_large', 'This page is too large to audit.'],
    ['audit_failed', 'This page couldn’t be measured.'],
    ['something_new', 'This page couldn’t be measured.'],
  ] as const)('maps %s to plain language', (code, expected) => {
    expect(plainPageFailureMessage({ code, message: 'raw engine text' })).toBe(expected)
  })

  it('never returns raw engine jargon for any known code', () => {
    for (const code of ['timeout', 'security_blocked', 'http_error', 'navigation_failed', 'dns_failure', 'invalid_url', 'response_too_large', 'audit_failed', 'browser_error']) {
      const message = plainPageFailureMessage({ code, message: 'page.content: Target page, context or browser has been closed' })
      expect(message).not.toMatch(/page\.content|target page, context/i)
    }
  })
})
