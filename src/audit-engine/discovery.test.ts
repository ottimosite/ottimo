import { beforeEach, describe, expect, it, vi } from 'vitest'
import { discoverAiReadiness, discoverRobots, discoverSitemaps, isAllowedByRobots, type RobotsPolicy } from './discovery'

const responses = new Map<string, { status: number; body: string }>()

beforeEach(() => {
  responses.clear()
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    const response = responses.get(url)
    if (!response) return new Response('', { status: 404 })
    return new Response(response.body, {
      status: response.status,
      headers: { 'content-type': 'application/xml' },
    })
  }))
})

describe('discovery', () => {
  it('parses wildcard robots directives and sitemap declarations', async () => {
    responses.set('https://example.com/robots.txt', {
      status: 200,
      body: 'User-agent: *\nDisallow: /private\nAllow: /private/public\nSitemap: https://example.com/sitemaps/index.xml',
    })

    const robots = await discoverRobots('https://example.com/')
    expect(robots.found).toBe(true)
    expect(robots.sitemaps).toEqual(['https://example.com/sitemaps/index.xml'])
    expect(isAllowedByRobots('https://example.com/private', robots)).toBe(false)
    expect(isAllowedByRobots('https://example.com/private/public', robots)).toBe(true)
  })

  it('walks sitemap indexes and child sitemap shards', async () => {
    responses.set('https://example.com/robots.txt', { status: 404, body: '' })
    responses.set('https://example.com/sitemap.xml', {
      status: 200,
      body: '<sitemapindex><sitemap><loc>https://example.com/sitemap-a.xml</loc></sitemap><sitemap><loc>https://example.com/sitemap-b.xml</loc></sitemap></sitemapindex>',
    })
    responses.set('https://example.com/sitemap_index.xml', { status: 404, body: '' })
    responses.set('https://example.com/sitemap-a.xml', {
      status: 200,
      body: '<urlset><url><loc>https://example.com/one</loc></url></urlset>',
    })
    responses.set('https://example.com/sitemap-b.xml', {
      status: 200,
      body: '<urlset><url><loc><![CDATA[https://example.com/two#fragment]]></loc></url></urlset>',
    })

    const robots = await discoverRobots('https://example.com/')
    const sitemap = await discoverSitemaps('https://example.com/', robots)
    expect(sitemap.found).toBe(true)
    expect(sitemap.documents).toEqual(expect.arrayContaining([
      'https://example.com/sitemap.xml',
      'https://example.com/sitemap-a.xml',
      'https://example.com/sitemap-b.xml',
    ]))
    expect(sitemap.urls).toEqual(expect.arrayContaining(['https://example.com/one', 'https://example.com/two']))
  })
})

describe('discoverAiReadiness', () => {
  it('discovers llms.txt content and per-agent robots groups', async () => {
    responses.set('https://example.com/llms.txt', {
      status: 200,
      body: '# Example\n\n> A test site.\n\n## Products\n\n- [Widgets](https://example.com/widgets)\n- [Pricing](https://example.com/pricing)\n',
    })
    responses.set('https://example.com/robots.txt', {
      status: 200,
      body: 'User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /private\nSitemap: https://example.com/sitemap.xml',
    })

    const profile = await discoverAiReadiness('https://example.com/')
    expect(profile.llmsTxt?.status).toBe(200)
    expect(profile.llmsTxt?.bytes).toBeGreaterThan(0)
    expect(profile.llmsTxt?.headings).toBe(2)
    expect(profile.llmsTxt?.links).toBe(2)
    expect(profile.robots?.status).toBe(200)
    expect(profile.robots?.groups).toEqual([
      { userAgents: ['GPTBot'], disallow: ['/'], allow: [] },
      { userAgents: ['*'], disallow: ['/private'], allow: [] },
    ])
    expect(profile.robots?.sitemaps).toEqual(['https://example.com/sitemap.xml'])
  })

  it('reports absent files as not found, not as fetch failures', async () => {
    responses.set('https://example.com/llms.txt', { status: 404, body: '' })
    responses.set('https://example.com/robots.txt', { status: 404, body: '' })

    const profile = await discoverAiReadiness('https://example.com/')
    expect(profile.llmsTxt).toEqual({ status: 404, bytes: 0, headings: 0, links: 0 })
    expect(profile.robots).toEqual({ status: 404, groups: [], sitemaps: [] })
  })

  it('reports an unreachable origin as unfetched, not as absent', async () => {
    const profile = await discoverAiReadiness('https://unreachable.test/')
    expect(profile.llmsTxt).toBeNull()
    expect(profile.robots).toBeNull()
  })

  it('counts an empty llms.txt as present-but-empty, not as content', async () => {
    responses.set('https://example.com/llms.txt', { status: 200, body: '' })
    responses.set('https://example.com/robots.txt', { status: 404, body: '' })

    const profile = await discoverAiReadiness('https://example.com/')
    expect(profile.llmsTxt?.status).toBe(200)
    expect(profile.llmsTxt?.bytes).toBe(0)
    expect(profile.llmsTxt?.headings).toBe(0)
    expect(profile.llmsTxt?.links).toBe(0)
  })
})

