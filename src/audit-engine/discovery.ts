import { assertPublicTarget } from './security'
import type { AiReadinessProfile } from './types'

const MAX_SITEMAP_DOCUMENTS = 20
const MAX_SITEMAP_URLS = 5_000
const FETCH_TIMEOUT_MS = 5_000
const MAX_BODY_BYTES = 2 * 1024 * 1024

export interface RobotsPolicy {
  found: boolean
  sitemaps: string[]
  disallow: string[]
  allow: string[]
}

export interface SitemapDiscovery {
  found: boolean
  documents: string[]
  urls: string[]
}

export interface SiteDiscovery {
  robots: RobotsPolicy
  sitemap: SitemapDiscovery
}

const normaliseUrl = (raw: string, base: string) => {
  const url = new URL(raw, base)
  url.hash = ''
  return url.href
}

const sameOrigin = (candidate: string, origin: string) => {
  try { return new URL(candidate).origin === new URL(origin).origin } catch { return false }
}

const fetchText = async (rawUrl: string) => {
  let current = rawUrl
  for (let redirects = 0; redirects <= 5; redirects += 1) {
    const target = await assertPublicTarget(current)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
    try {
      const response = await fetch(target.href, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          accept: 'text/plain,application/xml,text/xml;q=0.9,*/*;q=0.1',
          'user-agent': 'OttimoAuditEngine/0.1 (+https://ottimo-site.netlify.app/)',
        },
      })

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location')
        if (!location || redirects === 5) return undefined
        const redirected = normaliseUrl(location, target.href)
        const safeRedirect = await assertPublicTarget(redirected)
        if (!sameOrigin(safeRedirect.href, target.href)) return undefined
        current = safeRedirect.href
        continue
      }

      if (!response.ok) return undefined
      const buffer = await response.arrayBuffer()
      if (buffer.byteLength > MAX_BODY_BYTES) return undefined
      return new TextDecoder().decode(buffer)
    } catch {
      return undefined
    } finally {
      clearTimeout(timer)
    }
  }
  return undefined
}

const directivePath = (value: string) => {
  try {
    const url = new URL(value, 'https://example.invalid')
    return url.pathname + (url.search || '')
  } catch {
    return value.trim()
  }
}

// Same safe fetch as fetchText, but the HTTP status is part of the
// result: a 404 is a real observation (the file is absent), while
// undefined means the fetch itself failed (network error, timeout,
// redirect problem, or the SSRF check refusing the target).
const fetchTextWithStatus = async (rawUrl: string): Promise<{ status: number; body: string } | undefined> => {
  let current = rawUrl
  for (let redirects = 0; redirects <= 5; redirects += 1) {
    const target = await assertPublicTarget(current)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
    try {
      const response = await fetch(target.href, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          accept: 'text/plain,application/xml,text/xml;q=0.9,*/*;q=0.1',
          'user-agent': 'OttimoAuditEngine/0.1 (+https://ottimo-site.netlify.app/)',
        },
      })

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location')
        if (!location || redirects === 5) return undefined
        const redirected = normaliseUrl(location, target.href)
        const safeRedirect = await assertPublicTarget(redirected)
        if (!sameOrigin(safeRedirect.href, target.href)) return undefined
        current = safeRedirect.href
        continue
      }

      const buffer = await response.arrayBuffer()
      if (buffer.byteLength > MAX_BODY_BYTES) return undefined
      return { status: response.status, body: new TextDecoder().decode(buffer) }
    } catch {
      return undefined
    } finally {
      clearTimeout(timer)
    }
  }
  return undefined
}

