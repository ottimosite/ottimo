import { describe, expect, it } from 'vitest'
import { verifyActions } from './verification'
import type { Audit, AuditIssue, OptimizationAction, WebsiteHealthModel } from '../types/domain'

const healthModel = (urls: string[]): WebsiteHealthModel => ({
  version: '1',
  generatedAt: '2026-09-19T10:00:00Z',
  websiteUrl: 'https://example.com',
  pages: urls.map(url => ({ url, archetype: 'page', observations: [], issueIds: [], actionIds: [] })),
  journeys: [],
  observations: [],
  issueCount: 0,
  actionCount: 0,
  categoryCoverage: {
    performance: 'measured',
    accessibility: 'measured',
    seo: 'measured',
    usability: 'measured',
    technical: 'measured',
    ai: 'measured',
  },
  siteIntelligence: {
    performance: { pagesMeasured: urls.length },
    search: {
      pagesMeasured: urls.length,
      titleCoverage: 0,
      metaDescriptionCoverage: 0,
      canonicalCoverage: 0,
      openGraphCoverage: 0,
      twitterCardCoverage: 0,
      structuredDataPages: 0,
      pagesWithMultipleH1: 0,
      indexabilityObserved: 'unavailable',
    },
    technology: { signals: [], categories: [] },
    social: { profileCount: 0, shareMetadataPages: 0, socialScriptPages: 0, profiles: [] },
  },
})

const action = (overrides: Partial<OptimizationAction> = {}): OptimizationAction => ({
  id: 'action-1',
  issueId: 'issue-1',
  fingerprint: 'seo|missing title|add a title',
  title: 'Missing title',
  category: 'seo',
  severity: 'high',
  impact: 'high',
  confidence: 'high',
  effort: 'low',
  priorityScore: 80,
  status: 'open',
  lifecycleStatus: 'planned',
  affectedPages: ['https://example.com/'],
  affectedResources: [],
  evidenceCount: 1,
  dependencies: [],
  implementationSteps: [],
  verification: [],
  priority: { impact: 80, severity: 80, confidence: 1, effort: 1, evidence: 2, score: 80 },
  expectedOutcome: 'Better discoverability',
  ...overrides,
})

const issue = (overrides: Partial<AuditIssue> = {}): AuditIssue => ({
  id: 'issue-1',
  category: 'seo',
  severity: 'high',
  title: 'Missing title',
  summary: 'x',
  impact: 'x',
  solution: 'Add a title',
  effort: 'low',
  priority: 80,
  status: 'open',
  fingerprint: 'seo|missing title|add a title',
  affectedPages: ['https://example.com/'],
  ...overrides,
})

const audit = (
  id: string,
  options: {
    issues?: AuditIssue[]
    actions?: OptimizationAction[]
    healthModel?: WebsiteHealthModel
    failedPages?: Audit['failedPages']
  },
): Audit => ({
  id,
  websiteId: 'site',
  url: 'https://example.com',
  createdAt: '2026-09-19T10:00:00Z',
  durationMs: 100,
  scores: [],
  issues: options.issues ?? [],
  actions: options.actions ?? [],
  healthModel: options.healthModel,
  failedPages: options.failedPages,
})

describe('action verification', () => {
  it('verifies an action when its finding disappears and every affected page was measured', () => {
    const previous = audit('old', { issues: [issue()], actions: [action()] })
    const current = audit('new', { healthModel: healthModel(['https://example.com/']) })

    const [result] = verifyActions(previous, current)

    expect(result.status).toBe('verified')
    expect(result.evidence).toContain('every affected page was successfully measured')
  })

  it('fails an action when its finding is still present in the re-audit', () => {
    const previous = audit('old', { issues: [issue()], actions: [action()] })
    const current = audit('new', {
      issues: [issue()],
      healthModel: healthModel(['https://example.com/']),
    })

    expect(verifyActions(previous, current)[0].status).toBe('failed')
  })

  it('does not verify when an affected page was not crawled in the re-audit', () => {
    const previous = audit('old', { issues: [issue()], actions: [action()] })
    // The re-audit measured a different page; the affected page was never
    // crawled (e.g. beyond the crawl cap), so absence proves nothing.
    const current = audit('new', { healthModel: healthModel(['https://example.com/other']) })

    const [result] = verifyActions(previous, current)

    expect(result.status).toBe('inconclusive')
    expect(result.evidence).toContain('not detected in this audit')
    expect(result.evidence).toContain('not successfully measured')
  })

  it('does not verify when an affected page failed in the re-audit', () => {
    const previous = audit('old', { issues: [issue()], actions: [action()] })
    const current = audit('new', {
      healthModel: healthModel([]),
      failedPages: [{ url: 'https://example.com/', code: 'audit_failed', message: 'The page audit could not be completed.' }],
    })

    const [result] = verifyActions(previous, current)

    expect(result.status).toBe('inconclusive')
    expect(result.evidence).toContain('not detected in this audit')
    expect(result.evidence).toContain('1 failed to load')
  })

  it('fails an action when the finding changed shape but the title is still present', () => {
    const previous = audit('old', { issues: [issue()], actions: [action()] })
    const current = audit('new', {
      issues: [issue({ id: 'issue-2', solution: 'Rewrite the title', fingerprint: 'seo|missing title|rewrite the title' })],
      healthModel: healthModel(['https://example.com/']),
    })

    expect(verifyActions(previous, current)[0].status).toBe('failed')
  })

  it('matches an action with no issueId by fingerprint when its finding is still present', () => {
    const previous = audit('old', {
      issues: [issue()],
      actions: [action({ issueId: '', fingerprint: 'seo|missing title|add a title' })],
    })
    const current = audit('new', {
      issues: [issue()],
      healthModel: healthModel(['https://example.com/']),
    })

    expect(verifyActions(previous, current)[0].status).toBe('failed')
  })

  it('does not match an action with no issueId against the action id (fingerprint bug)', () => {
    // Regression test for #353: the old code compared the action's own id
    // against the current finding fingerprints. Here the action id happens
    // to equal an unrelated finding's fingerprint while the action's own
    // finding is gone — that must verify, not fail.
    const previous = audit('old', {
      issues: [issue()],
      actions: [action({ id: 'action-9', issueId: '', fingerprint: 'seo|missing title|add a title' })],
    })
    const current = audit('new', {
      issues: [issue({ id: 'issue-9', title: 'Something else', fingerprint: 'action-9', affectedPages: ['https://example.com/other'] })],
      healthModel: healthModel(['https://example.com/']),
    })

    const [result] = verifyActions(previous, current)

    expect(result.status).toBe('verified')
  })

  it('does not verify when the re-audit does not record which pages were measured', () => {
    const previous = audit('old', { issues: [issue()], actions: [action()] })
    const current = audit('new', {})

    const [result] = verifyActions(previous, current)

    expect(result.status).toBe('inconclusive')
    expect(result.evidence).toContain('does not record which pages were measured')
  })

  it('does not verify when the original finding cannot be found in the previous audit', () => {
    const previous = audit('old', {
      issues: [],
      actions: [action({ issueId: 'issue-missing', fingerprint: '' })],
    })
    const current = audit('new', { healthModel: healthModel(['https://example.com/']) })

    const [result] = verifyActions(previous, current)

    expect(result.status).toBe('inconclusive')
    expect(result.evidence).toContain('could not be found in the previous audit')
  })
})
