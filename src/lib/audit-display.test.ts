import { describe, expect, it } from 'vitest'
import { checkCountsLine, checkCriterionLabel, resourceDetail, truncateEvidenceDetails } from './audit-display'

describe('audit display helpers', () => {
  it('leaves short evidence details unchanged and caps long details at a word boundary', () => {
    expect(truncateEvidenceDetails('Short detail.')).toBe('Short detail.')

    const long = `${'selector '.repeat(90)}tail`
    const truncated = truncateEvidenceDetails(long)
    expect(truncated.length).toBeLessThanOrEqual(601)
    expect(truncated.endsWith('…')).toBe(true)
    expect(truncated).not.toContain('tail')
  })

  it('shows the first affected resource and counts the rest', () => {
    expect(resourceDetail(undefined)).toBe('')
    expect(resourceDetail([])).toBe('')
    expect(resourceDetail(['https://example.com/logo.png'])).toBe('https://example.com/logo.png')
    expect(resourceDetail([
      'https://example.com/images/a-very-long-product-image-name-that-keeps-going-and-going.png',
      'https://example.com/other.png',
      'https://example.com/third.png',
    ])).toBe('https://example.com/images/a-very-long-product-image-name-that-keeps-going-and-… +2 more')
  })

  it('labels known and axe criteria in plain words', () => {
    expect(checkCriterionLabel('image-alt')).toBe('Image alternative text')
    expect(checkCriterionLabel('axe-color-contrast')).toBe('Axe rule: Color contrast')
    expect(checkCriterionLabel('custom-check')).toBe('Custom check')
  })

  it('states passed, failed and unavailable check counts honestly', () => {
    expect(checkCountsLine({
      criterion: 'title', category: 'seo', pagesPassed: 8, pagesFailed: 1, pagesUnavailable: 1, status: 'failed',
    })).toBe('passed on 8 of 10 pages, 1 failed, 1 not measured')
    expect(checkCountsLine({
      criterion: 'inp', category: 'performance', pagesPassed: 0, pagesFailed: 0, pagesUnavailable: 3, status: 'unavailable',
    })).toBe('not measured on 3 of 3 pages')
  })
})
