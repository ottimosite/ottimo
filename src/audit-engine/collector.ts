import { chromium, type Browser } from 'playwright'
import axe from 'axe-core'
import { assertPublicTarget, assertRedirectTarget } from './security'
import { computeCls, computeInp } from './web-vitals'
import { runInteractionPass } from './interaction-pass'
import type { AuditRequest, PageSnapshot, ResourceSnapshot } from './types'

const MAX_HTML_BYTES = 5 * 1024 * 1024
const MAX_RESOURCES = 500
const USER_AGENT = 'OttimoAuditEngine/0.1 (+https://ottimo-site.netlify.app/)'

export interface PageCollector {
  collect(request: AuditRequest): Promise<PageSnapshot>
}
const axeSource = axe.source

export type BrowserFactory = () => Promise<Browser>

type BrowserMetrics = {
  lcpMs?: number
}

// Raw performance entries for the Core Web Vitals calculations. Read
// twice: once after load (the fallback if the interaction pass kills
// the page) and once after the interaction pass (the full lifetime
// entries, which is what CLS and INP are computed from). Self-contained
// so Playwright can serialise it into the page.
export const readVitalEntries = () => ({
  layoutShiftEntries: (performance.getEntriesByType('layout-shift') as Array<PerformanceEntry & { value?: number; hadRecentInput?: boolean }>).map(entry => ({
    startTime: entry.startTime,
    value: entry.value ?? 0,
    hadRecentInput: entry.hadRecentInput ?? false,
  })),
  eventEntries: (performance.getEntriesByType('event') as Array<PerformanceEntry & { duration?: number; interactionId?: number }>).map(entry => ({
    startTime: entry.startTime,
    duration: entry.duration ?? 0,
    interactionId: entry.interactionId,
  })),
})

// Load-phase page metrics (navigation timing, paint, LCP, title).
// Self-contained, like readVitalEntries: it must not reference any
// module-scope value — Playwright serialises only this function into
// the page, so anything it closes over does not exist there. This was
// a live bug: the callback used to call readVitalEntries() inline,
// and every audit failed with "readVitalEntries is not defined".
// The load-phase vital entries are read separately, in their own
// evaluate call, and merged with these metrics in Node.
export const readLoadPhaseMetrics = () => {
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  const paint = performance.getEntriesByName('first-contentful-paint')[0]
  const metrics = (window as Window & { __ottimoMetrics?: BrowserMetrics }).__ottimoMetrics
  return {
    timing: {
      dnsMs: nav ? nav.domainLookupEnd - nav.domainLookupStart : undefined,
      connectionMs: nav ? nav.connectEnd - nav.connectStart : undefined,
      requestMs: nav ? nav.responseEnd - nav.requestStart : undefined,
      ttfbMs: nav ? nav.responseStart - nav.requestStart : undefined,
      domContentLoadedMs: nav?.domContentLoadedEventEnd,
      loadMs: nav?.loadEventEnd,
      fcpMs: paint?.startTime,
      lcpMs: metrics?.lcpMs,
      transferSize: nav?.transferSize,
      encodedBodySize: nav?.encodedBodySize,
      decodedBodySize: nav?.decodedBodySize,
    },
    title: document.title.trim(),
    language: document.documentElement.lang || undefined,
    secureContext: window.isSecureContext,
  }
}

export class PlaywrightPageCollector implements PageCollector {
  constructor(private readonly browserFactory: BrowserFactory = () => chromium.launch({ headless: true })) {}

