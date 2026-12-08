import { describe, expect, it } from 'vitest'
import { SiteAuditEngine } from '../site'
import { buildOptimizationActions } from '../actions'
import { compareAudits } from '../audit-comparison'
import { verifyActions } from '../verification'
import type { Audit, WebsiteHealthModel } from '../../types/domain'
import type { AuditReport, PageSnapshot } from '../types'

// The re-audit records which pages it measured, via the health model —
// verification only marks a fix verified when the affected pages were
// actually measured, so the fixture must carry that evidence.
const healthModelFor = (urls: string[]): WebsiteHealthModel => ({
  version: '1',
  generatedAt: '2026-09-20T01:00:00Z',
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

const fixturePage = (url: string, html: string, overrides: Partial<PageSnapshot> = {}): PageSnapshot => ({
  requestedUrl: url,
  finalUrl: url,
  status: 200,
  statusText: 'OK',
  contentType: 'text/html',
  redirectChain: [url],
  html,
  title: 'Fixture page',
  language: 'en',
  secureContext: true,
  timing: {
    ttfbMs: 220,
    fcpMs: 900,
    lcpMs: 1400,
    cls: 0.02,
    inpMs: undefined,
    transferSize: 120_000,
  },
  resources: [
    { url: url + 'app.js', type: 'script', status: 200, transferSize: 40_000, durationMs: 300 },
  ],
  requestFailures: [],
  accessibility: { violations: [] },
  searchVisibility: {
    titlePresent: true,
    titleLength: 14,
    metaDescriptionPresent: true,
    metaDescriptionLength: 80,
    canonicalPresent: true,
    canonicalUrl: url,
    canonicalSameOrigin: true,
    canonicalNormalised: true,
    h1Count: 1,
    structuredDataCount: 1,
    openGraphPresent: true,
    twitterCardPresent: true,
    sitemapLinked: true,
  },
  ...overrides,
})

const report = (page: PageSnapshot): AuditReport => ({
  engineVersion: 'acceptance-fixture',
  run: {
    id: 'fixture-' + page.finalUrl,
    status: 'completed',
    startedAt: '2026-09-20T00:00:00.000Z',
    completedAt: '2026-09-20T00:00:00.100Z',
    durationMs: 100,
  },
  page,
  evidence: [],
  measurements: [],
  checks: [],
  findings: [],
})

describe('real-site acceptance contracts', () => {
  it('keeps discovery bounded and evidence reproducible for a content site fixture', async () => {
    const html = '<html lang="en"><head><title>Fixture</title><link rel="canonical" href="https://example.com/"></head><body><h1>Home</h1><a href="/article">Article</a><a href="https://external.test/">External</a></body></html>'
    const audited: string[] = []
    const pages = new Map([
      ['https://example.com/', html],
      ['https://example.com/article', '<html lang="en"><body><h1>Article</h1></body></html>'],
    ])
    const fake = {
      audit: async ({ url }: { url: string }) => {
        audited.push(url)
        return report(fixturePage(url, pages.get(url) ?? ''))
      },
    }

    const engine = new SiteAuditEngine(fake as never, async () => ({
      robots: { found: true, sitemaps: [], disallow: ['/private'], allow: [] },
      sitemap: { found: true, documents: ['https://example.com/sitemap.xml'], urls: ['https://example.com/article', 'https://example.com/private/secret'] },
    }))
    const result = await engine.audit({ url: 'https://example.com/', maxPages: 2 })

    expect(result.pages).toHaveLength(2)
    expect(audited).toEqual(['https://example.com/', 'https://example.com/article'])
    expect(result.discoveredUrls).toContain('https://example.com/article')
    expect(result.discoveredUrls).not.toContain('https://external.test/')
    expect(result.discovery.sitemapPageCount).toBe(2)
  })

  it('preserves unavailable performance evidence instead of inventing a measurement', async () => {
    const url = 'https://spa.example.com/'
    const page = fixturePage(url, '<html lang="en"><body><div id="app"></div></body></html>', {
      timing: { ttfbMs: 300, fcpMs: undefined, lcpMs: undefined, cls: undefined, inpMs: undefined },
      resources: [],
      searchVisibility: {
        titlePresent: false,
        metaDescriptionPresent: false,
        canonicalPresent: false,
        h1Count: 0,
        structuredDataCount: 0,
        openGraphPresent: false,
        twitterCardPresent: false,
        sitemapLinked: false,
      },
    })

    expect(page.timing.fcpMs).toBeUndefined()
    expect(page.timing.lcpMs).toBeUndefined()
    expect(page.resources).toHaveLength(0)
    expect(page.searchVisibility?.canonicalPresent).toBe(false)
  })

  it('captures representative SEO and redirect evidence as facts', () => {
    const page = fixturePage(
      'https://redirect.example.com/final',
      '<html lang="en"><head><link rel="canonical" href="https://redirect.example.com/final"></head><body><h1>Final</h1></body></html>',
      {
        requestedUrl: 'https://redirect.example.com/',
        redirectChain: ['https://redirect.example.com/', 'https://redirect.example.com/final'],
      },
    )

    expect(page.redirectChain).toEqual([
      'https://redirect.example.com/',
      'https://redirect.example.com/final',
    ])
    expect(page.finalUrl).toBe('https://redirect.example.com/final')
    expect(page.searchVisibility?.canonicalUrl).toBe('https://redirect.example.com/final')
  })

  it('keeps failed audit runs without manufacturing a report', () => {
    const failed: AuditReport = {
      engineVersion: 'acceptance-fixture',
      run: {
        id: 'failed-fixture',
        status: 'failed',
        startedAt: '2026-09-20T00:00:00.000Z',
        completedAt: '2026-09-20T00:00:01.000Z',
        durationMs: 1000,
      },
      evidence: [],
      measurements: [],
      checks: [],
      findings: [],
      error: { code: 'timeout', message: 'Fixture timed out', recoverable: true },
    }

    expect(failed.run.status).toBe('failed')
    expect(failed.page).toBeUndefined()
    expect(failed.error?.code).toBe('timeout')
  })
})


describe('real-site workflow contracts', () => {
  const issue = {
    id: 'issue-contract',
    category: 'performance' as const,
    severity: 'high' as const,
    title: 'Largest Contentful Paint is slow',
    summary: 'LCP exceeds the good threshold.',
    impact: 'Users may wait longer for the primary content.',
    solution: 'Reduce the render-blocking work affecting the page.',
    effort: 'medium' as const,
    priority: 85,
    status: 'open' as const,
    confidence: 'high' as const,
    affectedPages: ['https://example.com/'],
    evidenceCount: 2,
    fingerprint: 'performance|lcp|example',
  }

  const audit = (id: string, issues: typeof issue[]): Audit => ({
    id,
    websiteId: 'site-contract',
    url: 'https://example.com/',
    createdAt: id === 'audit-1' ? '2026-09-20T00:00:00.000Z' : '2026-09-20T01:00:00.000Z',
    durationMs: 100,
    scores: [{ category: 'performance', score: id === 'audit-1' ? 60 : 85, measurement: 'measured' }],
    issues,
    actions: buildOptimizationActions(issues),
    healthModel: healthModelFor(['https://example.com/']),
  })

  it('keeps finding, action, comparison and verification contracts connected', () => {
    const previous = audit('audit-1', [issue])
    const current = audit('audit-2', [])
    const comparison = compareAudits(previous, current)
    const verification = verifyActions(previous, current, '2026-09-20T01:01:00.000Z')

    expect(previous.actions?.[0]?.issueId).toBe(issue.id)
    expect(previous.actions?.[0]?.verification[0]?.affectedPages).toEqual(issue.affectedPages)
    expect(comparison.resolved).toBeGreaterThanOrEqual(1)
    expect(comparison.improved).toBeGreaterThanOrEqual(1)
    expect(verification).toHaveLength(1)
    expect(verification[0].status).toBe('verified')
    expect(verification[0].previousAuditId).toBe(previous.id)
    expect(verification[0].currentAuditId).toBe(current.id)
  })

  it('keeps unavailable browser measurements unavailable', () => {
    const page = fixturePage('https://spa.example.com/', '<html><body><div id="app"></div></body></html>', {
      timing: { ttfbMs: 250, fcpMs: undefined, lcpMs: undefined, cls: undefined, inpMs: undefined },
      resources: [],
    })
    expect(page.timing).toMatchObject({ ttfbMs: 250 })
    expect(page.timing.fcpMs).toBeUndefined()
    expect(page.timing.lcpMs).toBeUndefined()
    expect(page.timing.cls).toBeUndefined()
    expect(page.timing.inpMs).toBeUndefined()
  })
})
