import { describe, expect, it, vi } from 'vitest'
import { SiteAuditEngine } from './site'
import { describeAuditError } from '../services/audit-jobs'
import type { AuditErrorCode, AuditProgress, AuditReport, PageSnapshot } from './types'

// The site engine's job here is orchestration, not URL validation: the
// real check does a live DNS lookup (and the sandbox resolver answers
// example.com with a blocked-range address), so it is stubbed out. The
// security module has its own test file. The stub still throws for the
// two URLs the blocked/failed-queue tests use, so the worker's catch
// block — which only the real guard can reach — is exercised.
vi.mock('./security', () => {
  class AuditSecurityError extends Error {}
  return {
    AuditSecurityError,
    assertPublicTarget: async (rawUrl: string) => {
      if (rawUrl === 'https://example.com/blocked') throw new AuditSecurityError('The audit target resolves to a private or reserved network address.')
      if (rawUrl === 'https://example.com/broken') throw new Error('socket hang up')
      return new URL(rawUrl)
    },
    assertRedirectTarget: async (rawUrl: string) => new URL(rawUrl),
  }
})

const page = (url: string, html: string): PageSnapshot => ({
  requestedUrl: url, finalUrl: url, status: 200, statusText: 'OK', contentType: 'text/html',
  redirectChain: [url], html, title: 'Test', language: 'en', secureContext: true,
  timing: {}, resources: [], requestFailures: [], accessibility: { violations: [] },
})

const report = (url: string, html: string): AuditReport => ({
  engineVersion: 'test',
  run: { id: crypto.randomUUID(), status: 'completed', startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), durationMs: 1 },
  page: page(url, html), evidence: [], measurements: [], checks: [], findings: [],
})

const failedReport = (url: string, code: AuditErrorCode = 'browser_error', recoverable = true): AuditReport => ({
  engineVersion: 'test',
  run: { id: crypto.randomUUID(), status: 'failed', startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), durationMs: 1 },
  evidence: [], measurements: [], checks: [], findings: [],
  error: { code, message: 'page.content: Target page, context or browser has been closed', recoverable },
})

const emptyDiscovery = async () => ({
  robots: { found: false, sitemaps: [], disallow: [], allow: [] },
  sitemap: { found: false, documents: [], urls: [] },
})

