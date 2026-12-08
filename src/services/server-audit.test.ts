import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthenticationRequiredError, ServerAuditProvider, toResult } from './server-audit'
import type { ServerSiteAuditReport } from './site-audit-runner'
import type { AuditCheck, AuditCategory, AuditReport, PageSnapshot } from '../audit-engine/types'

const check = (id: string, category: AuditCategory): AuditCheck => ({
  id,
  category,
  criterion: `${id} criterion`,
  status: 'pass',
  message: 'Passed',
  evidenceIds: [],
})

const page = (url: string, title: string): PageSnapshot => ({
  requestedUrl: url,
  finalUrl: url,
  status: 200,
  statusText: 'OK',
  contentType: 'text/html',
  redirectChain: [],
  html: '<!doctype html><title>Test</title><h1>Hello</h1>',
  title,
  language: 'en',
  secureContext: true,
  timing: { ttfbMs: 100, fcpMs: 500, lcpMs: 1200, domContentLoadedMs: 400, loadMs: 1000 },
  resources: [],
  requestFailures: [],
  accessibility: { violations: [] },
})

const report = (url: string, checks: AuditCheck[], status: 'completed' | 'failed' = 'completed', error?: AuditReport['error']): AuditReport => ({
  engineVersion: 'test',
  run: {
    id: `run-${url}`,
    status,
    startedAt: '2026-09-25T20:00:00.000Z',
    completedAt: '2026-09-25T20:00:01.000Z',
    durationMs: 1000,
  },
  page: status === 'completed' ? page(url, 'Test') : undefined,
  measurements: [],
  checks,
  findings: [],
  evidence: [],
  error,
})

const site = (pages: Array<{ url: string; report: AuditReport }>): ServerSiteAuditReport => ({
  run: {
    id: 'site-run',
    status: 'completed',
    startedAt: '2026-09-25T20:00:00.000Z',
    completedAt: '2026-09-25T20:00:02.000Z',
    durationMs: 2000,
  },
  requestedUrl: 'https://example.com',
  finalUrl: 'https://example.com',
  pages,
  discoveredUrls: pages.map(page => page.url),
  truncated: false,
  discovery: {
    robotsFound: true,
    sitemapFound: false,
    sitemapPageCount: 0,
    sitemapDocuments: [],
    sitemapUrls: [],
    robots: { found: true, sitemaps: [], disallow: [], allow: [] },
  },
})

describe('ServerAuditProvider authentication', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('throws AuthenticationRequiredError on a 401, never a generic audit error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required.' } }), { status: 401 })),
    ))
    await expect(new ServerAuditProvider().getAuditStatus('job-1')).rejects.toBeInstanceOf(AuthenticationRequiredError)
    await expect(new ServerAuditProvider().getAuditStatus('job-1')).rejects.toThrow('Authentication is required.')
  })

  it('keeps throwing plain errors for non-auth failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ error: { code: 'AUDIT_JOB_NOT_FOUND', message: 'The audit job was not found.' } }), { status: 404 })),
    ))
    await expect(new ServerAuditProvider().getAuditStatus('job-1')).rejects.toThrow('The audit job was not found.')
    await expect(new ServerAuditProvider().getAuditStatus('job-1')).rejects.not.toBeInstanceOf(AuthenticationRequiredError)
  })
})

describe('toResult audit contract', () => {
  it('returns the calculated health and category scores for a complete audit', () => {
    const result = toResult(site([
      { url: 'https://example.com', report: report('home', [check('perf-1', 'performance'), check('a11y-1', 'accessibility')]) },
    ]))

    expect(result.score).toBe(100)
    expect(result.health?.score).toBe(100)
    expect(result.health?.checks).toBe(2)
    expect(result.health?.passed).toBe(2)
    expect(result.health?.failed).toBe(0)
    expect(result.partial).toBe(false)
    expect(result.failedPages).toEqual([])

    const scores = Object.fromEntries(result.scores.map(item => [item.category, item.score]))
    expect(scores.performance).toBe(100)
    expect(scores.accessibility).toBe(100)
    expect(scores.seo).toBeUndefined()
    expect(scores.technical).toBeUndefined()
  })

  it('keeps failed pages visible and excludes them from the measured result', () => {
    const result = toResult(site([
      { url: 'https://example.com', report: report('home', [check('perf-1', 'performance'), check('a11y-1', 'accessibility')]) },
      {
        url: 'https://example.com/gone',
        report: report('gone', [], 'failed', { code: 'timeout', message: 'Page timed out', recoverable: true }),
      },
    ]))

    expect(result.partial).toBe(true)
    expect(result.failedPages).toEqual([
      { url: 'https://example.com/gone', code: 'timeout', message: 'Page timed out' },
    ])
    expect(result.health?.score).toBe(100)
    expect(result.health?.checks).toBe(2)
    expect(result.scores.find(item => item.category === 'performance')?.score).toBe(100)
  })

  it('carries crawl coverage into the saved result (issue #365)', () => {
    // 250 pages discovered, 10 measured, none failed: the report must be
    // able to tell this apart from 10 discovered / 10 measured.
    const truncated = {
      ...site([
        { url: 'https://example.com', report: report('home', [check('perf-1', 'performance')]) },
        { url: 'https://example.com/about', report: report('about', [check('perf-1', 'performance')]) },
      ]),
      discoveredUrls: ['https://example.com', 'https://example.com/about', 'https://example.com/unmeasured'],
      truncated: true,
    }
    const result = toResult(truncated)

    expect(result.truncated).toBe(true)
    expect(result.partial).toBe(false)
    expect(result.stats?.discovery?.discoveredPageCount).toBe(3)
    expect(result.stats?.discovery?.measuredPageCount).toBe(2)
  })

  it('records no truncation for a complete crawl', () => {
    const result = toResult(site([
      { url: 'https://example.com', report: report('home', [check('perf-1', 'performance')]) },
    ]))

    expect(result.truncated).toBe(false)
    expect(result.stats?.discovery?.discoveredPageCount).toBe(1)
    expect(result.stats?.discovery?.measuredPageCount).toBe(1)
  })
})