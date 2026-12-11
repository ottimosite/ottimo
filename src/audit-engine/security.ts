import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

/**
 * A guard rejection. Most are security blocks, but two are not: a target
 * that is not a valid URL and a hostname that does not resolve carry
 * their own error codes (L3) so the report can say what actually
 * happened instead of calling both a safety block.
 */
export class AuditSecurityError extends Error {
  readonly code?: 'invalid_url' | 'dns_failure'

  constructor(message: string, code?: 'invalid_url' | 'dns_failure') {
    super(message)
    this.name = 'AuditSecurityError'
    this.code = code
  }
}

const blocked4 = (ip: string) => {
  const [a, b] = ip.split('.').map(Number)
  return (
    a === 0 ||
    a === 10 ||
    (a === 100 && b >= 64 && b <= 127) ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && b >= 18 && b <= 19) ||
    a >= 224
  )
}

const blocked6 = (ip: string) => {
  const value = ip.toLowerCase()
  return (
    value === '::' ||
    value === '::1' ||
    value.startsWith('fc') ||
    value.startsWith('fd') ||
    value.startsWith('fe8') ||
    value.startsWith('fe9') ||
    value.startsWith('fea') ||
    value.startsWith('feb') ||
    value.startsWith('ff') ||
    value.startsWith('2001:db8:') ||
    value.startsWith('2001:0db8:') ||
    // NAT64 well-known prefix 64:ff9b::/96 — the last 32 bits embed an IPv4
    // address, which the mapped-IPv6 unwrap below does not see, so the
    // whole prefix is blocked (first/second group zero-padded forms too).
    value.startsWith('64:ff9b:') ||
    value.startsWith('0064:ff9b:') ||
    value.startsWith('64:0ff9b:') ||
    value.startsWith('0064:0ff9b:') ||
    // Teredo 2001::/32 — the second group must be zero, compressed or
    // written out.
    value.startsWith('2001::') ||
    value.startsWith('2001:0:') ||
    value.startsWith('2001:00:') ||
    value.startsWith('2001:000:') ||
    value.startsWith('2001:0000:') ||
    // 6to4 2002::/16 — the whole first group is the prefix.
    value.startsWith('2002:')
  )
}

const normaliseAddress = (ip: string): string => ip.replace(/^\[/, '').replace(/\]$/, '').toLowerCase()

const mappedIpv4FromIpv6 = (ip: string): string | null => {
  const value = normaliseAddress(ip)
  if (isIP(value) !== 6) return null

  if (value.startsWith('::ffff:')) {
    const mapped = value.slice('::ffff:'.length)
    if (isIP(mapped) === 4) return mapped
  }

  const parts = value.split(':')
  const expanded: string[] = []
  const emptyIndex = parts.indexOf('')

  if (emptyIndex >= 0) {
    const left = parts.slice(0, emptyIndex).filter(Boolean)
    const right = parts.slice(emptyIndex + 1).filter(Boolean)
    expanded.push(...left, ...Array(8 - left.length - right.length).fill('0'), ...right)
  } else {
    expanded.push(...parts)
  }

  if (expanded.length !== 8) return null
  if (expanded.slice(0, 6).map(part => part.padStart(4, '0')).join(':') !== '0000:0000:0000:0000:0000:ffff') {
    return null
  }

  const high = Number.parseInt(expanded[6], 16)
  const low = Number.parseInt(expanded[7], 16)
  return [high >> 8, high & 255, low >> 8, low & 255].join('.')
}

export const isBlockedAddress = (ip: string): boolean => {
  const value = normaliseAddress(ip)
  if (isIP(value) === 4) return blocked4(value)
  if (isIP(value) !== 6) return true

  const mapped = mappedIpv4FromIpv6(value)
  if (mapped) return blocked4(mapped)

  return blocked6(value)
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata',
  'metadata.google.internal',
  'instance-data',
])

const hasBlockedHostname = (hostname: string): boolean => {
  const normalised = hostname.toLowerCase().replace(/\.$/, '')
  return (
    BLOCKED_HOSTNAMES.has(normalised) ||
    normalised.endsWith('.localhost') ||
    normalised.endsWith('.local') ||
    normalised.endsWith('.internal')
  )
}

export function assertSafeUrlShape(rawUrl: string): URL {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    throw new AuditSecurityError('The audit target is not a valid URL.', 'invalid_url')
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new AuditSecurityError('Only HTTP and HTTPS audit targets are supported.')
  }
  if (url.username || url.password) {
    throw new AuditSecurityError('URLs containing credentials are not permitted.')
  }
  if (url.port && !['80', '443'].includes(url.port)) {
    throw new AuditSecurityError('Only standard HTTP and HTTPS ports are permitted.')
  }
  if (hasBlockedHostname(url.hostname)) {
    throw new AuditSecurityError('Internal audit targets are not permitted.')
  }

  const literalHostname = normaliseAddress(url.hostname)
  if (isIP(literalHostname) && isBlockedAddress(literalHostname)) {
    throw new AuditSecurityError('The audit target resolves to a private or reserved network address.')
  }

  return url
}

export async function assertPublicTarget(rawUrl: string): Promise<URL> {
  const url = assertSafeUrlShape(rawUrl)

  let addresses
  try {
    addresses = await lookup(url.hostname, { all: true, verbatim: true })
  } catch {
    throw new AuditSecurityError('The audit target hostname could not be resolved.', 'dns_failure')
  }

  if (!addresses.length || addresses.some(address => isBlockedAddress(address.address))) {
    throw new AuditSecurityError('The audit target resolves to a private or reserved network address.')
  }

  return url
}

export async function assertRedirectTarget(rawUrl: string): Promise<URL> {
  return assertPublicTarget(rawUrl)
}
