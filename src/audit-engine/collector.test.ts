import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PlaywrightPageCollector, readPageIntelligence } from './collector'
import { discoverAiReadiness } from './discovery'
import { assertRedirectTarget } from './security'
import { runInteractionPass } from './interaction-pass'

// The interaction pass drives a real page; here it is stubbed so these
// tests cover the collector's wiring (when the pass runs, what entries
// it reads afterwards, what happens when it fails). The pass itself is
// covered by interaction-pass.test.ts.
vi.mock('./interaction-pass', () => ({
  runInteractionPass: vi.fn(async () => ({ attempted: 0, completed: 0, timedOut: false, durationMs: 0 })),
}))

const mockedRunInteractionPass = vi.mocked(runInteractionPass)

// The collector fetches the site-level AI readiness files through
// discovery; those fetches are covered by discovery.test.ts. Here
// the module is stubbed so these tests stay hermetic (no network)
// and cover the collector's wiring: attaching the profile to the
// snapshot and fetching once per origin per collector instance.
vi.mock('./discovery', () => ({
  discoverAiReadiness: vi.fn(async () => ({
    llmsTxt: { status: 200, bytes: 42, headings: 2, links: 1 },
    robots: { status: 200, groups: [], sitemaps: ['https://example.com/sitemap.xml'] },
  })),
}))

const mockedDiscoverAiReadiness = vi.mocked(discoverAiReadiness)

// The collector's job here is the browser lifecycle, not URL validation:
// the real security check does a live DNS lookup, so it is stubbed out
// and these tests exercise what happens after the target is accepted.
// The stub mirrors the real validator's contract for the URLs used here —
// it rejects the blocked addresses and non-HTTP(S) protocols the real
// assertRedirectTarget refuses. The rules themselves are covered by
// security.test.ts; these tests cover what the collector does with a
// rejection (abort the subresource) or an acceptance (continue it).
vi.mock('./security', () => ({
  AuditSecurityError: class extends Error {},
  assertPublicTarget: vi.fn(async (rawUrl: string) => new URL(rawUrl)),
  assertRedirectTarget: vi.fn(async (rawUrl: string) => {
    if (!rawUrl.startsWith('http://') && !rawUrl.startsWith('https://')) throw new Error('unsupported protocol')
    if (/169\.254\.169\.254|localhost|127\.0\.0\.1/.test(rawUrl)) throw new Error('blocked target')
    return new URL(rawUrl)
  }),
}))

const mockedAssertRedirectTarget = vi.mocked(assertRedirectTarget)

const fakeResponse = () => ({ status: () => 200, statusText: () => 'OK', headers: () => ({}) })

function fakePage(overrides: Record<string, unknown> = {}) {
  return {
    route: vi.fn(),
    routeWebSocket: vi.fn(),
    addInitScript: vi.fn(),
    on: vi.fn(),
    goto: vi.fn(async () => fakeResponse()),
    waitForLoadState: vi.fn(async () => undefined),
    isClosed: vi.fn(() => false),
    url: vi.fn(() => 'https://example.com/'),
    content: vi.fn(async () => '<html></html>'),
    evaluate: vi.fn(async () => ({})),
    ...overrides,
  }
}

function fakeBrowser(page: ReturnType<typeof fakePage>) {
  return {
    newPage: vi.fn(async () => page),
    isConnected: vi.fn(() => true),
    close: vi.fn(async () => undefined),
  }
}

