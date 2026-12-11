import { assertPublicTarget, AuditSecurityError } from './security'
import { discoverRobots, discoverSitemaps, isAllowedByRobots, type RobotsPolicy, type SitemapDiscovery } from './discovery'
import type { AuditProgress, AuditProgressCallback, AuditReport, AuditRequest } from './types'
import { AUDIT_ENGINE_VERSION, AuditEngine } from './engine'

export interface SiteAuditRequest extends AuditRequest {
  maxPages?: number
  concurrency?: number
  /**
   * Called with real progress as the run proceeds: once the first page
   * is measured (total still unknown — discovery has not run yet), once
   * discovery has built the queue (total known), and after each further
   * page is measured. A retried page reports once, when its measurement
   * finally lands. The callback is awaited, and a throwing callback
   * never fails the audit — progress is best-effort.
   */
  onProgress?: AuditProgressCallback
}

export interface SitePageResult {
  url: string
  report: AuditReport
}

export interface SiteAuditDiscovery {
  robotsFound: boolean
  robots: RobotsPolicy
  sitemapFound: boolean
  sitemapDocuments: string[]
  sitemapUrls: string[]
  sitemapPageCount: number
}

export interface SiteAuditReport {
  engineVersion: string
  run: AuditReport['run']
  requestedUrl: string
  finalUrl: string
  pages: SitePageResult[]
  discoveredUrls: string[]
  truncated: boolean
  discovery: SiteAuditDiscovery
  error?: AuditReport['error']
}

const DEFAULT_MAX_PAGES = 10
const MAX_ALLOWED_PAGES = 25
const DEFAULT_CONCURRENCY = 2

/**
 * How many times a single page is measured before the run gives up on
 * it. A page whose browser dies mid-load (the "Target page, context or
 * browser has been closed" failure seen on 5 of 10 pages in the 22:56
 * retest) gets a fresh browser on each attempt — the collector launches
 * one per page — so a transient crash usually recovers on the retry.
 */
export const MAX_PAGE_ATTEMPTS = 3

/**
 * Retries stop starting once the run has been going this long, so a
 * retry-heavy run still leaves time to save the result before the
 * 300 s worker timeout kills the function.
 */
export const PAGE_RETRY_BUDGET_MS = 240_000

const sameOrigin = (candidate: string, origin: string) => {
  try { return new URL(candidate).origin === new URL(origin).origin } catch { return false }
}

const normalise = (value: string) => {
  const url = new URL(value)
  url.hash = ''
  return url.href
}

const extractInternalLinks = (html: string, finalUrl: string, robots: RobotsPolicy) => {
  const links = new Set<string>()
  // href may be double-quoted, single-quoted or unquoted, with optional
  // whitespace around `=` (e.g. href=/about, href = "/about"). An
  // unquoted value ends at whitespace or `>`. Fragment-only and empty
  // values are skipped, as before.
  const pattern = /<a\b[^>]*href\s*=\s*(?:"([^"'#][^"']*)"|'([^"'#][^']*)'|([^\s"'`>#][^\s"'`>]*))/gi
  for (const match of html.matchAll(pattern)) {
    const value = match[1] ?? match[2] ?? match[3]
    if (!value) continue
    try {
      const candidate = normalise(new URL(value, finalUrl).href)
      if (sameOrigin(candidate, finalUrl) && isAllowedByRobots(candidate, robots)) links.add(candidate)
    } catch {
      // Ignore malformed links.
    }
  }
  return [...links]
}

const emptyDiscovery = (): SiteAuditDiscovery => ({
  robotsFound: false,
  robots: { found: false, sitemaps: [], disallow: [], allow: [] },
  sitemapFound: false,
  sitemapDocuments: [],
  sitemapUrls: [],
  sitemapPageCount: 0,
})

const failedSiteReport = (requestedUrl: string, startedAt: string, started: number, error: unknown): SiteAuditReport => ({
  engineVersion: AUDIT_ENGINE_VERSION,
  run: {
    id: crypto.randomUUID(),
    status: 'failed',
    startedAt,
    completedAt: new Date().toISOString(),
    durationMs: Math.round(performance.now() - started),
  },
  requestedUrl,
  finalUrl: requestedUrl,
  pages: [],
  discoveredUrls: [],
  truncated: false,
  discovery: emptyDiscovery(),
  error: {
    code: 'audit_failed',
    message: error instanceof Error ? error.message : 'Site audit failed.',
    recoverable: true,
  },
})

