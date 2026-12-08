import chromium from '@sparticuz/chromium'
import { chromium as playwrightChromium } from 'playwright'
import { AuditEngine, PlaywrightPageCollector, SiteAuditEngine } from '../audit-engine'
import type { AuditCategory, AuditProgressCallback } from '../audit-engine'
import { clampAuditLimits } from './audit-safety'
import type { AuditReport } from '../audit-engine/types'

/**
 * The audit worker runs on the Netlify free plan's 1024 MB default:
 * configuring function memory needs a Pro plan, so the worker must fit
 * in 1024 MB. Two things keep it there: one Chromium browser at a time
 * (the collector launches a fresh browser per page, so concurrency 2
 * meant two full browsers alive at once), and a low-memory Chromium
 * launch (below). Coverage is unchanged: still up to 10 pages across
 * the four measured areas; a serial audit stays well inside the 300 s
 * function timeout.
 */
export const SERVER_AUDIT_CONCURRENCY = 1

const LOW_MEMORY_CHROMIUM_ARGS = [
  // Lambda/Netlify Functions give Chromium only a tiny /dev/shm; using
  // it for shared memory is the classic cause of page.goto
  // ERR_INSUFFICIENT_RESOURCES — write shared memory to /tmp instead.
  '--disable-dev-shm-usage',
  // Nothing the audit collects needs a GPU, canvas or WebGL (DOM,
  // performance observers and axe-core only), so drop GPU work entirely.
  '--disable-gpu',
  '--mute-audio',
  '--disable-background-networking',
] as const

/**
 * Launch flags for the server Chromium: @sparticuz/chromium's defaults
 * with the graphics stack switched off (the audit needs no WebGL, and
 * the software-GL fallback is memory-hungry) plus the low-memory flags
 * above. The local-dev path uses stock Playwright and is unaffected.
 */
export function serverChromiumLaunchArgs(): string[] {
  chromium.setGraphicsMode = false
  const args = [...chromium.args]
  for (const flag of LOW_MEMORY_CHROMIUM_ARGS) {
    if (!args.includes(flag)) args.push(flag)
  }
  return args
}

export interface ServerSiteAuditReport {
  run: AuditReport['run']
  requestedUrl: string
  finalUrl: string
  pages: Array<{ url: string; report: AuditReport }>
  discoveredUrls: string[]
  truncated: boolean
  discovery: {
    robotsFound: boolean
    sitemapFound: boolean
    sitemapPageCount: number
    sitemapDocuments: string[]
    sitemapUrls: string[]
    robots: { found: boolean; sitemaps: string[]; disallow: string[]; allow: string[] }
  }
  error?: AuditReport['error']
}

export async function runSiteAudit(
  url: string,
  categories: AuditCategory[],
  options: { timeoutMs?: number; maxPages?: number; onProgress?: AuditProgressCallback } = {},
): Promise<ServerSiteAuditReport> {
  const limits = clampAuditLimits({ maxPages: options.maxPages, timeoutMs: options.timeoutMs, maxConcurrency: SERVER_AUDIT_CONCURRENCY })
  const pageEngine = new AuditEngine(
    new PlaywrightPageCollector(async () => {
      if (process.env.NETLIFY_DEV || process.env.OTTIMO_LOCAL_AUDIT === 'true') {
        return playwrightChromium.launch({ headless: true })
      }

      return playwrightChromium.launch({
        executablePath: await chromium.executablePath(),
        args: serverChromiumLaunchArgs(),
        headless: true,
      })
    }),
  )

  return new SiteAuditEngine(pageEngine).audit({
    url,
    categories,
    timeoutMs: limits.timeoutMs,
    maxPages: limits.maxPages,
    concurrency: limits.maxConcurrency,
    onProgress: options.onProgress,
  })
}