describe('SiteAuditEngine', () => {
  it('discovers and audits bounded same-origin pages', async () => {
    const pages = new Map([
      ['https://example.com/', '<a href="/about">About</a><a href="https://other.example/">Other</a>'],
      ['https://example.com/about', '<a href="/">Home</a>'],
    ])
    const fake = { audit: async ({ url }: { url: string }) => report(url, pages.get(url) ?? '') }
    const engine = new SiteAuditEngine(fake as never, async () => ({
      robots: { found: true, sitemaps: ['https://example.com/sitemap.xml'], disallow: ['/private'], allow: [] },
      sitemap: { found: true, documents: ['https://example.com/sitemap.xml'], urls: ['https://example.com/about', 'https://example.com/private'] },
    }))
    const result = await engine.audit({ url: 'https://example.com/', maxPages: 2 })
    expect(result.pages).toHaveLength(2)
    expect(result.pages.map(item => item.url)).toEqual(expect.arrayContaining(['https://example.com/', 'https://example.com/about']))
    expect(result.discoveredUrls).not.toContain('https://other.example/')
  })

  it('extracts unquoted hrefs and hrefs with spaces around =', async () => {
    // L7: the old pattern required href="..." with no whitespace, so
    // unquoted values (href=/about) and spaced values (href = "/about")
    // were never discovered. Quoted values still work, and
    // external / javascript: / mailto: links are still excluded.
    const html =
      '<a href=/unquoted>U</a>' +
      '<a href = "/spaced">S</a>' +
      "<a href = '/single-spaced'>SS</a>" +
      '<a href="/quoted">Q</a>' +
      '<a href="https://other.example/">Other</a>' +
      '<a href="javascript:void(0)">JS</a>' +
      '<a href="mailto:hello@example.com">Mail</a>'
    const fake = { audit: async ({ url }: { url: string }) => report(url, url === 'https://example.com/' ? html : '') }
    const result = await new SiteAuditEngine(fake as never, emptyDiscovery).audit({ url: 'https://example.com/', maxPages: 10 })
    expect(result.pages.map(item => item.url)).toEqual(expect.arrayContaining([
      'https://example.com/',
      'https://example.com/unquoted',
      'https://example.com/spaced',
      'https://example.com/single-spaced',
      'https://example.com/quoted',
    ]))
    expect(result.pages).toHaveLength(5)
    expect(result.discoveredUrls).not.toContain('https://other.example/')
  })

  it('honours the page limit', async () => {
    const html = '<a href="/one">1</a><a href="/two">2</a><a href="/three">3</a>'
    const fake = { audit: async ({ url }: { url: string }) => report(url, html) }
    const result = await new SiteAuditEngine(fake as never, async () => ({
      robots: { found: false, sitemaps: [], disallow: [], allow: [] },
      sitemap: { found: false, documents: [], urls: [] },
    })).audit({ url: 'https://example.com/', maxPages: 2 })
    expect(result.pages).toHaveLength(2)
    expect(result.truncated).toBe(true)
  })

  it('counts a depth-2 page linked only from a measured page in the discovered total', async () => {
    // /two is linked only from /one (a depth-1 page) and is not in the
    // sitemap, so depth-1 discovery never sees it. Measuring /one must
    // still count it towards the "Based on N of M pages" total.
    const pages = new Map([
      ['https://example.com/', '<a href="/one">One</a>'],
      ['https://example.com/one', '<a href="/two">Two</a>'],
    ])
    const fake = { audit: async ({ url }: { url: string }) => report(url, pages.get(url) ?? '') }
    const result = await new SiteAuditEngine(fake as never, emptyDiscovery).audit({ url: 'https://example.com/', maxPages: 3 })
    expect(result.pages).toHaveLength(2)
    expect(result.pages.map(item => item.url)).not.toContain('https://example.com/two')
    expect(result.discoveredUrls).toContain('https://example.com/two')
    expect(result.discoveredUrls).toHaveLength(3)
    expect(result.truncated).toBe(true)
  })

  it('still reports truncated when the run genuinely hits the 10-page cap', async () => {
    // The default cap is 10 pages: 12 sitemap URLs means 10 measured
    // and 3 discovered-but-unmeasured, so truncated must still fire.
    // (The robots test below is the mirror image: pages the crawl was
    // never going to measure must not fire it.)
    const sitemapUrls = Array.from({ length: 12 }, (_, i) => `https://example.com/p${i + 1}`)
    const fake = { audit: async ({ url }: { url: string }) => report(url, '') }
    const result = await new SiteAuditEngine(fake as never, async () => ({
      robots: { found: false, sitemaps: [], disallow: [], allow: [] },
      sitemap: { found: true, documents: ['https://example.com/sitemap.xml'], urls: sitemapUrls },
    })).audit({ url: 'https://example.com/' })
    expect(result.pages).toHaveLength(10)
    expect(result.discoveredUrls).toHaveLength(13)
    expect(result.truncated).toBe(true)
  })

  it('does not report truncated for robots-excluded sitemap pages', async () => {
    // /private/from-sitemap is in the sitemap but disallowed by
    // robots, so it is never queued and never measured. Before L4 it
    // still counted towards the discovered total, which tripped
    // `truncated` on a run that never came near the page limit.
    const html = '<a href="/linked">Linked</a><a href="/private/secret">Private</a>'
    const audited: string[] = []
    const fake = { audit: async ({ url }: { url: string }) => { audited.push(url); return report(url, html) } }
    const result = await new SiteAuditEngine(fake as never, async () => ({
      robots: { found: true, sitemaps: [], disallow: ['/private'], allow: [] },
      sitemap: { found: true, documents: ['https://example.com/sitemap.xml'], urls: ['https://example.com/from-sitemap', 'https://example.com/private/from-sitemap'] },
    })).audit({ url: 'https://example.com/', maxPages: 3 })
    expect(result.pages).toHaveLength(3)
    expect(audited).not.toContain('https://example.com/private/from-sitemap')
    expect(result.discoveredUrls).toHaveLength(3)
    expect(result.discoveredUrls).not.toContain('https://example.com/private/from-sitemap')
    expect(result.truncated).toBe(false)
  })

  it('does not report truncated when every discovered page was measured', async () => {
    // The old queue-full disjunct reported truncated whenever the
    // queue was full, even when the site had exactly maxPages pages.
    const pages = new Map([
      ['https://example.com/', '<a href="/about">About</a>'],
      ['https://example.com/about', '<a href="/">Home</a>'],
    ])
    const fake = { audit: async ({ url }: { url: string }) => report(url, pages.get(url) ?? '') }
    const result = await new SiteAuditEngine(fake as never, emptyDiscovery).audit({ url: 'https://example.com/', maxPages: 2 })
    expect(result.pages).toHaveLength(2)
    expect(result.discoveredUrls).toHaveLength(2)
    expect(result.truncated).toBe(false)
  })

  it('does not count links from a page that failed to load', async () => {
    // /deep is linked only from /flaky's HTML, which was never
    // measured because the page failed — no extra fetch is made to
    // find it, so it must not appear in the discovered total.
    const fake = {
      audit: async ({ url }: { url: string }) => {
        if (url === 'https://example.com/flaky') return failedReport(url)
        return report(url, '<a href="/flaky">Flaky</a>')
      },
    }
    const result = await new SiteAuditEngine(fake as never, emptyDiscovery).audit({ url: 'https://example.com/', maxPages: 3 })
    expect(result.pages).toHaveLength(2)
    expect(result.discoveredUrls).not.toContain('https://example.com/deep')
    expect(result.discoveredUrls).toHaveLength(2)
    expect(result.truncated).toBe(false)
  })

  it('prefers sitemap URLs and excludes robots-disallowed pages', async () => {
    const html = '<a href="/linked">Linked</a><a href="/private/secret">Private</a>'
    const audited: string[] = []
    const fake = { audit: async ({ url }: { url: string }) => { audited.push(url); return report(url, html) } }
    const result = await new SiteAuditEngine(fake as never, async () => ({
      robots: { found: true, sitemaps: [], disallow: ['/private'], allow: [] },
      sitemap: { found: true, documents: ['https://example.com/sitemap.xml'], urls: ['https://example.com/from-sitemap', 'https://example.com/private/from-sitemap'] },
    })).audit({ url: 'https://example.com/', maxPages: 3 })
    expect(audited).toEqual(expect.arrayContaining(['https://example.com/from-sitemap', 'https://example.com/linked']))
    expect(audited).not.toContain('https://example.com/private/from-sitemap')
    expect(result.discovery.sitemapPageCount).toBe(2)
  })

  it('retries a page whose browser died once, then measures it', async () => {
    const attempts = new Map<string, number>()
    const fake = {
      audit: async ({ url }: { url: string }) => {
        const count = (attempts.get(url) ?? 0) + 1
        attempts.set(url, count)
        if (url === 'https://example.com/flaky' && count === 1) return failedReport(url)
        return report(url, '<a href="/flaky">Flaky</a>')
      },
    }
    const result = await new SiteAuditEngine(fake as never, emptyDiscovery).audit({ url: 'https://example.com/', maxPages: 3 })
    const flaky = result.pages.find(item => item.url === 'https://example.com/flaky')
    expect(flaky?.report.run.status).toBe('completed')
    expect(flaky?.report.page).toBeDefined()
    expect(attempts.get('https://example.com/flaky')).toBe(2)
    expect(result.run.status).toBe('completed')
  })

  it('retries the entry page instead of failing the whole audit', async () => {
    const attempts = new Map<string, number>()
    const fake = {
      audit: async ({ url }: { url: string }) => {
        const count = (attempts.get(url) ?? 0) + 1
        attempts.set(url, count)
        if (url === 'https://example.com/' && count === 1) return failedReport(url)
        return report(url, '')
      },
    }
    const result = await new SiteAuditEngine(fake as never, emptyDiscovery).audit({ url: 'https://example.com/', maxPages: 2 })
    expect(result.run.status).toBe('completed')
    expect(result.pages).toHaveLength(1)
    expect(result.pages[0].report.run.status).toBe('completed')
    expect(attempts.get('https://example.com/')).toBe(2)
  })

  it('gives up after three attempts and keeps the page as failed', async () => {
    const attempts = new Map<string, number>()
    const fake = {
      audit: async ({ url }: { url: string }) => {
        attempts.set(url, (attempts.get(url) ?? 0) + 1)
        if (url === 'https://example.com/flaky') return failedReport(url)
        return report(url, '<a href="/flaky">Flaky</a>')
      },
    }
    const result = await new SiteAuditEngine(fake as never, emptyDiscovery).audit({ url: 'https://example.com/', maxPages: 3 })
    const flaky = result.pages.find(item => item.url === 'https://example.com/flaky')
    expect(flaky?.report.run.status).toBe('failed')
    expect(attempts.get('https://example.com/flaky')).toBe(3)
    // The run still completes: one failed page makes it partial, not failed.
    expect(result.run.status).toBe('completed')
  })

  it('fails the whole run when the first page dies at goto three times, with a browser_error the run page maps to plain language', async () => {
    // The Gymshark failure: every attempt dies the same way at the first
    // navigation, so the retry cannot save it — the run fails, and the
    // stored error is the raw Playwright message the mapper translates.
    const attempts = new Map<string, number>()
    const gotoCrash = (url: string): AuditReport => ({
      engineVersion: 'test',
      run: { id: crypto.randomUUID(), status: 'failed', startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), durationMs: 1 },
      evidence: [], measurements: [], checks: [], findings: [],
      error: { code: 'browser_error', message: 'page.goto: Target page, context or browser has been closed\nCall log:\n  - navigating to "https://example.com/", waiting until "domcontentloaded"', recoverable: true },
    })
    const fake = {
      audit: async ({ url }: { url: string }) => {
        attempts.set(url, (attempts.get(url) ?? 0) + 1)
        return gotoCrash(url)
      },
    }
    const result = await new SiteAuditEngine(fake as never, emptyDiscovery).audit({ url: 'https://example.com/', maxPages: 2 })
    expect(attempts.get('https://example.com/')).toBe(3)
    expect(result.run.status).toBe('failed')
    expect(result.error?.code).toBe('browser_error')
    expect(result.error?.recoverable).toBe(true)
    expect(describeAuditError(result.error?.message)).toBe('The browser closed while loading this site. It may be too heavy to render here — try again, or try a lighter page.')
  })

  it('does not retry a page blocked for safety reasons', async () => {
    // This is the page-engine path: the collector itself reports the
    // block, so the guard lets the URL through and auditPage refuses
    // the retry. The guard-thrown path is covered by the next test.
    const attempts = new Map<string, number>()
    const fake = {
      audit: async ({ url }: { url: string }) => {
        attempts.set(url, (attempts.get(url) ?? 0) + 1)
        if (url === 'https://example.com/engine-blocked') return failedReport(url, 'security_blocked', false)
        return report(url, '<a href="/engine-blocked">Blocked</a>')
      },
    }
    const result = await new SiteAuditEngine(fake as never, emptyDiscovery).audit({ url: 'https://example.com/', maxPages: 3 })
    const blocked = result.pages.find(item => item.url === 'https://example.com/engine-blocked')
    expect(blocked?.report.run.status).toBe('failed')
    expect(blocked?.report.error?.code).toBe('security_blocked')
    expect(attempts.get('https://example.com/engine-blocked')).toBe(1)
  })

  it('keeps a security-blocked queued page labelled security_blocked and non-retryable', async () => {
    // The guard throws AuditSecurityError in the worker before the page
    // engine ever sees the URL. The old catch relabelled that
    // navigation_failed and marked it recoverable — a block is neither.
    const audited: string[] = []
    const fake = { audit: async ({ url }: { url: string }) => { audited.push(url); return report(url, '<a href="/blocked">Blocked</a>') } }
    const result = await new SiteAuditEngine(fake as never, emptyDiscovery).audit({ url: 'https://example.com/', maxPages: 3 })
    const blocked = result.pages.find(item => item.url === 'https://example.com/blocked')
    expect(blocked?.report.run.status).toBe('failed')
    expect(blocked?.report.error?.code).toBe('security_blocked')
    expect(blocked?.report.error?.recoverable).toBe(false)
    expect(audited).not.toContain('https://example.com/blocked')
    // The run still completes: one blocked page makes it partial, not failed.
    expect(result.run.status).toBe('completed')
  })

  it('still labels a genuine queued-page failure navigation_failed and retryable', async () => {
    // A non-security throw in the worker keeps the old label, so only
    // the guard's blocks change identity.
    const audited: string[] = []
    const fake = { audit: async ({ url }: { url: string }) => { audited.push(url); return report(url, '<a href="/broken">Broken</a>') } }
    const result = await new SiteAuditEngine(fake as never, emptyDiscovery).audit({ url: 'https://example.com/', maxPages: 3 })
    const broken = result.pages.find(item => item.url === 'https://example.com/broken')
    expect(broken?.report.run.status).toBe('failed')
    expect(broken?.report.error?.code).toBe('navigation_failed')
    expect(broken?.report.error?.recoverable).toBe(true)
    expect(audited).not.toContain('https://example.com/broken')
    expect(result.run.status).toBe('completed')
  })

  it('reports real progress: count first, total once discovery builds the queue', async () => {
    const pages = new Map([
      ['https://example.com/', '<a href="/about">About</a><a href="/contact">Contact</a>'],
      ['https://example.com/about', ''],
      ['https://example.com/contact', ''],
    ])
    const fake = { audit: async ({ url }: { url: string }) => report(url, pages.get(url) ?? '') }
    const seen: AuditProgress[] = []
    const result = await new SiteAuditEngine(fake as never, emptyDiscovery).audit({
      url: 'https://example.com/', maxPages: 3, onProgress: (progress) => { seen.push(progress) },
    })
    expect(result.pages).toHaveLength(3)
    // The first page is measured before discovery, so the first update
    // carries no total — only real numbers are ever reported.
    expect(seen).toEqual([
      { pagesMeasured: 1, currentStep: 'discovering' },
      { pagesMeasured: 1, pagesTotal: 3, currentStep: 'measuring' },
      { pagesMeasured: 2, pagesTotal: 3, currentStep: 'measuring' },
      { pagesMeasured: 3, pagesTotal: 3, currentStep: 'measuring' },
    ])
  })

  it('does not count a failed page as measured in progress', async () => {
    // /flaky fails on every attempt, so it lands as a failed page: the
    // run records it, but the "N of M pages measured" count must not
    // move for it — only the first page and /ok were measured.
    // Concurrency 1 keeps the landing order deterministic.
    const fake = {
      audit: async ({ url }: { url: string }) => {
        if (url === 'https://example.com/flaky') return failedReport(url)
        return report(url, '<a href="/flaky">Flaky</a><a href="/ok">Ok</a>')
      },
    }
    const seen: AuditProgress[] = []
    const result = await new SiteAuditEngine(fake as never, emptyDiscovery).audit({
      url: 'https://example.com/', maxPages: 3, concurrency: 1, onProgress: (progress) => { seen.push(progress) },
    })
    expect(result.pages).toHaveLength(3)
    expect(result.pages.find(item => item.url === 'https://example.com/flaky')?.report.run.status).toBe('failed')
    expect(result.truncated).toBe(false)
    expect(seen).toEqual([
      { pagesMeasured: 1, currentStep: 'discovering' },
      { pagesMeasured: 1, pagesTotal: 3, currentStep: 'measuring' },
      { pagesMeasured: 1, pagesTotal: 3, currentStep: 'measuring' },
      { pagesMeasured: 2, pagesTotal: 3, currentStep: 'measuring' },
    ])
  })

  it('counts a retried page once in progress, when its measurement lands', async () => {
    const attempts = new Map<string, number>()
    const fake = {
      audit: async ({ url }: { url: string }) => {
        const count = (attempts.get(url) ?? 0) + 1
        attempts.set(url, count)
        if (url === 'https://example.com/flaky' && count === 1) return failedReport(url)
        return report(url, '<a href="/flaky">Flaky</a>')
      },
    }
    const seen: AuditProgress[] = []
    const result = await new SiteAuditEngine(fake as never, emptyDiscovery).audit({
      url: 'https://example.com/', maxPages: 2, onProgress: (progress) => { seen.push(progress) },
    })
    expect(result.pages).toHaveLength(2)
    expect(attempts.get('https://example.com/flaky')).toBe(2)
    expect(seen).toEqual([
      { pagesMeasured: 1, currentStep: 'discovering' },
      { pagesMeasured: 1, pagesTotal: 2, currentStep: 'measuring' },
      { pagesMeasured: 2, pagesTotal: 2, currentStep: 'measuring' },
    ])
  })

  it('never fails the audit when the progress callback throws', async () => {
    const fake = { audit: async ({ url }: { url: string }) => report(url, '') }
    const result = await new SiteAuditEngine(fake as never, emptyDiscovery).audit({
      url: 'https://example.com/', maxPages: 1,
      onProgress: () => { throw new Error('progress sink is down') },
    })
    expect(result.run.status).toBe('completed')
    expect(result.pages).toHaveLength(1)
  })
})
