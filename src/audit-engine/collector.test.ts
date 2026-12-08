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
})
