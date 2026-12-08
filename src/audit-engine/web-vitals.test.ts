import { describe, expect, it } from 'vitest'
import { computeCls, computeInp } from './web-vitals'

describe('computeCls — session windows, per web-vitals', () => {
  it('returns 0 when there are no layout shifts', () => {
    expect(computeCls([])).toBe(0)
    expect(computeCls(undefined)).toBe(0)
  })

  it('returns the shift value for a single shift', () => {
    expect(computeCls([{ startTime: 120, value: 0.05 }])).toBeCloseTo(0.05)
  })

  it('sums shifts inside one session window', () => {
    const entries = [
      { startTime: 100, value: 0.05 },
      { startTime: 400, value: 0.03 },
      { startTime: 900, value: 0.02 },
    ]
    expect(computeCls(entries)).toBeCloseTo(0.1)
  })

  it('takes the largest session window, not the total — the old summing code gave 0.21 here', () => {
    const entries = [
      { startTime: 100, value: 0.08 },
      { startTime: 200, value: 0.08 },
      // 2.8s after the previous shift: a new session window starts.
      { startTime: 3000, value: 0.05 },
    ]
    expect(computeCls(entries)).toBeCloseTo(0.16)
  })

  it('starts a new session when the window is 5s or older — the old summing code gave 0.35 here', () => {
    // Gaps of 900ms keep the session alive (the rule is a gap of less
    // than 1s), but the shift at 5400ms is 5.4s after the first shift
    // in the window, so it starts a new session.
    const entries = [0, 900, 1800, 2700, 3600, 4500, 5400].map(startTime => ({ startTime, value: 0.05 }))
    expect(computeCls(entries)).toBeCloseTo(0.3)
  })

  it('excludes shifts that followed recent user input', () => {
    const entries = [
      { startTime: 100, value: 0.5, hadRecentInput: true },
      { startTime: 200, value: 0.04 },
    ]
    expect(computeCls(entries)).toBeCloseTo(0.04)
  })

  it('handles entries arriving out of order', () => {
    const entries = [
      { startTime: 400, value: 0.03 },
      { startTime: 100, value: 0.05 },
    ]
    expect(computeCls(entries)).toBeCloseTo(0.08)
  })
})

describe('computeInp — interaction grouping and p98, per web-vitals', () => {
  it('returns undefined when there are no interactions — INP is unavailable, not zero', () => {
    expect(computeInp([])).toBeUndefined()
    expect(computeInp(undefined)).toBeUndefined()
  })

  it('ignores event entries with no interaction id', () => {
    const entries = [
      { startTime: 100, duration: 300 },
      { startTime: 200, duration: 120, interactionId: 0 },
    ]
    expect(computeInp(entries)).toBeUndefined()
  })

  it('returns the longest event duration for a single interaction', () => {
    const entries = [{ startTime: 100, duration: 120, interactionId: 1 }]
    expect(computeInp(entries)).toBe(120)
  })

  it('groups events by interaction id — an interaction latency is its longest event', () => {
    const entries = [
      { startTime: 100, duration: 100, interactionId: 1 },
      { startTime: 150, duration: 250, interactionId: 1 },
      { startTime: 200, duration: 200, interactionId: 2 },
    ]
    expect(computeInp(entries)).toBe(250)
  })

  it('returns the longest interaction when there are fewer than 50 interactions', () => {
    const entries = [
      ...Array.from({ length: 48 }, (_, i) => ({ startTime: 100 + i, duration: 100, interactionId: i + 1 })),
      { startTime: 1000, duration: 500, interactionId: 49 },
    ]
    expect(computeInp(entries)).toBe(500)
  })

  it('returns the p98 longest interaction at 50 interactions — the old max-duration code gave 500 here', () => {
    const entries = [
      ...Array.from({ length: 49 }, (_, i) => ({ startTime: 100 + i, duration: 100, interactionId: i + 1 })),
      { startTime: 1000, duration: 500, interactionId: 50 },
    ]
    expect(computeInp(entries)).toBe(100)
  })
})