describe('isAllowedByRobots', () => {
  const robotsPolicy = (disallow: string[], allow: string[] = []): RobotsPolicy => ({
    found: true,
    sitemaps: [],
    disallow,
    allow,
  })

  it('disallows paths matching a wildcard rule', () => {
    const policy = robotsPolicy(['/private/*.pdf'])
    expect(isAllowedByRobots('https://example.com/private/report.pdf', policy)).toBe(false)
    expect(isAllowedByRobots('https://example.com/private/report.html', policy)).toBe(true)
    expect(isAllowedByRobots('https://example.com/public/report.pdf', policy)).toBe(true)
  })

  it('supports the $ end-anchor', () => {
    const anchored = robotsPolicy(['/*.pdf$'])
    expect(isAllowedByRobots('https://example.com/a.pdf', anchored)).toBe(false)
    expect(isAllowedByRobots('https://example.com/a.pdf/b', anchored)).toBe(true)
    expect(isAllowedByRobots('https://example.com/a.pdf?x=1', anchored)).toBe(true)
    const unanchored = robotsPolicy(['/*.pdf'])
    expect(isAllowedByRobots('https://example.com/a.pdf/b', unanchored)).toBe(false)
  })

  it('keeps plain prefix rules working', () => {
    const policy = robotsPolicy(['/private'])
    expect(isAllowedByRobots('https://example.com/private', policy)).toBe(false)
    expect(isAllowedByRobots('https://example.com/private/page', policy)).toBe(false)
    expect(isAllowedByRobots('https://example.com/public', policy)).toBe(true)
  })

  it('treats Disallow: / as matching every path', () => {
    const policy = robotsPolicy(['/'])
    expect(isAllowedByRobots('https://example.com/anything', policy)).toBe(false)
    expect(isAllowedByRobots('https://example.com/', policy)).toBe(false)
  })

  it('lets an equal-length Allow beat a Disallow', () => {
    const policy = robotsPolicy(['/'], ['/'])
    expect(isAllowedByRobots('https://example.com/anything', policy)).toBe(true)
  })

  it('lets a longer wildcard Allow beat a shorter Disallow', () => {
    const policy = robotsPolicy(['/private'], ['/private/*.pdf'])
    expect(isAllowedByRobots('https://example.com/private/x.pdf', policy)).toBe(true)
    expect(isAllowedByRobots('https://example.com/private/x.html', policy)).toBe(false)
  })

  it('parses wildcard rules from robots.txt and enforces them', async () => {
    responses.set('https://example.com/robots.txt', {
      status: 200,
      body: 'User-agent: *\nDisallow: /private/*.pdf\nAllow: /private/public',
    })

    const robots = await discoverRobots('https://example.com/')
    expect(robots.disallow).toEqual(['/private/*.pdf'])
    expect(isAllowedByRobots('https://example.com/private/report.pdf', robots)).toBe(false)
    expect(isAllowedByRobots('https://example.com/private/report.html', robots)).toBe(true)
  })
})
