import { describe, expect, it } from 'vitest'
import { buildWebsiteHealthModel, inferPageArchetype } from './health-model'

describe('website health model', () => {
  it('classifies common page archetypes from observable URL structure', () => {
    expect(inferPageArchetype('https://example.com/')).toBe('homepage')
    expect(inferPageArchetype('https://example.com/services/accounting')).toBe('service')
    expect(inferPageArchetype('https://example.com/blog/how-to')).toBe('article')
    expect(inferPageArchetype('https://example.com/contact')).toBe('contact')
  })

  it('labels coverage by measurement alone, never by whether a category has issues', () => {
    const issue = (id: string, category: 'performance' | 'usability' | 'ai') => ({
      id,
      category,
      severity: 'medium' as const,
      title: 'Example issue',
      summary: 'Example issue summary.',
      impact: 'Example impact.',
      solution: 'Example solution.',
      effort: 'low' as const,
      priority: 1,
      status: 'open' as const,
    })
    const model = buildWebsiteHealthModel({
      websiteUrl: 'https://example.com',
      pages: [
        { url: 'https://example.com/', title: 'Example', measuredCategories: ['performance', 'ai'] },
        { url: 'https://example.com/services/accounting', title: 'Accounting services', measuredCategories: ['performance'] },
      ],
      issues: [issue('issue-performance', 'performance'), issue('issue-usability', 'usability')],
      actions: [],
      generatedAt: '2026-09-19T20:00:00.000Z',
    })

    // Fully measured on every modelled page, even though it has an issue.
    expect(model.categoryCoverage.performance).toBe('measured')
    // Measured on one of two modelled pages: genuinely partially measured.
    expect(model.categoryCoverage.ai).toBe('partial')
    // Never measured — an issue alone must not promote it to 'partial'.
    expect(model.categoryCoverage.usability).toBe('unavailable')
    // Never measured and no issues either.
    expect(model.categoryCoverage.seo).toBe('unavailable')
    // Issue presence is still expressed by the issues themselves.
    expect(model.issueCount).toBe(2)
  })

  it('builds pages, observations and inferred journeys without inventing acquisition data', () => {
    const model = buildWebsiteHealthModel({
      websiteUrl: 'https://example.com',
      pages: [
        {
          url: 'https://example.com/',
          title: 'Example',
          stats: {
            source: 'live',
            performance: { lcpMs: 1800, mode: 'rendered-page' },
            searchVisibility: {
              titlePresent: true,
              metaDescriptionPresent: true,
              canonicalPresent: true,
              h1Count: 1,
              structuredDataCount: 1,
              openGraphPresent: true,
              twitterCardPresent: true,
              sitemapLinked: true,
            },
          },
        },
        { url: 'https://example.com/services/accounting', title: 'Accounting services' },
        { url: 'https://example.com/contact', title: 'Contact us' },
      ],
      issues: [],
      actions: [],
      generatedAt: '2026-09-19T20:00:00.000Z',
    })

    expect(model.pages).toHaveLength(3)
    expect(model.observations.map(item => item.kind)).toEqual(['performance.lcp', 'search.readiness', 'search.meta-description', 'search.canonical'])
    expect(model.journeys[0].pageUrls).toContain('https://example.com/services/accounting')
    expect(model.journeys[0].rationale).toContain('no conversion analytics')
  })

  it('records the other already-measured web vitals as observations, in the same pattern as LCP', () => {
    const model = buildWebsiteHealthModel({
      websiteUrl: 'https://example.com',
      pages: [
        {
          url: 'https://example.com/',
          title: 'Example',
          stats: {
            source: 'live',
            performance: { lcpMs: 1800, fcpMs: 900, cls: 0.05, inpMs: 120, ttfbMs: 300, mode: 'rendered-page' },
          },
        },
        {
          url: 'https://example.com/services/accounting',
          title: 'Accounting services',
          stats: { source: 'live', performance: { mode: 'rendered-page' } },
        },
      ],
      issues: [],
      actions: [],
      generatedAt: '2026-09-19T20:00:00.000Z',
    })

    expect(model.observations.map(item => item.kind)).toEqual([
      'performance.lcp',
      'performance.fcp',
      'performance.cls',
      'performance.inp',
      'performance.ttfb',
    ])
    // A page with no measured vitals contributes no observations.
    expect(model.pages[1].observations).toEqual([])
    const cls = model.observations.find(item => item.kind === 'performance.cls')
    expect(cls?.value).toBe(0.05)
    expect(cls?.unit).toBeUndefined()
  })
})
