import { describe, expect, it, vi } from 'vitest'
import { PlaywrightPageCollector } from './collector'

// The collector's job here is the browser lifecycle, not URL validation:
// the real security check does a live DNS lookup, so it is stubbed out
// and these tests exercise what happens after the target is accepted.
vi.mock('./security', () => ({
  AuditSecurityError: class extends Error {},
  assertPublicTarget: async (rawUrl: string) => new URL(rawUrl),
  assertRedirectTarget: async (rawUrl: string) => new URL(rawUrl),
}))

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

  it('reports CLS as the largest session window and INP as the p98 longest interaction', async () => {
    const page = fakePage()
    // The captured evaluate returns raw performance entries; the
    // resource, intelligence and axe evaluates follow in order.
    page.evaluate = vi.fn()
      .mockResolvedValueOnce({
        timing: { ttfbMs: 100, fcpMs: 50, lcpMs: 200, domContentLoadedMs: 80, loadMs: 90 },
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
        title: 'Test',
        language: 'en',
        secureContext: true,
      })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ technology: [], searchVisibility: {}, socialPresence: {} })
      .mockResolvedValueOnce(null)
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    const snapshot = await collector.collect({ url: 'https://example.com/' })
    expect(snapshot.timing.cls).toBeCloseTo(0.16)
    expect(snapshot.timing.inpMs).toBe(100)
    expect(browser.close).toHaveBeenCalled()
  })

  it('reports INP as unavailable when the load produced no interactions', async () => {
    const page = fakePage()
    page.evaluate = vi.fn()
      .mockResolvedValueOnce({
        timing: { ttfbMs: 100, fcpMs: 50, lcpMs: 200, domContentLoadedMs: 80, loadMs: 90 },
        layoutShiftEntries: [],
        eventEntries: [],
        title: 'Test',
        language: 'en',
        secureContext: true,
      })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ technology: [], searchVisibility: {}, socialPresence: {} })
      .mockResolvedValueOnce(null)
    const browser = fakeBrowser(page)
    const collector = new PlaywrightPageCollector(async () => browser as never)
    const snapshot = await collector.collect({ url: 'https://example.com/' })
    expect(snapshot.timing.cls).toBe(0)
    expect(snapshot.timing.inpMs).toBeUndefined()
    expect(browser.close).toHaveBeenCalled()
  })
})
