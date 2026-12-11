import { chromium, type Browser } from 'playwright'
import axe from 'axe-core'
import { assertPublicTarget, assertRedirectTarget } from './security'
import { computeCls, computeInp } from './web-vitals'
import { discoverAiReadiness } from './discovery'
import { runInteractionPass } from './interaction-pass'
import type { AiReadinessProfile, AuditRequest, PageSnapshot, ResourceSnapshot } from './types'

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

// In-page observers for the Core Web Vitals, installed via
// addInitScript before navigation (see collect()). Self-contained —
// Playwright serialises this function into the page, so it must not
// reference any module-scope value.
//
// 'event' and 'layout-shift' entries are NEVER returned by
// performance.getEntriesByType() — MDN lists them as observer-only —
// so reading them from the timeline buffer always returned [].
// That is why INP was "Not measured" on every audit, not just
// link-only pages: the synthetic pass drove real interactions, but
// the entries were never read (and CLS 0.000 on the live audits was
// the same hole, not proof of no shifts). The observers below record
// plain values into window state as entries arrive, and
// readVitalEntries reads that state back in Node. This is the same
// mechanism the web-vitals reference library uses, and the same
// pattern as the LCP observer that already lived here.
export function installPageObservers(): void {
  const win = window as Window & {
    __ottimoMetrics?: { lcpMs?: number }
    __ottimoVitalEntries?: {
      layoutShift: Array<{ startTime: number; value: number; hadRecentInput: boolean }>
      event: Array<{ startTime: number; duration: number; interactionId?: number }>
    }
  }
  const metrics = { lcpMs: undefined as number | undefined }
  win.__ottimoMetrics = metrics
  // Chromium's resource-timing buffer holds 150 entries by default;
  // past that, entries are silently never recorded, so on heavy pages
  // the collector's read (sliced at 500, matching MAX_RESOURCES) saw
  // only the first 150 resources' timings. Raise the buffer to the
  // collector's cap before navigation. 500 is hardcoded: this
  // function is serialised into the page and cannot reference
  // module-scope constants. Pages beyond 500 resources still
  // truncate at the collector cap — a coverage limit, not hidden.
  try { performance.setResourceTimingBufferSize(500) } catch { /* Buffer stays at the browser default. */ }
  try {
    new PerformanceObserver(list => {
      const entries = list.getEntries() as PerformanceEntry[]
      const last = entries.at(-1)
      if (last) metrics.lcpMs = last.startTime
    }).observe({ type: 'largest-contentful-paint', buffered: true })
  } catch { metrics.lcpMs = undefined }
  const vital = {
    layoutShift: [] as Array<{ startTime: number; value: number; hadRecentInput: boolean }>,
    event: [] as Array<{ startTime: number; duration: number; interactionId?: number }>,
  }
  win.__ottimoVitalEntries = vital
  try {
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean }
        vital.layoutShift.push({
          startTime: shift.startTime,
          value: shift.value ?? 0,
          hadRecentInput: shift.hadRecentInput ?? false,
        })
      }
    }).observe({ type: 'layout-shift', buffered: true })
  } catch { /* Observer unavailable — entries stay empty. */ }
  try {
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        const event = entry as PerformanceEntry & { duration?: number; interactionId?: number }
        vital.event.push({
          startTime: event.startTime,
          duration: event.duration ?? 0,
          interactionId: event.interactionId,
        })
      }
    // durationThreshold is not in this TS version's
    // PerformanceObserverInit type, but Chrome supports it: without
    // durationThreshold: 0, short interactions are not reported, and
    // INP stays undefined on pages whose handlers are fast (the
    // mobile e2e tests failed exactly this way when it was removed).
    }).observe({
      type: 'event',
      buffered: true,
      durationThreshold: 0,
    } as PerformanceObserverInit)
  } catch { /* Observer unavailable — entries stay empty. */ }
}

// Raw performance entries for the Core Web Vitals calculations, as
// recorded by installPageObservers. Read twice: once after load (the
// fallback if the interaction pass kills the page) and once after the
// interaction pass (the full lifetime entries, which is what CLS and
// INP are computed from). Self-contained so Playwright can serialise
// it into the page. If the observers were never installed, the
// entries are empty — CLS 0 and INP unavailable — never a failure.
export const readVitalEntries = () => {
  const vital = (window as Window & {
    __ottimoVitalEntries?: {
      layoutShift: Array<{ startTime: number; value: number; hadRecentInput: boolean }>
      event: Array<{ startTime: number; duration: number; interactionId?: number }>
    }
  }).__ottimoVitalEntries
  return {
    layoutShiftEntries: [...(vital?.layoutShift ?? [])],
    eventEntries: [...(vital?.event ?? [])],
  }
}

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