export async function discoverRobots(baseUrl: string): Promise<RobotsPolicy> {
  const origin = new URL(baseUrl).origin
  const robotsUrl = new URL('/robots.txt', baseUrl).href
  const body = await fetchText(robotsUrl)
  if (body === undefined) return { found: false, sitemaps: [], disallow: [], allow: [] }

  let applies = false
  const disallow: string[] = []
  const allow: string[] = []
  const sitemaps = new Set<string>()

  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, '').trim()
    if (!line) continue
    const separator = line.indexOf(':')
    if (separator < 0) continue
    const key = line.slice(0, separator).trim().toLowerCase()
    const value = line.slice(separator + 1).trim()
    if (key === 'user-agent') {
      applies = value === '*'
      continue
    }
    if (key === 'sitemap') {
      try {
        const url = normaliseUrl(value, baseUrl)
        if (sameOrigin(url, origin)) sitemaps.add(url)
      } catch { /* Ignore malformed sitemap declarations. */ }
      continue
    }
    if (!applies) continue
    if (key === 'disallow' && value) disallow.push(directivePath(value))
    if (key === 'allow' && value) allow.push(directivePath(value))
  }

  return { found: true, sitemaps: [...sitemaps], disallow, allow }
}

/**
 * Compile a robots.txt path rule (RFC 9309 section 2.3) into a matcher
 * for a URL path (pathname + query). `*` matches any sequence of
 * characters and a trailing `$` anchors the match at the end of the
 * path; everything else is literal. Without `$` the rule is a prefix
 * match, so a plain rule like `/private` keeps its old behaviour while
 * `/private/*.pdf` now matches `/private/report.pdf` and `/*.pdf$` only
 * matches paths that end in `.pdf`.
 */
export const robotsRulePattern = (rule: string): RegExp => {
  const endAnchored = rule.endsWith('$')
  const body = endAnchored ? rule.slice(0, -1) : rule
  const pattern = body
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
  return new RegExp(`^${pattern}${endAnchored ? '$' : ''}`)
}

export function isAllowedByRobots(url: string, policy: RobotsPolicy) {
  if (!policy.found) return true
  const target = new URL(url)
  const path = target.pathname + (target.search || '')
  const matches = (rule: string) => robotsRulePattern(rule).test(path)
  const denied = policy.disallow.filter(matches).sort((a, b) => b.length - a.length)[0]
  const permitted = policy.allow.filter(matches).sort((a, b) => b.length - a.length)[0]
  if (!denied) return true
  return Boolean(permitted && permitted.length >= denied.length)
}

const xmlValues = (body: string, tag: string) =>
  [...body.matchAll(new RegExp('<' + tag + '\\b[^>]*>([\\s\\S]*?)</' + tag + '>', 'gi'))]
    .map(match => match[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim())
    .filter(Boolean)

export async function discoverSitemaps(baseUrl: string, robots: RobotsPolicy): Promise<SitemapDiscovery> {
  const origin = new URL(baseUrl).origin
  const initial = [...new Set([
    ...robots.sitemaps,
    new URL('/sitemap.xml', baseUrl).href,
    new URL('/sitemap_index.xml', baseUrl).href,
  ])]

  const queue = initial
  const documents = new Set<string>()
  const urls = new Set<string>()

  while (queue.length && documents.size < MAX_SITEMAP_DOCUMENTS && urls.size < MAX_SITEMAP_URLS) {
    const candidate = queue.shift()!
    let normalised: string
    try {
      normalised = normaliseUrl(candidate, baseUrl)
      if (!sameOrigin(normalised, origin)) continue
      await assertPublicTarget(normalised)
    } catch {
      continue
    }
    if (documents.has(normalised)) continue

    const body = await fetchText(normalised)
    if (!body) continue
    documents.add(normalised)

    const indexLocs = xmlValues(body, 'sitemap').flatMap(value => xmlValues(value, 'loc'))
    const pageLocs = xmlValues(body, 'url').flatMap(value => xmlValues(value, 'loc'))

    for (const location of indexLocs) {
      try {
        const child = normaliseUrl(location, normalised)
        if (sameOrigin(child, origin) && !documents.has(child)) queue.push(child)
      } catch { /* Ignore malformed sitemap locations. */ }
    }

    for (const location of pageLocs) {
      try {
        const pageUrl = normaliseUrl(location, normalised)
        if (sameOrigin(pageUrl, origin)) urls.add(pageUrl)
      } catch { /* Ignore malformed sitemap locations. */ }
    }
  }

  return { found: documents.size > 0, documents: [...documents], urls: [...urls] }
}

export interface RobotsGroup {
  userAgents: string[]
  disallow: string[]
  allow: string[]
}

// robots.txt groups, kept per user-agent so a rule can be matched to
// a specific crawler. Consecutive User-agent lines belong to the same
// group; a User-agent line after rules starts a new group. An empty
// Disallow value means "allow all", so it is not recorded as a rule.
const parseRobotsGroups = (body: string, baseUrl: string) => {
  const groups: RobotsGroup[] = []
  const sitemaps = new Set<string>()
  let current: RobotsGroup | null = null
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, '').trim()
    if (!line) continue
    const separator = line.indexOf(':')
    if (separator < 0) continue
    const key = line.slice(0, separator).trim().toLowerCase()
    const value = line.slice(separator + 1).trim()
    if (key === 'user-agent') {
      if (!current || current.disallow.length || current.allow.length) {
        current = { userAgents: [], disallow: [], allow: [] }
        groups.push(current)
      }
      if (value) current.userAgents.push(value)
      continue
    }
    if (key === 'sitemap') {
      try {
        sitemaps.add(normaliseUrl(value, baseUrl))
      } catch { /* Ignore malformed sitemap declarations. */ }
      continue
    }
    if (!current) continue
    if (key === 'disallow' && value) current.disallow.push(directivePath(value))
    if (key === 'allow' && value) current.allow.push(directivePath(value))
  }
  return { groups, sitemaps: [...sitemaps] }
}

