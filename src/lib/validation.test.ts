import { describe, expect, it } from 'vitest'
import { canonicaliseUrl, isValidUrl, normaliseUrl } from './validation'

describe('canonicaliseUrl', () => {
  it('adds https:// when the scheme is missing', () => {
    expect(canonicaliseUrl('example.com')).toBe('https://example.com')
  })

  it('lowercases the host', () => {
    expect(canonicaliseUrl('https://Example.COM/Path')).toBe('https://example.com/Path')
  })

  it('strips trailing slashes', () => {
    expect(canonicaliseUrl('https://example.com///')).toBe('https://example.com')
    expect(canonicaliseUrl('https://example.com/blog/')).toBe('https://example.com/blog')
  })

  it('drops default ports and keeps non-default ones', () => {
    expect(canonicaliseUrl('https://example.com:443')).toBe('https://example.com')
    expect(canonicaliseUrl('http://example.com:80')).toBe('http://example.com')
    expect(canonicaliseUrl('https://example.com:8443')).toBe('https://example.com:8443')
  })

  it('maps URL spellings of the same website to one value', () => {
    expect(canonicaliseUrl('HTTPS://Example.COM:443/')).toBe(canonicaliseUrl('https://example.com'))
  })

  it('keeps the path and query', () => {
    expect(canonicaliseUrl('https://example.com/blog?page=2')).toBe('https://example.com/blog?page=2')
  })

  it('returns empty for invalid or non-http(s) values', () => {
    expect(canonicaliseUrl('')).toBe('')
    expect(canonicaliseUrl('not a url')).toBe('')
    expect(canonicaliseUrl('ftp://example.com')).toBe('')
    expect(canonicaliseUrl('https://')).toBe('')
  })

  it('leaves the input normaliser unchanged', () => {
    expect(normaliseUrl('example.com')).toBe('https://example.com')
    expect(normaliseUrl('https://Example.COM/')).toBe('https://Example.COM/')
    expect(isValidUrl('https://example.com')).toBe(true)
    expect(isValidUrl('not a url')).toBe(false)
  })
})
