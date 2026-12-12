import { describe, expect, it } from 'vitest'
import { auditCoverage } from './audit-coverage'
import type { Audit } from '@ottimo/contracts'

function audit(overrides: Partial<Audit> = {}): Audit {
  return {
    id: 'audit-1',
    websiteId: 'website-1',
    url: 'https://example.com',
    createdAt: '2026-12-09T10:00:00.000Z',
    durationMs: 1000,
    scores: [],
    issues: [],
    ...overrides,
  }
}

function measuredPages(count: number) {
  return Array.from({ length: count }, (_, i) => ({ archetype: 'page', url: `https://example.com/p${i}` }))
}

describe('auditCoverage', () => {
  it('reports no caveat for a complete audit', () => {
    const result = auditCoverage(audit({ healthModel: { pages: measuredPages(10) } as Audit['healthModel'] }))
    expect(result).toMatchObject({ measuredPageCount: 10, failedPageCount: 0, truncated: false, coverageTotal: 10, coverageNote: null })
  })

  it('states the measured fraction for a partial audit', () => {
    const result = auditCoverage(audit({
      partial: true,
      failedPages: [{ url: 'https://example.com/work', code: 'browser_error', message: 'closed' }],
      healthModel: { pages: measuredPages(9) } as Audit['healthModel'],
    }))
    expect(result.coverageNote).toBe('Based on 9 of 10 pages — 1 page couldn’t be measured.')
    expect(result.coverageTotal).toBe(10)
  })

  it('states the crawl limit for a truncated audit', () => {
    const result = auditCoverage(audit({
      truncated: true,
      stats: { source: 'live', discovery: { discoveredPageCount: 15 } } as Audit['stats'],
      healthModel: { pages: measuredPages(10) } as Audit['healthModel'],
    }))
    expect(result.truncated).toBe(true)
    expect(result.coverageNote).toBe('Based on 10 of 15 pages — the crawl stopped at the page limit, so 5 pages weren’t measured.')
  })

  it('does not claim truncation when the discovered total equals the measured count', () => {
    // L4: a stored truncated flag on its own is not evidence — the
    // display only claims the crawl stopped at the page limit when
    // more pages were discovered than measured. A run whose every
    // measurable page was measured (robots-excluded pages are not in
    // the discovered total) shows no limit caveat.
    const result = auditCoverage(audit({
      truncated: true,
      stats: { source: 'live', discovery: { discoveredPageCount: 3 } } as Audit['stats'],
      healthModel: { pages: measuredPages(3) } as Audit['healthModel'],
    }))
    expect(result.truncated).toBe(false)
    expect(result.coverageTotal).toBe(3)
    expect(result.coverageNote).toBe(null)
  })

  it('combines truncation and partial failure in one caveat', () => {
    const result = auditCoverage(audit({
      partial: true,
      truncated: true,
      failedPages: [{ url: 'https://example.com/work', code: 'browser_error', message: 'closed' }],
      stats: { source: 'live', discovery: { discoveredPageCount: 15 } } as Audit['stats'],
      healthModel: { pages: measuredPages(9) } as Audit['healthModel'],
    }))
    expect(result.coverageNote).toBe('Based on 9 of 15 pages — 1 page couldn’t be measured, and the crawl stopped at the page limit.')
  })
})