describe('PlaywrightPageCollector browser lifecycle', () => {
  it('fails fast with a clear error when the page dies during the settling window', async () => {
    const page = fakePage({ isClosed: vi.fn(() => true) })
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    await expect(collector.collect({ url: 'https://example.com/' }))
      .rejects.toThrow('The browser closed while loading the page.')
    expect(browser.close).toHaveBeenCalled()
  })

  it('surfaces the raw closed-page error when the browser dies after the liveness check', async () => {
    const page = fakePage({
      content: vi.fn(async () => { throw new Error('page.content: Target page, context or browser has been closed') }),
    })
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    await expect(collector.collect({ url: 'https://example.com/' }))
      .rejects.toThrow('Target page, context or browser has been closed')
    expect(browser.close).toHaveBeenCalled()
  })

  it('does not let a close failure mask the original error', async () => {
    const page = fakePage({ isClosed: vi.fn(() => true) })
    const browser = fakeBrowser(page)
    browser.close = vi.fn(async () => { throw new Error('close failed') })
    const collector = new PlaywrightPageCollector(async () => browser as never)
    await expect(collector.collect({ url: 'https://example.com/' }))
      .rejects.toThrow('The browser closed while loading the page.')
  })

  it('reports CLS as the largest session window and INP as the p98 longest interaction', async () => {
    const page = fakePage()
    mockedRunInteractionPass.mockResolvedValueOnce({ attempted: 50, completed: 50, timedOut: false, durationMs: 100 })
    // The first evaluate returns the load-phase metrics; the second
    // returns the load-phase entries (empty here). The resource,
    // intelligence and axe evaluates follow in order, and the
    // post-pass entries evaluate is last — CLS and INP are computed
    // from the post-pass entries, which cover the full page lifetime.
    page.evaluate = vi.fn()
      .mockResolvedValueOnce({
        timing: { ttfbMs: 100, fcpMs: 50, lcpMs: 200, domContentLoadedMs: 80, loadMs: 90 },
        title: 'Test',
        language: 'en',
        secureContext: true,
      })
      .mockResolvedValueOnce({ layoutShiftEntries: [], eventEntries: [] })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ technology: [], searchVisibility: {}, socialPresence: {} })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        // Old summing code would report 0.08 + 0.08 + 0.05 = 0.21.
        // Session windows give max(0.16, 0.05) = 0.16.
        layoutShiftEntries: [
          { startTime: 100, value: 0.08, hadRecentInput: false },
          { startTime: 200, value: 0.08, hadRecentInput: false },
          { startTime: 3000, value: 0.05, hadRecentInput: false },
        ],
        // Old max-duration code would report 500. With 50 interactions
        // the p98 longest interaction is the 2nd longest: 100.
        eventEntries: [
          ...Array.from({ length: 49 }, (_, i) => ({ startTime: 100 + i, duration: 100, interactionId: i + 1 })),
          { startTime: 1000, duration: 500, interactionId: 50 },
        ],
      })
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    const snapshot = await collector.collect({ url: 'https://example.com/' })
    expect(snapshot.timing.cls).toBeCloseTo(0.16)
    expect(snapshot.timing.inpMs).toBe(100)
    expect(snapshot.timing.inpSynthetic).toBe(true)
    expect(snapshot.timing.inpInteractions).toBe(50)
    expect(mockedRunInteractionPass).toHaveBeenCalled()
    expect(browser.close).toHaveBeenCalled()
  })

  it('reports INP as unavailable when the load produced no interactions', async () => {
    const page = fakePage()
    page.evaluate = vi.fn()
      .mockResolvedValueOnce({
        timing: { ttfbMs: 100, fcpMs: 50, lcpMs: 200, domContentLoadedMs: 80, loadMs: 90 },
        title: 'Test',
        language: 'en',
        secureContext: true,
      })
      .mockResolvedValueOnce({ layoutShiftEntries: [], eventEntries: [] })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ technology: [], searchVisibility: {}, socialPresence: {} })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ layoutShiftEntries: [], eventEntries: [] })
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    const snapshot = await collector.collect({ url: 'https://example.com/' })
    expect(snapshot.timing.cls).toBe(0)
    expect(snapshot.timing.inpMs).toBeUndefined()
    expect(snapshot.timing.inpSynthetic).toBe(false)
    expect(snapshot.timing.inpInteractions).toBe(0)
    expect(browser.close).toHaveBeenCalled()
  })

  it('falls back to the load-phase entries when the post-pass read fails', async () => {
    const page = fakePage()
    mockedRunInteractionPass.mockResolvedValueOnce({ attempted: 2, completed: 2, timedOut: false, durationMs: 50 })
    page.evaluate = vi.fn()
      .mockResolvedValueOnce({
        timing: { ttfbMs: 100, fcpMs: 50, lcpMs: 200, domContentLoadedMs: 80, loadMs: 90 },
        title: 'Test',
        language: 'en',
        secureContext: true,
      })
      .mockResolvedValueOnce({
        layoutShiftEntries: [{ startTime: 100, value: 0.04, hadRecentInput: false }],
        eventEntries: [
          { startTime: 100, duration: 80, interactionId: 1 },
          { startTime: 200, duration: 120, interactionId: 2 },
        ],
      })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ technology: [], searchVisibility: {}, socialPresence: {} })
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('page closed during the pass'))
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    const snapshot = await collector.collect({ url: 'https://example.com/' })
    // The load-phase entries stand: CLS from the one shift, INP the
    // longest load interaction. It is not synthetic — the post-pass read
    // never landed, so the value did not come from the pass.
    expect(snapshot.timing.cls).toBeCloseTo(0.04)
    expect(snapshot.timing.inpMs).toBe(120)
    expect(snapshot.timing.inpSynthetic).toBe(false)
    expect(browser.close).toHaveBeenCalled()
  })

  it('a failed interaction pass does not fail the audit', async () => {
    const page = fakePage()
    mockedRunInteractionPass.mockRejectedValueOnce(new Error('pass crashed'))
    page.evaluate = vi.fn()
      .mockResolvedValueOnce({
        timing: { ttfbMs: 100, fcpMs: 50, lcpMs: 200, domContentLoadedMs: 80, loadMs: 90 },
        title: 'Test',
        language: 'en',
        secureContext: true,
      })
      .mockResolvedValueOnce({ layoutShiftEntries: [], eventEntries: [] })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ technology: [], searchVisibility: {}, socialPresence: {} })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ layoutShiftEntries: [], eventEntries: [] })
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    const snapshot = await collector.collect({ url: 'https://example.com/' })
    expect(snapshot.timing.inpMs).toBeUndefined()
    expect(snapshot.timing.inpSynthetic).toBe(false)
    expect(snapshot.timing.inpInteractions).toBe(0)
    expect(browser.close).toHaveBeenCalled()
  })

  it('aborts document navigations while the interaction pass runs', async () => {
    const page = fakePage()
    let navRoute: { abort: ReturnType<typeof vi.fn>; continue: ReturnType<typeof vi.fn> } | undefined
    mockedRunInteractionPass.mockImplementationOnce(async (passedPage) => {
      const handler = (passedPage as unknown as { route: { mock: { calls: Array<[string, (route: never) => Promise<void>]> } } }).route.mock.calls[0][1]
      navRoute = {
        request: () => ({ url: () => 'https://example.com/other', isNavigationRequest: () => true, resourceType: () => 'document' }),
        continue: vi.fn(async () => undefined),
        abort: vi.fn(async () => undefined),
      } as never
      await handler(navRoute as never)
      return { attempted: 0, completed: 0, timedOut: false, durationMs: 0 }
    })
    page.evaluate = vi.fn()
      .mockResolvedValueOnce({
        timing: { ttfbMs: 100, fcpMs: 50, lcpMs: 200, domContentLoadedMs: 80, loadMs: 90 },
        title: 'Test',
        language: 'en',
        secureContext: true,
      })
      .mockResolvedValueOnce({ layoutShiftEntries: [], eventEntries: [] })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ technology: [], searchVisibility: {}, socialPresence: {} })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ layoutShiftEntries: [], eventEntries: [] })
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    await collector.collect({ url: 'https://example.com/' })
    expect(navRoute?.abort).toHaveBeenCalled()
    expect(navRoute?.continue).not.toHaveBeenCalled()
  })
})

