import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PlaywrightPageCollector } from './collector'
import { assertRedirectTarget } from './security'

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
})
