import { describe, expect, it } from 'vitest'
import { calculateHealth } from './scoring'
import type { AuditReport, PageSnapshot } from './types'

const report = (checks: AuditReport['checks'], findings: AuditReport['findings'] = [], pageUrl?: string): AuditReport => ({
  engineVersion: 'test',
  run: { id: '1', status: 'completed', startedAt: '', completedAt: '', durationMs: 1 },
  evidence: [],
  measurements: [],
  checks,
  findings,
  ...(pageUrl ? { page: { finalUrl: pageUrl } as PageSnapshot } : {}),
})

describe('calculateHealth', () => {
  it('calculates category and overall scores from measured checks', () => {
    const result = calculateHealth([report([
      { id: '1', category: 'seo', criterion: 'title', status: 'pass', message: '', evidenceIds: ['a'] },
      { id: '2', category: 'seo', criterion: 'meta', status: 'fail', message: '', evidenceIds: ['b'] },
    ], [{
      id: 'f', category: 'seo', severity: 'high', title: 'Missing metadata', summary: '', impact: '', recommendation: '', scope: 'page', evidenceIds: ['b'],
    }])])
    expect(result.categoryScores.find(item => item.category === 'seo')?.score).toBe(63)
    expect(result.score).toBe(63)
    expect(result.failed).toBe(1)
    expect(result.measuredCategories).toEqual(['seo'])
  })

  it('does not score unavailable categories', () => {
    const result = calculateHealth([report([
      { id: '1', category: 'technical', criterion: 'status', status: 'unavailable', message: '', evidenceIds: [] },
      { id: '2', category: 'seo', criterion: 'title', status: 'pass', message: '', evidenceIds: ['a'] },
      { id: '3', category: 'seo', criterion: 'meta', status: 'pass', message: '', evidenceIds: ['b'] },
    ])])
    expect(result.score).toBe(100)
    expect(result.excludedCategories).toContain('technical')
    expect(result.unavailable).toBe(1)
  })

  it('refuses to produce a score with insufficient measured evidence', () => {
    const result = calculateHealth([report([
      { id: '1', category: 'seo', criterion: 'title', status: 'pass', message: '', evidenceIds: ['a'] },
    ])])
    expect(result.score).toBeUndefined()
    expect(result.status).toBe('not-measured')
  })

  it('counts the entry page checks double (Batch B: homepage weighs more)', () => {
    const failing = { id: '2', category: 'seo' as const, criterion: 'meta', status: 'fail' as const, message: '', evidenceIds: ['b'] }
    const finding = {
      id: 'f', category: 'seo' as const, severity: 'high' as const, title: 'Missing metadata', summary: '', impact: '', recommendation: '', scope: 'page' as const, evidenceIds: ['b'],
    }
    // Entry page fails (25 points), other page passes (100): flat average
    // would be 63, doubled entry page gives (25*2 + 100) / 3 = 50.
    const result = calculateHealth([
      report([failing], [finding], 'https://example.com'),
      report([{ id: '1', category: 'seo', criterion: 'title', status: 'pass', message: '', evidenceIds: ['a'] }], [], 'https://example.com/about'),
    ], 'https://example.com')
    expect(result.score).toBe(50)
    expect(result.methodology).toContain("The entry page's checks count double.")
    // Counts stay plain counts — only the score is weighted.
    expect(result.passed).toBe(1)
    expect(result.failed).toBe(1)
    expect(result.checks).toBe(2)
  })

  it('applies no weighting when the entry URL matches no report', () => {
    const failing = { id: '2', category: 'seo' as const, criterion: 'meta', status: 'fail' as const, message: '', evidenceIds: ['b'] }
    const finding = {
      id: 'f', category: 'seo' as const, severity: 'high' as const, title: 'Missing metadata', summary: '', impact: '', recommendation: '', scope: 'page' as const, evidenceIds: ['b'],
    }
    const result = calculateHealth([
      report([failing], [finding], 'https://example.com/about'),
      report([{ id: '1', category: 'seo', criterion: 'title', status: 'pass', message: '', evidenceIds: ['a'] }], [], 'https://example.com/contact'),
    ], 'https://example.com')
    expect(result.score).toBe(63)
    expect(result.methodology).not.toContain('count double')
  })
})