  async collect(request: AuditRequest): Promise<PageSnapshot> {
    const target = await assertPublicTarget(request.url)
    const browser: Browser = await this.browserFactory()
    const page = await browser.newPage({
      viewport: request.viewport ?? { width: 1365, height: 900 },
      userAgent: USER_AGENT,
    })
    const resources = new Map<string, ResourceSnapshot>()
    const failures: Array<{ url: string; errorText: string }> = []
    const redirects = [target.href]

    // While the synthetic interaction pass runs, no document navigation
    // may leave the audited page: a button whose handler navigates (or a
    // form that submits despite the candidate filter) is aborted instead
    // of followed. Subresource validation below is unaffected.
    let interactionPassActive = false

    await page.route('**/*', async route => {
      const requestEvent = route.request()
      if (requestEvent.isNavigationRequest() && requestEvent.resourceType() === 'document') {
        if (interactionPassActive) {
          await route.abort()
          return
        }
        // Navigation documents keep the existing fail-closed behaviour: a
        // throw means the route is never continued and the navigation fails.
        await assertRedirectTarget(requestEvent.url())
        await route.continue()
        return
      }
      // Every other routed request is a subresource (script, image,
      // stylesheet, XHR/fetch, ...). Validate it against the same rules as
      // navigation documents and abort it on failure, so an audited page
      // cannot make the worker fetch an internal URL (e.g. the cloud
      // metadata endpoint or loopback) through its subresources. The abort
      // produces a uniform request-failed entry — no status, timing or
      // body — so the report carries no reachability signal for the
      // blocked target. Non-HTTP(S) targets (data:, blob:, ...) never
      // reach the network, so they are left alone.
      const rawUrl = requestEvent.url()
      if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
        try {
          await assertRedirectTarget(rawUrl)
        } catch {
          await route.abort()
          return
        }
      }
      await route.continue()
    })

    await page.addInitScript(() => {
      // Only LCP is collected in-page. CLS and INP are computed in Node
      // from the raw performance entries (see the captured evaluate
      // below): the old in-page code summed every layout shift and took
      // the maximum event duration, neither of which is the metric the
      // name claims. FCP/LCP collection is unchanged.
      const state = { lcpMs: undefined as number | undefined }
      ;(window as Window & { __ottimoMetrics?: typeof state }).__ottimoMetrics = state
      try {
        new PerformanceObserver(list => {
          const entries = list.getEntries() as PerformanceEntry[]
          const last = entries.at(-1)
          if (last) state.lcpMs = last.startTime
        }).observe({ type: 'largest-contentful-paint', buffered: true })
      } catch { state.lcpMs = undefined }
    })

    await page.addInitScript({ content: axeSource })

    page.on('response', response => {
      if (resources.size >= MAX_RESOURCES) return
      const type = response.request().resourceType()
      if (type === 'document' && !redirects.includes(response.url())) redirects.push(response.url())
      resources.set(response.url(), {
        url: response.url(),
        type,
        status: response.status(),
        contentType: response.headers()['content-type'],
      })
    })
    page.on('requestfailed', event => {
      failures.push({
        url: event.url(),
        errorText: event.failure()?.errorText ?? 'Unknown network failure',
      })
    })