// Page intelligence: technology signals, search visibility and social
// presence, read from the rendered document. Self-contained, like
// readLoadPhaseMetrics: it must not reference any module-scope value —
// Playwright serialises only this function into the page, so anything
// it closes over does not exist there. Exported (rather than inline)
// so the detection logic can be unit-tested with a stubbed document.
export const readPageIntelligence = () => {
  const text = document.documentElement.innerHTML
  const scripts = [...document.scripts].map(s => s.src).filter(Boolean)
  const links = [...document.querySelectorAll('link')].map(l => ({ rel: l.rel, href: l.href, type: l.type })).filter(x => x.href)
  const meta = (name: string) => document.querySelector('meta[name="' + name + '"]')?.getAttribute('content') ?? undefined
  const property = (name: string) => document.querySelector('meta[property="' + name + '"]')?.getAttribute('content') ?? undefined
  const technology: Array<{name:string;category:'cms'|'framework'|'analytics'|'hosting'|'cdn'|'library'|'commerce';confidence:'high'|'medium'|'low';evidence:string}> = []
  const add = (name:string, category: typeof technology[number]['category'], evidence:string, confidence: typeof technology[number]['confidence'] = 'medium') => { if (!technology.some(t => t.name === name)) technology.push({name, category, confidence, evidence}) }
  // A script URL counts as a React signal only when the React library
  // itself is the file being loaded — "react" (or "react-dom") as a
  // distinct token in the filename, optionally versioned. A bare
  // substring match also fires on unrelated names such as
  // interactive.js, reactor.js or preact.min.js.
  const scriptFileName = (url: string) => url.split(/[?#]/)[0].split('/').pop() ?? ''
  const isReactScript = (url: string) => /(?:^|[^A-Za-z0-9])react(?:-dom)?(?:[.\-@]|$)/i.test(scriptFileName(url))
  // Same filename/token discipline as the React check above, generalised:
  // a library counts only when its name is a distinct token in the file
  // being loaded, optionally versioned — never a bare substring, so
  // e.g. myvueapp.js is not Vue and myjquery.js is not jQuery.
  const fileToken = (url: string, token: string) => new RegExp('(?:^|[^A-Za-z0-9])' + token + '(?:[.\\-@]|$)', 'i').test(scriptFileName(url))
  if (text.includes('wp-content/') || text.includes('wp-includes/')) add('WordPress','cms','wp-content/wp-includes paths detected','high')
  // Tightened (was a bare substring on the whole script URL): a genuine
  // Google Analytics / Tag Manager load comes from a Google host, or is
  // a file actually named gtag / google-analytics / googletagmanager.
  // A self-hosted proxy serving gtag.js still counts; an unrelated file
  // that merely mentions the name in its path does not.
  if (scripts.some(s => /googletagmanager\.com|google-analytics\.com/i.test(s) || fileToken(s, 'gtag') || fileToken(s, 'google-analytics') || fileToken(s, 'googletagmanager'))) add('Google Analytics / Tag Manager','analytics','Google analytics/tag manager script URL detected','high')
  const hasNextData = /__NEXT_DATA__/.test(text)
  if (scripts.some(isReactScript) || /data-reactroot/.test(text) || hasNextData) add('React','framework','React markers detected in rendered document','medium')
  // Next.js is split out from React: __NEXT_DATA__ and _next/static
  // evidence Next.js. __NEXT_DATA__ still reports React too, because a
  // Next.js app genuinely is a React app; a _next/static chunk path on
  // its own evidences only the framework, not the React library file.
  if (hasNextData || scripts.some(s => /\/_next\/static\//i.test(s)) || text.includes('/_next/static/')) add('Next.js','framework','Next.js markers detected in rendered document','medium')
  if (text.includes('wp-content/plugins/woocommerce') || scripts.some(s => s.includes('wp-content/plugins/woocommerce') || fileToken(s, 'woocommerce'))) add('WooCommerce','commerce','WooCommerce plugin paths/script detected','high')
  if (scripts.some(s => fileToken(s, 'vue')) || /data-v-[0-9a-f]+\s*=|__vue__/.test(text)) add('Vue','framework','Vue markers detected in rendered document','medium')
  if (scripts.some(s => fileToken(s, 'angular')) || /ng-version\s*=|ng-app/.test(text)) add('Angular','framework','Angular markers detected in rendered document','medium')
  if (scripts.some(s => fileToken(s, 'svelte')) || /__sveltekit_/.test(text)) add('Svelte','framework','Svelte markers detected in rendered document','medium')
  if (scripts.some(s => /\/_nuxt\//i.test(s)) || text.includes('/_nuxt/') || /__NUXT__/.test(text)) add('Nuxt','framework','Nuxt.js markers detected in rendered document','medium')
  // Astro and Netlify use distinctive build/hosting paths, never bare
  // name substrings: /_astro/ assets or an Astro generator meta tag,
  // and /.netlify/ hosting paths. A page merely mentioning either name
  // in prose or in an unrelated filename is not evidence.
  if (scripts.some(s => /\/_astro\//i.test(s)) || links.some(l => /\/_astro\//i.test(l.href)) || text.includes('/_astro/') || /^astro\b/i.test(meta('generator') ?? '')) add('Astro','framework','Astro markers detected in rendered document','medium')
  if (scripts.some(s => /\/\.netlify\//i.test(s)) || links.some(l => /\/\.netlify\//i.test(l.href)) || text.includes('/.netlify/')) add('Netlify','hosting','Netlify hosting paths detected','medium')
  if (scripts.some(s => fileToken(s, 'jquery'))) add('jQuery','library','jQuery library file detected','medium')
  const styleAssets = links.map(l => l.href)
  if ([...scripts, ...styleAssets].some(u => /cdn\.tailwindcss\.com/i.test(u) || fileToken(u, 'tailwind'))) add('Tailwind','framework','Tailwind CDN/stylesheet detected','medium')
  if ([...scripts, ...styleAssets].some(u => fileToken(u, 'bootstrap'))) add('Bootstrap','library','Bootstrap CSS/JS file detected','medium')
  // Tightened (was a bare substring on the whole URL): a genuine Shopify
  // signal is a shopify.com / myshopify.com host, or a file actually
  // named shopify. Left as-is in shape otherwise — the text check keeps
  // the cdn.shopify.com host match it already had.
  if (scripts.some(s => /cdn\.shopify\.com|myshopify\.com/i.test(s) || fileToken(s, 'shopify')) || /cdn\.shopify\.com|myshopify\.com/i.test(text)) add('Shopify','commerce','Shopify CDN/script marker detected','high')
  // Tightened (was a bare substring on the whole URL): a genuine
  // Cloudflare signal is a cloudflare.com host, a /cdn-cgi/ path, or a
  // file actually named cloudflare.
  if (links.some(l => /cloudflare\.com/i.test(l.href) || /\/cdn-cgi\//i.test(l.href) || fileToken(l.href, 'cloudflare')) || scripts.some(s => /cloudflare\.com/i.test(s) || /\/cdn-cgi\//i.test(s) || fileToken(s, 'cloudflare'))) add('Cloudflare','cdn','Cloudflare asset marker detected','medium')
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
    socialPresence: { profiles: [...document.querySelectorAll('a[href]')].map(a => (a as HTMLAnchorElement).href).filter(h => /facebook\.com|instagram\.com|linkedin\.com|x\.com|twitter\.com|youtube\.com|tiktok\.com/i.test(h)).slice(0,20), shareMetadata: ['og:title','og:description','og:image','twitter:card'].filter(p => p.startsWith('og:') ? !!property(p) : !!meta(p)), socialScripts: scripts.filter(s => /facebook|instagram|linkedin|twitter|tiktok|pinterest/i.test(s)).slice(0,20) }
  }
}

export class PlaywrightPageCollector implements PageCollector {
  constructor(private readonly browserFactory: BrowserFactory = () => chromium.launch({ headless: true })) {}

  // One site audit reuses one collector instance, so the site-level
  // llms.txt/robots.txt fetch happens once per origin per audit, not
  // once per page. The cache is keyed by origin: a collector reused
  // for a different origin fetches that origin's files instead.
  private aiReadinessCache: { origin: string; promise: Promise<AiReadinessProfile> } | null = null

  private getAiReadiness(origin: string): Promise<AiReadinessProfile> {
    if (this.aiReadinessCache?.origin !== origin) {
      this.aiReadinessCache = {
        origin,
        promise: discoverAiReadiness(origin).catch(() => ({ llmsTxt: null, robots: null })),
      }
    }
    return this.aiReadinessCache.promise
  }

  async collect(request: AuditRequest): Promise<PageSnapshot> {
    const target = await assertPublicTarget(request.url)
    const browser: Browser = await this.browserFactory()
    // Route at CONTEXT level, not page level, and block service
    // workers (Paladin F4b): page.route covers only that page, so a
    // popup (window.open) or a service-worker fetch could reach
    // loopback/internal targets the SSRF guard exists to block.
    // context.route covers every page in the context including
    // popups; serviceWorkers: 'block' stops SW registration outright,
    // so no SW fetch can bypass routing.
    const context = await browser.newContext({
      viewport: request.viewport ?? { width: 1365, height: 900 },
      userAgent: USER_AGENT,
      serviceWorkers: 'block',
    })
    const page = await context.newPage()
    const resources = new Map<string, ResourceSnapshot>()
    const failures: Array<{ url: string; errorText: string }> = []
    const redirects = [target.href]

    // A failed request never fires a `response` event, so without this
    // the resource would be invisible to every rule that reads the
    // resource list (including the failed-resource count). Shared by
    // the HTTP requestfailed listener and the WebSocket socketerror
    // listener below.
    const recordFailedResource = (url: string, errorText: string, type: string) => {
      failures.push({ url, errorText })
      const existing = resources.get(url)
      if (existing) {
        existing.failed = true
      } else if (resources.size < MAX_RESOURCES) {
        resources.set(url, { url, type, failed: true })
      }
    }

    // While the synthetic interaction pass runs, no document navigation
    // may leave the audited page: a button whose handler navigates (or a
    // form that submits despite the candidate filter) is aborted instead
    // of followed. Subresource validation below is unaffected.
    let interactionPassActive = false

    await context.route('**/*', async route => {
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

    // WebSocket connections bypass HTTP routing entirely — Playwright only
    // routes HTTP(S) requests there — so a page could otherwise open a
    // WebSocket to an internal URL (the cloud metadata endpoint,
    // loopback) that the HTTP subresource validation above would have
    // aborted. Validate the handshake target with the same guard,
    // mapping ws(s) to the equivalent http(s) URL first: the guard only
    // accepts HTTP(S), and it judges the host and port, which are
    // identical either way. A blocked handshake never connects — and a
    // routed WebSocket that is not connected opens as a mock on the page
    // side, so no socketerror fires for it: record the block explicitly,
    // mirroring the requestfailed entry the HTTP abort produces, so the
    // failed-resource check surfaces it.
    await context.routeWebSocket('**/*', async webSocketRoute => {
      const rawUrl = webSocketRoute.url()
      const httpUrl = rawUrl.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:')
      try {
        await assertRedirectTarget(httpUrl)
      } catch {
        recordFailedResource(rawUrl, 'Blocked by the audit security policy', 'websocket')
        return
      }
      webSocketRoute.connectToServer()
    })

    // WebSocket handshakes never fire `request`/`response`/`requestfailed`
    // (verified against Playwright 1.63 with a local server: a refused or
    // server-rejected handshake only emits `socketerror` + `close` on the
    // WebSocket object), so without this a failed handshake would be
    // invisible to the failed-resource check. A handshake that fails
    // after the route above connected it surfaces here with the
    // browser's error text.
    page.on('websocket', webSocket => {
      webSocket.on('socketerror', errorText => {
        recordFailedResource(webSocket.url(), errorText || 'Unknown network failure', 'websocket')
      })
    })

    // Page observers (LCP, layout-shift, event) are installed before
    // navigation, so they capture the whole page lifetime. CLS and INP
    // are computed in Node from the observed entries (see
    // installPageObservers): the old in-page code summed every layout
    // shift and took the maximum event duration, neither of which is
    // the metric the name claims, and the buffer read that replaced
    // it never returned 'event' or 'layout-shift' entries at all.
    // FCP/LCP collection is unchanged.
    await page.addInitScript(installPageObservers)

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
      recordFailedResource(
        event.url(),
        event.failure()?.errorText ?? 'Unknown network failure',
        event.resourceType(),
      )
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

      const intelligence = await page.evaluate(readPageIntelligence)

      const axeResults = await page.evaluate(async () => {
        const win = window as Window & { axe?: { run: () => Promise<{ violations: Array<{ id: string; impact?: string; help: string; description: string; nodes: Array<{ target: string[]; html?: string; failureSummary?: string }> }>; passes: Array<{ id: string }>; inapplicable: Array<{ id: string }>; incomplete: Array<{ id: string }> }> } }
        return win.axe ? await win.axe.run() : null
      })
      // Keep the pass/inapplicable/incomplete rule ids, not just the
      // violations: without them the check inventory cannot tell a page
      // where an axe rule passed from a page where it never ran, so its
      // denominator counted only affected pages ("failed on 3 of 3"
      // with 7 pages measured). Ids only — the full pass nodes would
      // bloat every snapshot for no display need.
      const accessibility = {
        violations: axeResults?.violations ?? [],
        ran: axeResults !== null,
        passes: axeResults?.passes?.map(rule => rule.id) ?? [],
        inapplicable: axeResults?.inapplicable?.map(rule => rule.id) ?? [],
        incomplete: axeResults?.incomplete?.map(rule => rule.id) ?? [],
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

      // Site-level AI readiness files are fetched once per origin
      // (see getAiReadiness) and attached to the snapshot so the
      // rules can measure them without a second fetch per page.
      // A failure here never fails the page: the profile reports
      // both files as unfetched and the checks come back unavailable.
      let aiReadiness: AiReadinessProfile
      try {
        aiReadiness = await this.getAiReadiness(new URL(page.url()).origin)
      } catch {
        aiReadiness = { llmsTxt: null, robots: null }
      }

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
        aiReadiness,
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
