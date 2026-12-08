import { afterEach, describe, expect, it, vi } from 'vitest'
import { RETURN_TO_KEY, RETURN_TO_MAX_AGE_MS, clearReturnTo, consumeReturnTo, saveReturnTo } from './return-to'

describe('return-to storage', () => {
  afterEach(() => {
    localStorage.clear()
    vi.useRealTimers()
  })

  it('round-trips an in-app path and consumes it exactly once', () => {
    saveReturnTo('/app/audits/new/run?url=https%3A%2F%2Fexample.com')
    expect(consumeReturnTo()).toBe('/app/audits/new/run?url=https%3A%2F%2Fexample.com')
    expect(consumeReturnTo()).toBeNull()
    expect(localStorage.getItem(RETURN_TO_KEY)).toBeNull()
  })

  it('refuses to store anything outside the workspace', () => {
    saveReturnTo('https://example.com/evil')
    saveReturnTo('/start')
    saveReturnTo('/signin')
    expect(localStorage.getItem(RETURN_TO_KEY)).toBeNull()
    expect(consumeReturnTo()).toBeNull()
  })

  it('discards a stored target older than an hour', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-08T20:00:00Z'))
    saveReturnTo('/app/audits/new/run?url=https%3A%2F%2Fexample.com')
    vi.setSystemTime(new Date('2026-12-08T20:00:00Z').getTime() + RETURN_TO_MAX_AGE_MS + 1000)
    expect(consumeReturnTo()).toBeNull()
    expect(localStorage.getItem(RETURN_TO_KEY)).toBeNull()
  })

  it('honours a stored target just inside the hour', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-08T20:00:00Z'))
    saveReturnTo('/app/dashboard')
    vi.setSystemTime(new Date('2026-12-08T20:00:00Z').getTime() + RETURN_TO_MAX_AGE_MS - 1000)
    expect(consumeReturnTo()).toBe('/app/dashboard')
  })

  it('discards a stored value that is not a workspace path', () => {
    localStorage.setItem(RETURN_TO_KEY, JSON.stringify({ path: 'https://example.com/evil', savedAt: Date.now() }))
    expect(consumeReturnTo()).toBeNull()
  })

  it('discards a stored value that is not well formed', () => {
    localStorage.setItem(RETURN_TO_KEY, 'not-json')
    expect(consumeReturnTo()).toBeNull()
    localStorage.setItem(RETURN_TO_KEY, JSON.stringify({ path: '/app/dashboard' }))
    expect(consumeReturnTo()).toBeNull()
  })

  it('clearReturnTo removes a stored target', () => {
    saveReturnTo('/app/dashboard')
    clearReturnTo()
    expect(localStorage.getItem(RETURN_TO_KEY)).toBeNull()
  })
})