    try {
      const timeoutMs = request.timeoutMs ?? 10_000
      const response = await page.goto(target.href, {
        waitUntil: 'domcontentloaded',
        timeout: timeoutMs,
      })
      // Do not make audit completion depend on an indefinitely quiet network. Modern
      // sites can keep analytics, ads, or live connections open for the lifetime of
      // the page. Give the page a short settling window, but keep the request bounded.
      await page.waitForLoadState('networkidle', {
        timeout: Math.min(2_000, Math.max(250, Math.floor(timeoutMs / 4))),
      }).catch(() => undefined)
      // A browser crash during the settling window used to surface only later,
      // as the cryptic "page.content: Target page, context or browser has been
      // closed" — the networkidle rejection above is swallowed, so the first
      // visible symptom was the next call on a dead page. Fail fast here with
      // a clear, retryable error instead: the site engine retries a page
      // whose browser died mid-load, and the user sees plain language.
      if (page.isClosed() || !browser.isConnected()) {
        throw new Error('The browser closed while loading the page.')
      }
      if (!response) throw new Error('The browser did not receive a document response.')

      const html = await page.content()
      if (new TextEncoder().encode(html).byteLength > MAX_HTML_BYTES) {
        throw new Error("The target HTML exceeds the collection limit.")
      }

      // Load-phase metrics and entries. The entries are read in a
      // separate evaluate call (merged below): the metrics callback
      // cannot call readVitalEntries — Playwright serialises only the
      // callback, so the module-scope helper does not exist in the
      // page. The load-phase entries are the fallback if the
      // interaction pass kills the page before the full-lifetime
      // read below.
      const captured = {
        ...(await page.evaluate(readLoadPhaseMetrics)),
        ...(await page.evaluate(readVitalEntries)),
      }

      const resourceMetrics = await page.evaluate(() => {
        const entries = performance.getEntriesByType('resource') as Array<PerformanceResourceTiming & { initiatorType?: string }>
        return entries.map(entry => ({
          url: entry.name,
          durationMs: entry.duration,
          transferSize: entry.transferSize,
          encodedBodySize: entry.encodedBodySize,
          decodedBodySize: entry.decodedBodySize,
          initiatorType: entry.initiatorType,
        }))
      })

      for (const metric of resourceMetrics.slice(0, 500)) {
        const resource = resources.get(metric.url)
        if (resource) Object.assign(resource, metric)
      }

      const intelligence = await page.evaluate(() => {
        const text = document.documentElement.innerHTML
        const scripts = [...document.scripts].map(s => s.src).filter(Boolean)
        const links = [...document.querySelectorAll('link')].map(l => ({ rel: l.rel, href: l.href, type: l.type })).filter(x => x.href)
        const meta = (name: string) => document.querySelector('meta[name="' + name + '"]')?.getAttribute('content') ?? undefined
        const property = (name: string) => document.querySelector('meta[property="' + name + '"]')?.getAttribute('content') ?? undefined
        const technology: Array<{name:string;category:'cms'|'framework'|'analytics'|'hosting'|'cdn'|'library'|'commerce';confidence:'high'|'medium'|'low';evidence:string}> = []
        const add = (name:string, category: typeof technology[number]['category'], evidence:string, confidence: typeof technology[number]['confidence'] = 'medium') => { if (!technology.some(t => t.name === name)) technology.push({name, category, confidence, evidence}) }
        if (text.includes('wp-content/') || text.includes('wp-includes/')) add('WordPress','cms','wp-content/wp-includes paths detected','high')
        if (scripts.some(s => /googletagmanager|google-analytics/i.test(s))) add('Google Analytics / Tag Manager','analytics','Google analytics/tag manager script URL detected','high')
        if (scripts.some(s => /react/i.test(s)) || /data-reactroot|__NEXT_DATA__/.test(text)) add('React','framework','React markers detected in rendered document','medium')
        if (scripts.some(s => /shopify/i.test(s)) || /cdn\.shopify\.com/i.test(text)) add('Shopify','commerce','Shopify CDN/script marker detected','high')
        if (links.some(l => /cloudflare/i.test(l.href)) || scripts.some(s => /cloudflare/i.test(s))) add('Cloudflare','cdn','Cloudflare asset marker detected','medium')
        const jsonLd = [...document.querySelectorAll('script[type="application/ld+json"]')].length
        const canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null
        let canonicalUrl: string | undefined
        let canonicalNormalised = false
        let canonicalSameOrigin: boolean | undefined
        if (canonical?.getAttribute('href')?.trim()) {
          try {
            const resolved = new URL(canonical.getAttribute('href')!.trim(), location.href)
            resolved.hash = ''
            canonicalUrl = resolved.href
            canonicalNormalised = true
            canonicalSameOrigin = resolved.origin === location.origin
          } catch { canonicalUrl = undefined }
        }
        return {
          technology,
          searchVisibility: { titlePresent: !!document.title.trim(), titleLength: document.title.trim().length || undefined, metaDescriptionPresent: !!meta('description'), metaDescriptionLength: meta('description')?.length || undefined, canonicalPresent: !!canonical, canonicalUrl, canonicalSameOrigin, canonicalNormalised, h1Count: document.querySelectorAll('h1').length, structuredDataCount: jsonLd, openGraphPresent: !!property('og:title'), twitterCardPresent: !!meta('twitter:card'), sitemapLinked: links.some(l => /sitemap/i.test(l.href)) },
          socialPresence: { profiles: [...document.querySelectorAll('a[href]')].map(a => (a as HTMLAnchorElement).href).filter(h => /facebook\\.com|instagram\\.com|linkedin\\.com|x\\.com|twitter\\.com|youtube\\.com|tiktok\\.com/i.test(h)).slice(0,20), shareMetadata: ['og:title','og:description','og:image','twitter:card'].filter(p => p.startsWith('og:') ? !!property(p) : !!meta(p)), socialScripts: scripts.filter(s => /facebook|instagram|linkedin|twitter|tiktok|pinterest/i.test(s)).slice(0,20) }
        }
      })

      const axeResults = await page.evaluate(async () => {
        const win = window as Window & { axe?: { run: () => Promise<{ violations: Array<{ id: string; impact?: string; help: string; description: string; nodes: Array<{ target: string[]; html?: string; failureSummary?: string }> }> }> } }
        return win.axe ? await win.axe.run() : null
      })

      const accessibility = {
        violations: axeResults?.violations ?? [],
      }

      // Synthetic interaction pass: drive a bounded set of safe, scripted
      // interactions so INP can be measured in the lab instead of reported
      // as unavailable. It runs last, after every load measurement, so it
      // cannot pollute LCP/FCP or the accessibility run. A pass failure
      // must not fail the audit — the load-phase entries are the fallback.
      let interactionsCompleted = 0
      interactionPassActive = true
      try {
        const pass = await runInteractionPass(page)
        interactionsCompleted = pass.completed
      } catch {
        interactionsCompleted = 0
      } finally {
        interactionPassActive = false
      }

      // CLS is the largest layout-shift session window over the page
      // lifetime (load + interaction pass); INP is the estimated p98
      // longest interaction. The entries are read after the pass so both
      // phases are included. If the pass killed the page, fall back to
      // the load-phase entries captured above.
      let vitalEntries = {
        layoutShiftEntries: captured.layoutShiftEntries,
        eventEntries: captured.eventEntries,
      }
      let readPostPassEntries = false
      try {
        vitalEntries = await page.evaluate(readVitalEntries)
        readPostPassEntries = true
      } catch {
        // The browser is gone — the load-phase entries stand.
      }
      const cls = computeCls(vitalEntries.layoutShiftEntries)
      const inpMs = computeInp(vitalEntries.eventEntries)
      // INP is synthetic only when the pass actually produced the
      // interactions it was computed from, i.e. the post-pass read
      // succeeded and the pass completed at least one interaction.
      // With no interactions the value stays undefined and is reported
      // unavailable downstream.
      const inpSynthetic = inpMs !== undefined && readPostPassEntries && interactionsCompleted > 0

      // The snapshot is already captured: a close failure here must not
      // discard a measured page.
      try { await browser.close() } catch { /* The browser is already gone. */ }
      return {
        requestedUrl: target.href,
        finalUrl: page.url(),
        status: response.status(),
        statusText: response.statusText(),
        contentType: response.headers()['content-type'] ?? '',
        redirectChain: redirects,
        html,
        title: captured.title,
        language: captured.language,
        secureContext: captured.secureContext,
        timing: { ...captured.timing, cls, inpMs, inpSynthetic, inpInteractions: interactionsCompleted },
        resources: [...resources.values()],
        requestFailures: failures,
        accessibility,
        technology: intelligence.technology,
        searchVisibility: intelligence.searchVisibility,
        socialPresence: intelligence.socialPresence,
      }
    } catch (error) {
      // A close failure must not mask the original error — in particular
      // when the browser already crashed, which is exactly the failure
      // being reported.
      try { await browser.close() } catch { /* The browser is already gone. */ }
      throw error
    }
  }
}
