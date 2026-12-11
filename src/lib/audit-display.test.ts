import { describe, expect, it } from 'vitest'
import {
  buildCheckSummaryGroups,
  buildExecutiveSummaryModel,
  checkCountsLine,
  checkCriterionLabel,
  joinLabels,
  plainWordsSummary,
  resourceDetail,
  sortIssuesByPriority,
  truncateDisplayUrl,
  truncateEvidenceDetails,
} from './audit-display'

describe('audit display helpers', () => {
  it('leaves short evidence details unchanged and caps long details at a word boundary', () => {
    expect(truncateEvidenceDetails('Short detail.')).toBe('Short detail.')

    const long = `${'selector '.repeat(90)}tail`
    const truncated = truncateEvidenceDetails(long)
    expect(truncated.length).toBeLessThanOrEqual(601)
    expect(truncated.endsWith('…')).toBe(true)
    expect(truncated).not.toContain('tail')
  })

  it('shows the first affected resource and counts the rest', () => {
    expect(resourceDetail(undefined)).toBe('')
    expect(resourceDetail([])).toBe('')
    expect(resourceDetail(['https://example.com/logo.png'])).toBe('https://example.com/logo.png')
    expect(resourceDetail([
      'https://example.com/images/a-very-long-product-image-name-that-keeps-going-and-going.png',
      'https://example.com/other.png',
      'https://example.com/third.png',
    ])).toBe('https://example.com/images/a-very-long-product-image-name-that-keeps-going-and-… +2 more')
  })

  it('labels known and axe criteria in plain words', () => {
    expect(checkCriterionLabel('image-alt')).toBe('Image alternative text')
    expect(checkCriterionLabel('axe-color-contrast')).toBe('Axe rule: Color contrast')
    expect(checkCriterionLabel('custom-check')).toBe('Custom check')
  })

  it('states passed, failed and unavailable check counts honestly', () => {
    expect(checkCountsLine({
      criterion: 'title', category: 'seo', pagesPassed: 8, pagesFailed: 1, pagesUnavailable: 1, status: 'failed',
    })).toBe('passed on 8 of 10 pages, 1 failed, 1 not measured')
    expect(checkCountsLine({
      criterion: 'inp', category: 'performance', pagesPassed: 0, pagesFailed: 0, pagesUnavailable: 3, status: 'unavailable',
    })).toBe('not measured on 3 of 3 pages')
  })
})


describe('shared audit summary/check builders', () => {
  it('builds the same summary model for page and export', () => {
    const audit = {
      health: { score: 96, checks: 173, passed: 159 },
      scores: [
        { category: 'performance', measurement: 'measured' },
        { category: 'accessibility', measurement: 'measured' },
        { category: 'seo', measurement: 'measured' },
        { category: 'technical', measurement: 'measured' },
        { category: 'ai', measurement: 'measured' },
      ],
    } as never
    const issues = [
      { id: 'low', category: 'ai', severity: 'low', priority: 20, title: 'Low', summary: 'Low summary' },
      { id: 'high', category: 'accessibility', severity: 'high', priority: 90, title: 'High', summary: 'High summary' },
    ] as never[]
    const model = buildExecutiveSummaryModel(audit, issues)
    expect(model.score).toBe(96)
    expect(model.topIssues.map(issue => issue.id)).toEqual(['high', 'low'])
    expect(model.fineCategories).toEqual(['performance', 'seo', 'technical'])
    expect(model.unmeasuredCategories).toEqual([])
    expect(model.usabilityMeasured).toBe(false)
    expect(sortIssuesByPriority(issues).map(issue => issue.id)).toEqual(['high', 'low'])
  })

  it('groups checks by lens and preserves label joining variants', () => {
    const groups = buildCheckSummaryGroups([
      { criterion: 'title', category: 'seo', pagesPassed: 1, pagesFailed: 0, pagesUnavailable: 0, status: 'passed' },
      { criterion: 'lcp', category: 'performance', pagesPassed: 0, pagesFailed: 1, pagesUnavailable: 0, status: 'failed' },
      { criterion: 'custom', category: 'usability', pagesPassed: 0, pagesFailed: 0, pagesUnavailable: 1, status: 'unavailable' },
    ] as never)
    expect(groups.map(group => group.category)).toEqual(['performance', 'seo', 'usability'])
    expect(joinLabels(['Performance', 'SEO', 'Technical'])).toBe('Performance, SEO and Technical')
    expect(joinLabels(['Performance', 'Search', 'Technical'], true)).toBe('Performance, Search, and Technical')
    expect(plainWordsSummary({ title: 'Title', summary: 'A plain summary' } as never)).toBe('A plain summary.')
    expect(truncateDisplayUrl('https://example.com/images/a-very-long-product-image-name-that-keeps-going-and-going.png'))
      .toBe('https://example.com/images/a-very-long-product-image-name-that-keeps-going-and-…')
  })
})
