import { describe, expect, it } from 'vitest'
import { formatDate, formatDateTime, formatDuration } from './format'

describe('date formatting', () => {
  const value = '2026-09-20T14:30:00.000Z'

  it('formats audit dates consistently in en-GB', () => {
    expect(formatDate(value)).toBe('20 Sept 2026')
  })

  it('formats audit date-times with the shared report contract', () => {
    expect(formatDateTime(value)).toMatch(/^20 Sept 2026, \d{2}:\d{2}$/)
  })
})

describe('duration formatting', () => {
  it('formats sub-second durations in milliseconds', () => {
    expect(formatDuration(850)).toBe('850 ms')
  })

  it('formats zero as milliseconds', () => {
    expect(formatDuration(0)).toBe('0 ms')
  })

  it('formats whole seconds without a decimal', () => {
    expect(formatDuration(12000)).toBe('12 s')
  })

  it('formats fractional seconds with at most one decimal', () => {
    expect(formatDuration(1200)).toBe('1.2 s')
    expect(formatDuration(2500)).toBe('2.5 s')
  })

  it('formats minutes as minutes and seconds', () => {
    expect(formatDuration(135823)).toBe('2 min 16 s')
    expect(formatDuration(603000)).toBe('10 min 3 s')
  })

  it('formats hours as hours and minutes', () => {
    expect(formatDuration(3900000)).toBe('1 h 5 min')
  })

  it('returns an em dash for negative or non-finite input', () => {
    expect(formatDuration(-5)).toBe('—')
    expect(formatDuration(Number.NaN)).toBe('—')
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe('—')
  })
})