function fakeRoute(url: string, resourceType = 'script', isNavigation = false) {
  return {
    request: () => ({
      url: () => url,
      isNavigationRequest: () => isNavigation,
      resourceType: () => resourceType,
    }),
    continue: vi.fn(async () => undefined),
    abort: vi.fn(async () => undefined),
  }
}

function fakeWebSocketRoute(url: string) {
  return {
    url: () => url,
    connectToServer: vi.fn(() => ({})),
  }
}

describe('PlaywrightPageCollector subresource validation', () => {
  beforeEach(() => {
    mockedAssertRedirectTarget.mockClear()
  })

  // The route handler is a closure inside collect(), so capture it from
  // the fake page's route() call. collect() itself rejects against this
  // fake (its evaluate stub returns {}), but the handler is registered
  // before any of that, so capturing it is enough to drive it directly.
  async function captureRouteHandler() {
    const page = fakePage()
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    await collector.collect({ url: 'https://example.com/' }).catch(() => undefined)
    expect(page.route).toHaveBeenCalledWith('**/*', expect.any(Function))
    return page.route.mock.calls[0][1] as (route: never) => Promise<void>
  }

  it('aborts a script subresource pointing at the cloud metadata endpoint', async () => {
    const handler = await captureRouteHandler()
    const route = fakeRoute('http://169.254.169.254/latest/meta-data/', 'script')
    await handler(route as never)
    expect(route.abort).toHaveBeenCalled()
    expect(route.continue).not.toHaveBeenCalled()
  })

  it('aborts an image subresource pointing at localhost', async () => {
    const handler = await captureRouteHandler()
    const route = fakeRoute('http://localhost:8080/admin', 'image')
    await handler(route as never)
    expect(route.abort).toHaveBeenCalled()
    expect(route.continue).not.toHaveBeenCalled()
  })

  it('aborts an XHR subresource pointing at a loopback address', async () => {
    const handler = await captureRouteHandler()
    const route = fakeRoute('http://127.0.0.1:9000/internal', 'xhr')
    await handler(route as never)
    expect(route.abort).toHaveBeenCalled()
    expect(route.continue).not.toHaveBeenCalled()
  })

  it('continues a normal public subresource', async () => {
    const handler = await captureRouteHandler()
    const route = fakeRoute('https://cdn.example.com/app.js', 'script')
    await handler(route as never)
    expect(route.continue).toHaveBeenCalled()
    expect(route.abort).not.toHaveBeenCalled()
  })

  it('continues a same-origin subresource', async () => {
    const handler = await captureRouteHandler()
    const route = fakeRoute('https://example.com/app.js', 'script')
    await handler(route as never)
    expect(route.continue).toHaveBeenCalled()
    expect(route.abort).not.toHaveBeenCalled()
  })

  it('continues a non-HTTP(S) subresource without validating it', async () => {
    const handler = await captureRouteHandler()
    const route = fakeRoute('data:image/png;base64,AAAA', 'image')
    await handler(route as never)
    expect(route.continue).toHaveBeenCalled()
    expect(route.abort).not.toHaveBeenCalled()
    // The validator would reject a data: URL, so this also proves the
    // handler never asked it — data: targets never reach the network.
    expect(mockedAssertRedirectTarget).not.toHaveBeenCalled()
  })

  it('keeps the fail-closed navigation behaviour for documents', async () => {
    const handler = await captureRouteHandler()
    const route = fakeRoute('http://169.254.169.254/latest/meta-data/', 'document', true)
    await expect(handler(route as never)).rejects.toThrow('blocked target')
    expect(route.abort).not.toHaveBeenCalled()
    expect(route.continue).not.toHaveBeenCalled()
  })

  // The WebSocket route handler is a closure inside collect(), like the
  // HTTP route handler above — capture it the same way.
  async function captureWebSocketRouteHandler() {
    const page = fakePage()
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    await collector.collect({ url: 'https://example.com/' }).catch(() => undefined)
    expect(page.routeWebSocket).toHaveBeenCalledWith('**/*', expect.any(Function))
    return page.routeWebSocket.mock.calls[0][1] as (route: never) => Promise<void>
  }

  it('does not connect a WebSocket pointing at the cloud metadata endpoint', async () => {
    const handler = await captureWebSocketRouteHandler()
    const route = fakeWebSocketRoute('ws://169.254.169.254/latest/meta-data/')
    await handler(route as never)
    expect(route.connectToServer).not.toHaveBeenCalled()
    // The guard judges the http(s) equivalent of the ws(s) URL: same
    // host, same port — ws:// is mapped to http:// before validation.
    expect(mockedAssertRedirectTarget).toHaveBeenCalledWith('http://169.254.169.254/latest/meta-data/')
  })

  it('does not connect a secure WebSocket pointing at localhost', async () => {
    const handler = await captureWebSocketRouteHandler()
    const route = fakeWebSocketRoute('wss://localhost:8080/live')
    await handler(route as never)
    expect(route.connectToServer).not.toHaveBeenCalled()
    expect(mockedAssertRedirectTarget).toHaveBeenCalledWith('https://localhost:8080/live')
  })

  it('connects a normal public WebSocket', async () => {
    const handler = await captureWebSocketRouteHandler()
    const route = fakeWebSocketRoute('wss://example.com/live')
    await handler(route as never)
    expect(route.connectToServer).toHaveBeenCalled()
  })

  it('connects a same-origin WebSocket', async () => {
    const handler = await captureWebSocketRouteHandler()
    const route = fakeWebSocketRoute('ws://example.com/live')
    await handler(route as never)
    expect(route.connectToServer).toHaveBeenCalled()
    expect(mockedAssertRedirectTarget).toHaveBeenCalledWith('http://example.com/live')
  })

  // The snapshot is assembled from a fixed evaluate chain: load-phase
  // metrics, load-phase entries, resource metrics, intelligence, axe,
  // post-pass entries. Prime it the same way the network-failed test
  // does, so collect() runs to completion against the fake page.
  function primeEvaluate(page: ReturnType<typeof fakePage>) {
    page.evaluate = vi.fn()
      .mockResolvedValueOnce({ timing: { ttfbMs: 100 }, title: 'Test', language: 'en', secureContext: true })
      .mockResolvedValueOnce({ layoutShiftEntries: [], eventEntries: [] })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ technology: [], searchVisibility: {}, socialPresence: {} })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ layoutShiftEntries: [], eventEntries: [] })
  }

  it('records a security-blocked WebSocket handshake as a failed resource', async () => {
    const page = fakePage()
    const blockedUrl = 'ws://169.254.169.254/latest/meta-data/'
    // The handshake happens while the page is loading — after the
    // handlers are registered and before the snapshot is assembled.
    // Fire it from goto, which runs in exactly that window.
    page.goto = vi.fn(async () => {
      const handler = page.routeWebSocket.mock.calls[0][1] as (route: never) => Promise<void>
      await handler(fakeWebSocketRoute(blockedUrl) as never)
      return fakeResponse()
    })
    primeEvaluate(page)
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    const snapshot = await collector.collect({ url: 'https://example.com/' })
    expect(snapshot.requestFailures).toEqual([{ url: blockedUrl, errorText: 'Blocked by the audit security policy' }])
    expect(snapshot.resources).toContainEqual(
      expect.objectContaining({ url: blockedUrl, type: 'websocket', failed: true }),
    )
    expect(browser.close).toHaveBeenCalled()
  })

  it('records a failed WebSocket handshake from socketerror as a failed resource', async () => {
    const page = fakePage()
    const failedUrl = 'wss://example.com/live'
    const errorText = 'Error in connection establishment: net::ERR_CONNECTION_REFUSED'
    let socketErrorHandler: ((errorText: string) => void) | undefined
    page.goto = vi.fn(async () => {
      const wsCall = page.on.mock.calls.find(call => call[0] === 'websocket')
      const listener = wsCall?.[1] as (webSocket: never) => void
      listener({
        url: () => failedUrl,
        on: (event: string, handler: (errorText: string) => void) => {
          if (event === 'socketerror') socketErrorHandler = handler
        },
      } as never)
      socketErrorHandler?.(errorText)
      return fakeResponse()
    })
    primeEvaluate(page)
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    const snapshot = await collector.collect({ url: 'https://example.com/' })
    expect(snapshot.requestFailures).toEqual([{ url: failedUrl, errorText }])
    expect(snapshot.resources).toContainEqual(
      expect.objectContaining({ url: failedUrl, type: 'websocket', failed: true }),
    )
    expect(browser.close).toHaveBeenCalled()
  })

  it('does not record a WebSocket handshake that succeeds', async () => {
    const page = fakePage()
    const wsUrl = 'wss://example.com/live'
    let route: ReturnType<typeof fakeWebSocketRoute> | undefined
    page.goto = vi.fn(async () => {
      const handler = page.routeWebSocket.mock.calls[0][1] as (route: never) => Promise<void>
      route = fakeWebSocketRoute(wsUrl)
      await handler(route as never)
      // The handshake succeeds: socketerror never fires.
      const wsCall = page.on.mock.calls.find(call => call[0] === 'websocket')
      const listener = wsCall?.[1] as (webSocket: never) => void
      listener({ url: () => wsUrl, on: vi.fn() } as never)
      return fakeResponse()
    })
    primeEvaluate(page)
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    const snapshot = await collector.collect({ url: 'https://example.com/' })
    expect(route?.connectToServer).toHaveBeenCalled()
    expect(snapshot.requestFailures).toEqual([])
    expect(snapshot.resources.filter(resource => resource.type === 'websocket')).toEqual([])
    expect(browser.close).toHaveBeenCalled()
  })

  it('attaches the AI readiness profile to the snapshot', async () => {
    mockedDiscoverAiReadiness.mockClear()
    const page = fakePage()
    page.evaluate = vi.fn()
      .mockResolvedValueOnce({ timing: { ttfbMs: 100 }, title: 'Test', language: 'en', secureContext: true })
      .mockResolvedValueOnce({ layoutShiftEntries: [], eventEntries: [] })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ technology: [], searchVisibility: {}, socialPresence: {} })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ layoutShiftEntries: [], eventEntries: [] })
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    const snapshot = await collector.collect({ url: 'https://example.com/' })
    expect(mockedDiscoverAiReadiness).toHaveBeenCalledWith('https://example.com')
    expect(snapshot.aiReadiness).toEqual({
      llmsTxt: { status: 200, bytes: 42, headings: 2, links: 1 },
      robots: { status: 200, groups: [], sitemaps: ['https://example.com/sitemap.xml'] },
    })
    expect(browser.close).toHaveBeenCalled()
  })

  it('fetches the AI readiness files once per origin per collector instance', async () => {
    mockedDiscoverAiReadiness.mockClear()
    const page = fakePage()
    // Two collects queue two full evaluate chains on the same mock.
    // A fresh mock (not page.evaluate's typed stub, whose resolved
    // type is {}) so the axe evaluate can resolve to null — the
    // "axe not present" case — exactly like the other tests here,
    // which chain off a fresh vi.fn() expression.
    const evaluate = vi.fn()
    page.evaluate = evaluate
    for (let i = 0; i < 2; i += 1) {
      evaluate
        .mockResolvedValueOnce({ timing: { ttfbMs: 100 }, title: 'Test', language: 'en', secureContext: true })
        .mockResolvedValueOnce({ layoutShiftEntries: [], eventEntries: [] })
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce({ technology: [], searchVisibility: {}, socialPresence: {} })
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ layoutShiftEntries: [], eventEntries: [] })
    }
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    const first = await collector.collect({ url: 'https://example.com/' })
    const second = await collector.collect({ url: 'https://example.com/other' })
    expect(mockedDiscoverAiReadiness).toHaveBeenCalledTimes(1)
    expect(second.aiReadiness).toEqual(first.aiReadiness)
  })

  it('marks a network-failed subresource failed in the snapshot', async () => {
    const page = fakePage()
    const failedUrl = 'https://example.com/app.js'
    // The failure happens while the page is loading — after the
    // handlers are registered and before the snapshot is assembled.
    // Fire it from goto, which runs in exactly that window.
    page.goto = vi.fn(async () => {
      const failedCall = page.on.mock.calls.find(call => call[0] === 'requestfailed')
      const handler = failedCall?.[1] as (event: never) => void
      handler({
        url: () => failedUrl,
        failure: () => ({ errorText: 'net::ERR_ABORTED' }),
        resourceType: () => 'script',
      } as never)
      return fakeResponse()
    })
    page.evaluate = vi.fn()
      .mockResolvedValueOnce({ timing: { ttfbMs: 100 }, title: 'Test', language: 'en', secureContext: true })
      .mockResolvedValueOnce({ layoutShiftEntries: [], eventEntries: [] })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ technology: [], searchVisibility: {}, socialPresence: {} })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ layoutShiftEntries: [], eventEntries: [] })
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    const snapshot = await collector.collect({ url: 'https://example.com/' })
    expect(snapshot.requestFailures).toEqual([{ url: failedUrl, errorText: 'net::ERR_ABORTED' }])
    expect(snapshot.resources).toContainEqual(
      expect.objectContaining({ url: failedUrl, type: 'script', failed: true }),
    )
    expect(browser.close).toHaveBeenCalled()
  })
})