export type DiscoveryLoader = (url: string) => Promise<{ robots: RobotsPolicy; sitemap: SitemapDiscovery }>

export class SiteAuditEngine {
  constructor(
    private readonly pageEngine = new AuditEngine(),
    private readonly discoveryLoader: DiscoveryLoader = async (url) => {
      const robots = await discoverRobots(url)
      return { robots, sitemap: await discoverSitemaps(url, robots) }
    },
  ) {}

  async audit(request: SiteAuditRequest): Promise<SiteAuditReport> {
    const started = performance.now()
    const startedAt = new Date().toISOString()

    try {
      const maxPages = Math.min(Math.max(request.maxPages ?? DEFAULT_MAX_PAGES, 1), MAX_ALLOWED_PAGES)
      const concurrency = Math.min(Math.max(request.concurrency ?? DEFAULT_CONCURRENCY, 1), 3)
      const target = await assertPublicTarget(request.url)
      const firstUrl = target.href
      const timeoutMs = Math.min(request.timeoutMs ?? 10_000, 15_000)

      // Progress is best-effort: a failing callback must never fail the
      // audit itself, so a throw is logged and the run continues.
      const emit = async (progress: AuditProgress): Promise<void> => {
        if (!request.onProgress) return
        try {
          await request.onProgress(progress)
        } catch (error) {
          console.warn('[site-audit] progress callback failed', error)
        }
      }

      // Measure one page, retrying a transient failure with a fresh
      // browser. Only retryable failures are retried: a blocked target
      // (security_blocked, or recoverable: false) will fail the same way
      // every time, so retrying it only burns the run's time budget.
      const auditPage = async (url: string): Promise<AuditReport> => {
        let last: AuditReport | undefined
        for (let attempt = 1; attempt <= MAX_PAGE_ATTEMPTS; attempt++) {
          const report = await this.pageEngine.audit({ ...request, url, timeoutMs })
          const retryable = report.run.status === 'failed'
            && report.error?.recoverable !== false
            && report.error?.code !== 'security_blocked'
          if (!retryable) return report
          last = report
          if (attempt < MAX_PAGE_ATTEMPTS && performance.now() - started < PAGE_RETRY_BUDGET_MS) {
            console.warn(`[site-audit] retrying page ${url} (attempt ${attempt} failed: ${report.error?.code ?? 'unknown'})`)
            continue
          }
          console.warn(`[site-audit] giving up on page ${url} after ${attempt} attempt${attempt === 1 ? '' : 's'} (${report.error?.code ?? 'unknown'})`)
          break
        }
        return last as AuditReport
      }

      const first = await auditPage(firstUrl)
      if (first.run.status === 'failed' || !first.page) {
        return {
          engineVersion: first.engineVersion,
          run: { ...first.run, startedAt, completedAt: new Date().toISOString(), durationMs: Math.round(performance.now() - started) },
          requestedUrl: firstUrl,
          finalUrl: first.page?.finalUrl ?? firstUrl,
          pages: [{ url: firstUrl, report: first }],
          discoveredUrls: [firstUrl],
          truncated: false,
          discovery: emptyDiscovery(),
          error: first.error,
        }
      }

      // The first page is measured before discovery, so the total is
      // not known yet: report the count honestly without a total.
      // Only genuinely measured pages move this count: a page that
      // lands failed is recorded in `pages` but was not measured, so
      // it must not count as "measured" (L4).
      let pagesMeasured = 1
      await emit({ pagesMeasured, currentStep: 'discovering' })

      const { robots, sitemap } = await this.discoveryLoader(first.page.finalUrl)
      const discovery: SiteAuditDiscovery = {
        robotsFound: robots.found,
        robots,
        sitemapFound: sitemap.found,
        sitemapDocuments: sitemap.documents,
        sitemapUrls: sitemap.urls,
        sitemapPageCount: sitemap.urls.length,
      }


      const sitemapQueue = sitemap.urls
        .filter(url => url !== first.page!.finalUrl)
        .filter(url => isAllowedByRobots(url, robots))
      const linkedQueue = extractInternalLinks(first.page.html, first.page.finalUrl, robots)
        .filter(url => url !== first.page!.finalUrl)

      const queue = [...new Set([...sitemapQueue, ...linkedQueue])].slice(0, maxPages - 1)
      // Only pages the crawl was actually allowed to measure count
      // towards the discovered total: a robots-disallowed sitemap URL
      // is never queued, so counting it here tripped `truncated` on
      // runs that never came near the page limit (L4). Linked pages
      // are already robots-filtered by extractInternalLinks, and the
      // M3 merge below filters the same way.
      const allDiscovered = [...new Set([first.page.finalUrl, ...sitemap.urls.filter(url => isAllowedByRobots(url, robots)), ...linkedQueue])]
      // Depth-1 discovery only seeds the total: every measured page's
      // links are merged in as the run proceeds (M3), so the total
      // covers pages reachable from any measured page, not just the
      // homepage's links. Counting only — the measurement queue is
      // unchanged, so no page is measured that was not queued here.
      const discovered = new Set(allDiscovered.filter(url => sameOrigin(url, first.page!.finalUrl)))
      const pages: SitePageResult[] = [{ url: first.page.finalUrl, report: first }]
      // Discovery has built the queue, so the total the run plans to
      // measure is now known: the first page plus the queued pages.
      const pagesTotal = 1 + queue.length
      await emit({ pagesMeasured, pagesTotal, currentStep: 'measuring' })
      let cursor = 0

      const worker = async () => {
        while (true) {
          const index = cursor++
          if (index >= queue.length || pages.length >= maxPages) return

          const url = queue[index]
          try {
            const safe = await assertPublicTarget(url)
            if (!isAllowedByRobots(safe.href, robots)) continue
            const report = await auditPage(safe.href)
            pages.push({ url: safe.href, report })
            // Only a completed report with a page snapshot counts as
            // measured — the same measured/failed split toResult
            // applies when the run is saved. A failed page stays in
            // `pages` (the run records it as failed) but leaves the
            // progress count where it was (L4).
            if (report.run.status === 'completed' && report.page) pagesMeasured++
            // Merge this measured page's links into the discovered
            // total (M3): the page's HTML is already in hand, so this
            // costs no extra fetch. A failed page has no page
            // snapshot, so it contributes nothing.
            if (report.page) {
              for (const link of extractInternalLinks(report.page.html, report.page.finalUrl, robots)) {
                discovered.add(link)
              }
            }
          } catch (error) {
            // assertPublicTarget is the only call here that throws, and
            // it throws AuditSecurityError for a URL the guard deliberately
            // blocked. That is not a navigation failure and it will fail
            // the same way on every retry, so it keeps its
            // security-blocked identity and is marked non-retryable —
            // the same convention the page engine applies in engine.ts.
            // Any other error keeps the old navigation_failed label.
            const blocked = error instanceof AuditSecurityError
            const blockedCode = error instanceof AuditSecurityError ? error.code : undefined
            pages.push({
              url,
              report: {
                engineVersion: first.engineVersion,
                run: {
                  id: crypto.randomUUID(),
                  status: 'failed',
                  startedAt: new Date().toISOString(),
                  completedAt: new Date().toISOString(),
                  durationMs: 0,
                },
                evidence: [],
                measurements: [],
                checks: [],
                findings: [],
                error: {
                  code: blocked ? blockedCode ?? 'security_blocked' : 'navigation_failed',
                  message: error instanceof Error ? error.message : 'Page audit failed.',
                  // A queued page whose hostname does not resolve may
                  // resolve on a later run; invalid URLs and security
                  // blocks will not.
                  recoverable: !blocked || blockedCode === 'dns_failure',
                },
              },
            })
          }
          // One emit per page that lands: a retried page reports once,
          // when auditPage returns, never per attempt. Only measured
          // pages move pagesMeasured — a failed page leaves the count
          // where it was (L4).
          await emit({ pagesMeasured, pagesTotal, currentStep: 'measuring' })
        }
      }

      await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker))
      pages.sort((a, b) => a.url.localeCompare(b.url))
      const completedAt = new Date().toISOString()

      return {
        engineVersion: first.engineVersion,
        run: {
          id: crypto.randomUUID(),
          status: 'completed',
          startedAt,
          completedAt,
          durationMs: Math.round(performance.now() - started),
        },
        requestedUrl: firstUrl,
        finalUrl: first.page.finalUrl,
        pages,
        discoveredUrls: [...discovered],
        // Only "we know of pages we did not measure" counts: the old
        // queue-full disjunct fired whenever the queue was full, even
        // when the site had exactly maxPages pages. `discovered` holds
        // only robots-allowed pages (L4), so a robots-excluded page
        // that was never going to be measured cannot trip this — the
        // flag fires only when the crawl stopped at the page limit
        // with measurable pages left.
        truncated: discovered.size > pages.length,
        discovery,
      }
    } catch (error) {
      return failedSiteReport(request.url, startedAt, started, error)
    }
  }
}