// The structure llms.txt is supposed to carry: markdown headings
// that name sections, and links to the pages that back them. A file
// with neither is a stub, not a machine-readable summary.
const summariseLlmsTxt = (body: string) => {
  const lines = body.split(/\r?\n/)
  const headings = lines.filter(line => /^#{1,6}\s+\S/.test(line.trim())).length
  const markdownLinks = (body.match(/\]\([^)]*\)/g) ?? []).length
  const autolinks = (body.match(/<https?:\/\/[^>]+>/g) ?? []).length
  const bareUrlLines = lines.filter(line => /^\s*https?:\/\/\S+\s*$/.test(line)).length
  return { bytes: new TextEncoder().encode(body).byteLength, headings, links: markdownLinks + autolinks + bareUrlLines }
}

/**
 * Fetch the two site-level files AI readiness depends on, once per
 * origin. This deliberately re-reads robots.txt even though site
 * discovery already fetched it during the crawl: a single-page audit
 * never runs discovery, and the two reads are small, cached per
 * collector instance, and bounded by the same SSRF rules and 5 s
 * timeout as every other engine fetch.
 */
export async function discoverAiReadiness(baseUrl: string): Promise<AiReadinessProfile> {
  // Each fetch is individually caught: a target the SSRF check
  // refuses (for example an unresolvable host) is an unfetched file,
  // not a reason for this function to throw — the rules turn a null
  // file into an 'unavailable' check.
  const [llms, robots] = await Promise.all([
    fetchTextWithStatus(new URL('/llms.txt', baseUrl).href).catch(() => undefined),
    fetchTextWithStatus(new URL('/robots.txt', baseUrl).href).catch(() => undefined),
  ])
  const llmsTxt = llms === undefined
    ? null
    : llms.status === 200
      ? { status: 200, ...summariseLlmsTxt(llms.body) }
      : { status: llms.status, bytes: 0, headings: 0, links: 0 }
  const robotsProfile = robots === undefined
    ? null
    : robots.status === 200
      ? { status: 200, ...parseRobotsGroups(robots.body, baseUrl) }
      : { status: robots.status, groups: [], sitemaps: [] }
  return { llmsTxt, robots: robotsProfile }
}
