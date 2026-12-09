import { describe, expect, it } from 'vitest'
import { AuditSecurityError, assertSafeUrlShape, assertPublicTarget, isBlockedAddress } from './security'

describe('audit engine security', () => {
  it('blocks private, reserved and link-local IPv4 ranges', () => {
    expect(isBlockedAddress('0.0.0.0')).toBe(true)
    expect(isBlockedAddress('10.0.0.4')).toBe(true)
    expect(isBlockedAddress('127.0.0.1')).toBe(true)
    expect(isBlockedAddress('169.254.169.254')).toBe(true)
    expect(isBlockedAddress('192.168.1.10')).toBe(true)
    expect(isBlockedAddress('198.18.0.1')).toBe(true)
    expect(isBlockedAddress('224.0.0.1')).toBe(true)
    expect(isBlockedAddress('8.8.8.8')).toBe(false)
  })

  it('blocks private, loopback, multicast and documentation IPv6 ranges', () => {
    expect(isBlockedAddress('::')).toBe(true)
    expect(isBlockedAddress('::1')).toBe(true)
    expect(isBlockedAddress('fc00::1')).toBe(true)
    expect(isBlockedAddress('fd00::1')).toBe(true)
    expect(isBlockedAddress('fe80::1')).toBe(true)
    expect(isBlockedAddress('ff02::1')).toBe(true)
    expect(isBlockedAddress('2001:db8::1')).toBe(true)
    expect(isBlockedAddress('2001:4860:4860::8888')).toBe(false)
  })

  it('blocks NAT64, Teredo and 6to4 transition prefixes', () => {
    // NAT64 well-known prefix 64:ff9b::/96 — the last 32 bits embed an IPv4
    // address, so the whole prefix is blocked even when the embedded
    // address is public; the private-embedded case is the one that matters.
    expect(isBlockedAddress('64:ff9b::192.0.2.1')).toBe(true)
    expect(isBlockedAddress('64:ff9b::10.0.0.1')).toBe(true)
    expect(isBlockedAddress('64:ff9b::c000:0201')).toBe(true)
    expect(isBlockedAddress('64:ff9b::8.8.8.8')).toBe(true)
    expect(isBlockedAddress('0064:ff9b::10.0.0.1')).toBe(true)
    // Teredo 2001::/32 — second group zero, compressed or written out.
    expect(isBlockedAddress('2001::4136:e378:8000:63bf:3fff:fdd2')).toBe(true)
    expect(isBlockedAddress('2001:0:4136:e378:8000:63bf:3fff:fdd2')).toBe(true)
    expect(isBlockedAddress('2001:0000:4136:e378:8000:63bf:3fff:fdd2')).toBe(true)
    // 6to4 2002::/16.
    expect(isBlockedAddress('2002:0808:0808::1')).toBe(true)
    expect(isBlockedAddress('2002::1')).toBe(true)
    // Same first group, second group non-zero: not Teredo, stays allowed.
    expect(isBlockedAddress('2001:4860:4860::8888')).toBe(false)
  })

  it('blocks IPv4-mapped IPv6 private targets', () => {
    expect(isBlockedAddress('::ffff:127.0.0.1')).toBe(true)
    expect(isBlockedAddress('::ffff:192.168.1.10')).toBe(true)
    expect(isBlockedAddress('::ffff:8.8.8.8')).toBe(false)
  })

  it('rejects internal hostnames and unsafe URL shapes before DNS resolution', () => {
    expect(() => assertSafeUrlShape('http://localhost')).toThrow(AuditSecurityError)
    expect(() => assertSafeUrlShape('https://service.internal')).toThrow(AuditSecurityError)
    expect(() => assertSafeUrlShape('https://example.local')).toThrow(AuditSecurityError)
    expect(() => assertSafeUrlShape('https://user:pass@example.com')).toThrow(AuditSecurityError)
    expect(() => assertSafeUrlShape('https://example.com:8080')).toThrow(AuditSecurityError)
    expect(() => assertSafeUrlShape('ftp://example.com')).toThrow(AuditSecurityError)
  })

  it('rejects literal private targets before DNS resolution', () => {
    expect(() => assertSafeUrlShape('http://127.0.0.1')).toThrow(AuditSecurityError)
    expect(() => assertSafeUrlShape('http://169.254.169.254')).toThrow(AuditSecurityError)
    expect(() => assertSafeUrlShape('http://[::1]')).toThrow(AuditSecurityError)
  })

  it('rejects literal NAT64, Teredo and 6to4 targets before DNS resolution', () => {
    expect(() => assertSafeUrlShape('http://[64:ff9b::10.0.0.1]')).toThrow(AuditSecurityError)
    expect(() => assertSafeUrlShape('http://[2001::4136:e378:8000:63bf:3fff:fdd2]')).toThrow(AuditSecurityError)
    expect(() => assertSafeUrlShape('http://[2002:0808:0808::1]')).toThrow(AuditSecurityError)
  })

  it('keeps public URL validation available', () => {
    expect(assertSafeUrlShape('https://example.com/path').href).toBe('https://example.com/path')
  })

  it('rejects credentials and non-standard ports through the public async boundary', async () => {
    await expect(assertPublicTarget('https://user:pass@example.com')).rejects.toBeInstanceOf(AuditSecurityError)
    await expect(assertPublicTarget('https://example.com:8080')).rejects.toBeInstanceOf(AuditSecurityError)
  })
})