describe('readPageIntelligence technology detection (M8)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  // Minimal stand-in for the rendered document: only the surface
  // readPageIntelligence touches — inner HTML, script srcs, links,
  // meta/property lookups and the few querySelectorAll calls it makes.
  function fakeDocument({ html = '', scripts = [], links = [] }: {
    html?: string
    scripts?: string[]
    links?: Array<{ rel: string; href: string; type: string }>
  } = {}) {
    return {
      documentElement: { innerHTML: html },
      title: '',
      scripts: scripts.map(src => ({ src })),
      querySelector: (selector: string) => {
        if (selector.startsWith('meta[name="')) {
          return null
        }
        if (selector.startsWith('meta[property="')) {
          return null
        }
        if (selector === 'link[rel="canonical"]') return null
        return null
      },
      querySelectorAll: (selector: string) => {
        if (selector === 'link') return links
        if (selector === 'script[type="application/ld+json"]') return []
        if (selector === 'h1') return []
        if (selector === 'a[href]') return []
        return []
      },
    }
  }

  const techNames = (scripts: string[], html = '') => {
    vi.stubGlobal('document', fakeDocument({ html, scripts }))
    vi.stubGlobal('location', { href: 'https://example.com/' })
    return readPageIntelligence().technology.map(t => t.name)
  }

  it('does not report React for unrelated names containing "react"', () => {
    expect(techNames(['https://example.com/js/interactive.js'])).not.toContain('React')
    expect(techNames(['https://example.com/js/reactor.js'])).not.toContain('React')
    expect(techNames(['https://example.com/js/reaction.min.js'])).not.toContain('React')
    expect(techNames(['https://example.com/js/preact.min.js'])).not.toContain('React')
    expect(techNames(['https://example.com/js/reactivity.js'])).not.toContain('React')
  })

  it('reports React for genuine React bundles', () => {
    expect(techNames(['https://example.com/js/react.production.min.js'])).toContain('React')
    expect(techNames(['https://example.com/js/react-dom.production.min.js'])).toContain('React')
    expect(techNames(['https://cdn.jsdelivr.net/npm/react@18.2.0/umd/react.production.min.js'])).toContain('React')
    expect(techNames(['https://cdn.jsdelivr.net/npm/react-dom@18.2.0/umd/react-dom.production.min.js'])).toContain('React')
    expect(techNames(['https://esm.sh/react@18.2.0'])).toContain('React')
    expect(techNames(['https://example.com/js/react-18.2.0.min.js'])).toContain('React')
    expect(techNames(['https://example.com/chunks/773.react.chunk.js'])).toContain('React')
  })

  it('still reports React for rendered-document markers', () => {
    expect(techNames([], '<div data-reactroot=""></div>')).toContain('React')
    expect(techNames([], '<script id="__NEXT_DATA__" type="application/json">{}</script>')).toContain('React')
  })

  it('leaves the other technology detectors unchanged', () => {
    expect(techNames(['https://cdn.shopify.com/s/javascripts/shopify.js'])).toContain('Shopify')
    expect(techNames([], '<link href="https://example.com/wp-content/themes/x/style.css">')).toContain('WordPress')
    expect(techNames(['https://example.com/js/interactive.js'])).toEqual([])
  })
})

describe('readPageIntelligence social profiles', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  // Same minimal stand-in as the M8 block, plus the anchor links the
  // profiles filter reads. The profile regex used to contain `\\.`
  // (a literal backslash) instead of `\.`, so no real URL ever
  // matched and profiles was always empty.
  function fakeDocument({ html = '', scripts = [], links = [], anchors = [] }: {
    html?: string
    scripts?: string[]
    links?: Array<{ rel: string; href: string; type: string }>
    anchors?: string[]
  } = {}) {
    return {
      documentElement: { innerHTML: html },
      title: '',
      scripts: scripts.map(src => ({ src })),
      querySelector: () => null,
      querySelectorAll: (selector: string) => {
        if (selector === 'link') return links
        if (selector === 'script[type="application/ld+json"]') return []
        if (selector === 'h1') return []
        if (selector === 'a[href]') return anchors.map(href => ({ href }))
        return []
      },
    }
  }

  const profilesFor = (anchors: string[], scripts: string[] = []) => {
    vi.stubGlobal('document', fakeDocument({ anchors, scripts }))
    vi.stubGlobal('location', { href: 'https://example.com/' })
    return readPageIntelligence().socialPresence
  }

  it('detects a profile link on every supported social domain', () => {
    const links = [
      'https://www.facebook.com/ottimo',
      'https://instagram.com/ottimo',
      'https://www.linkedin.com/company/ottimo',
      'https://x.com/ottimo',
      'https://twitter.com/ottimo',
      'https://www.youtube.com/@ottimo',
      'https://www.tiktok.com/@ottimo',
    ]
    expect(profilesFor(links).profiles).toEqual(links)
  })

  it('ignores non-social links', () => {
    expect(profilesFor([
      'https://example.com/about',
      'https://news.ycombinator.com/item?id=1',
    ]).profiles).toEqual([])
  })

  it('keeps the social-scripts behaviour unchanged', () => {
    const result = profilesFor([], [
      'https://connect.facebook.net/en_US/sdk.js',
      'https://example.com/app.js',
    ])
    expect(result.socialScripts).toEqual(['https://connect.facebook.net/en_US/sdk.js'])
  })
})
