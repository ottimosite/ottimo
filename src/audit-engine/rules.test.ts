import { describe, expect, it } from 'vitest'
import { runAuditRules } from './rules'
import { calculateHealth } from './scoring'
import type { AuditReport, PageSnapshot } from './types'

const page: PageSnapshot = {
  requestedUrl: 'https://example.test',
  finalUrl: 'https://example.test',
  status: 200,
  statusText: 'OK',
  contentType: 'text/html',
  redirectChain: ['https://example.test'],
  html: '<html><head><title>Example</title><meta name="description" content="Example page"></head><body><img src="/hero.jpg"></body></html>',
  title: 'Example',
  language: 'en',
  secureContext: true,
  timing: { ttfbMs: 120 },
  resources: [
    { url: 'https://example.test/missing.js', type: 'script', status: 404 },
    { url: 'https://example.test/hero.webp', type: 'image', status: 200, transferSize: 700_000, durationMs: 450 },
  ],
  requestFailures: [],
  accessibility: { violations: [{ id: 'image-alt', impact: 'serious', help: 'Images must have alternate text', description: 'Images must have alternate text', nodes: [{ target: ['img'] }] }] },
}

// The same page as an HTTP error: title, language, meta
// description and fast timings are all present, so without the
// document-failed guard every document-dependent check would pass
// and the 404 would score as a healthy page.
const errorPage: PageSnapshot = {
  ...page,
  status: 404,
  statusText: 'Not Found',
  timing: { ttfbMs: 120, fcpMs: 300, lcpMs: 500, cls: 0.01, inpMs: 80 },
  resources: [{ url: 'https://example.test/app.js', type: 'script', failed: true }],
  requestFailures: [{ url: 'https://example.test/app.js', errorText: 'net::ERR_ABORTED' }],
  searchVisibility: { titlePresent: true, metaDescriptionPresent: true, canonicalPresent: true, canonicalUrl: 'https://example.test', canonicalSameOrigin: true, canonicalNormalised: true, h1Count: 1, structuredDataCount: 0, openGraphPresent: false, twitterCardPresent: false, sitemapLinked: false },
}

describe('audit engine rules', () => {
  it('attributes resource weight and slow resource timing', () => {
    const context = {
      page: {
        ...page,
        resources: [
          { url: 'https://example.test/app.js', type: 'script', status: 200, transferSize: 400_000, durationMs: 1500 },
          { url: 'https://example.test/hero.webp', type: 'image', status: 200, transferSize: 600_000, durationMs: 500 },
        ],
      },
      evidence: [] as import('./types').AuditEvidence[],
      measurements: [] as import('./types').AuditMeasurement[],
      checks: [] as import('./types').AuditCheck[],
      findings: [] as import('./types').AuditFinding[],
    }
    runAuditRules(context, ['performance'])
    expect(context.measurements.find(item => item.metric === 'page-transfer-size')?.value).toBe(1_000_000)
    expect(context.measurements.find(item => item.metric === 'script-transfer-size')?.value).toBe(400_000)
    expect(context.findings.some(item => item.title === 'Resource has a long load duration')).toBe(true)
  })

  it('creates evidence-backed findings without calculating a synthetic score', () => {
    const context = { page, evidence: [] as import('./types').AuditEvidence[], measurements: [] as import('./types').AuditMeasurement[], checks: [] as import('./types').AuditCheck[], findings: [] as import('./types').AuditFinding[] }
    runAuditRules(context, ['performance', 'accessibility', 'seo', 'technical'])
    expect(context.measurements.some(item => item.metric === 'ttfb')).toBe(true)
    expect(context.findings.some(item => item.category === 'accessibility')).toBe(true)
    expect(context.findings.some(item => item.category === 'technical')).toBe(true)
    expect(context.findings.some(item => item.category === 'performance' && item.scope === 'resource')).toBe(true)
    expect(context.checks.some(item => item.criterion === 'title' && item.status === 'pass')).toBe(true)
    expect(context.evidence.every(item => item.id)).toBe(true)
  })

  it('fails the network-failed-resources check for a same-origin script failure', () => {
    const context = {
      page: {
        ...page,
        requestFailures: [{ url: 'https://example.test/app.js', errorText: 'net::ERR_ABORTED' }],
        resources: [
          ...page.resources,
          { url: 'https://example.test/app.js', type: 'script', failed: true },
        ],
      },
      evidence: [] as import('./types').AuditEvidence[],
      measurements: [] as import('./types').AuditMeasurement[],
      checks: [] as import('./types').AuditCheck[],
      findings: [] as import('./types').AuditFinding[],
    }
    runAuditRules(context, ['technical'])
    expect(context.checks.find(item => item.criterion === 'network-failed-resources')?.status).toBe('fail')
    const finding = context.findings.find(item => item.title === 'Resource could not be loaded')
    expect(finding?.severity).toBe('high')
    expect(finding?.resourceUrl).toBe('https://example.test/app.js')
    expect(finding?.summary).toContain('net::ERR_ABORTED')
  })

  it('rates a third-party image failure low', () => {
    const context = {
      page: {
        ...page,
        requestFailures: [{ url: 'https://tracker.example/pixel.gif', errorText: 'net::ERR_NAME_NOT_RESOLVED' }],
        resources: [
          ...page.resources,
          { url: 'https://tracker.example/pixel.gif', type: 'image', failed: true },
        ],
      },
      evidence: [] as import('./types').AuditEvidence[],
      measurements: [] as import('./types').AuditMeasurement[],
      checks: [] as import('./types').AuditCheck[],
      findings: [] as import('./types').AuditFinding[],
    }
    runAuditRules(context, ['technical'])
    expect(context.checks.find(item => item.criterion === 'network-failed-resources')?.status).toBe('fail')
    const finding = context.findings.find(item => item.resourceUrl === 'https://tracker.example/pixel.gif')
    expect(finding?.severity).toBe('low')
  })

  it('passes the network-failed-resources check when nothing failed', () => {
    const context = { page, evidence: [] as import('./types').AuditEvidence[], measurements: [] as import('./types').AuditMeasurement[], checks: [] as import('./types').AuditCheck[], findings: [] as import('./types').AuditFinding[] }
    runAuditRules(context, ['technical'])
    expect(context.checks.find(item => item.criterion === 'network-failed-resources')?.status).toBe('pass')
    expect(context.findings.some(item => item.title === 'Resource could not be loaded')).toBe(false)
  })

  it('labels a synthetic INP measurement as lab data, not real-user data', () => {
    const context = {
      page: { ...page, timing: { ...page.timing, inpMs: 150, inpSynthetic: true, inpInteractions: 4 } },
      evidence: [] as import('./types').AuditEvidence[],
      measurements: [] as import('./types').AuditMeasurement[],
      checks: [] as import('./types').AuditCheck[],
      findings: [] as import('./types').AuditFinding[],
    }
    runAuditRules(context, ['performance'])
    expect(context.measurements.find(item => item.metric === 'inp')?.source).toBe('EventTiming (synthetic lab interactions)')
    expect(context.measurements.find(item => item.metric === 'inp')?.status).toBe('measured')
  })

  it('keeps the plain EventTiming source for a non-synthetic INP', () => {
    const context = {
      page: { ...page, timing: { ...page.timing, inpMs: 150 } },
      evidence: [] as import('./types').AuditEvidence[],
      measurements: [] as import('./types').AuditMeasurement[],
      checks: [] as import('./types').AuditCheck[],
      findings: [] as import('./types').AuditFinding[],
    }
    runAuditRules(context, ['performance'])
    expect(context.measurements.find(item => item.metric === 'inp')?.source).toBe('EventTiming')
  })

  it('fails a cross-origin canonical and gives it score impact', () => {
    const crossOrigin = { page: { ...page, searchVisibility: { titlePresent: true, metaDescriptionPresent: true, canonicalPresent: true, canonicalUrl: 'https://canonical.example/page', canonicalSameOrigin: false, canonicalNormalised: true, h1Count: 1, structuredDataCount: 0, openGraphPresent: false, twitterCardPresent: false, sitemapLinked: false } }, evidence: [] as import('./types').AuditEvidence[], measurements: [] as import('./types').AuditMeasurement[], checks: [] as import('./types').AuditCheck[], findings: [] as import('./types').AuditFinding[] }
    runAuditRules(crossOrigin, ['seo'])
    // The check used to pass on any parseable canonical, which left
    // this finding with zero score impact: the scorer only penalises
    // failed checks.
    expect(crossOrigin.checks.find(item => item.criterion === 'canonical-url')?.status).toBe('fail')
    expect(crossOrigin.checks.find(item => item.criterion === 'canonical-url')?.message).toBe('The canonical URL points to another origin.')
    expect(crossOrigin.findings.some(item => item.title === 'Canonical URL points to another origin')).toBe(true)
    expect(crossOrigin.evidence.some(item => item.value === 'https://canonical.example/page')).toBe(true)

    // Same page, same-origin canonical: the check passes and the
    // SEO score is higher — the finding now moves the score.
    const sameOrigin = { page: { ...crossOrigin.page, searchVisibility: { ...crossOrigin.page.searchVisibility, canonicalUrl: 'https://example.test/page', canonicalSameOrigin: true } }, evidence: [] as import('./types').AuditEvidence[], measurements: [] as import('./types').AuditMeasurement[], checks: [] as import('./types').AuditCheck[], findings: [] as import('./types').AuditFinding[] }
    runAuditRules(sameOrigin, ['seo'])
    expect(sameOrigin.checks.find(item => item.criterion === 'canonical-url')?.status).toBe('pass')
    expect(sameOrigin.findings.some(item => item.title === 'Canonical URL points to another origin')).toBe(false)
    const reportFor = (context: typeof crossOrigin): AuditReport => ({ engineVersion: 'test', run: { id: 'test', status: 'completed', startedAt: '2026-12-10T00:00:00.000Z', completedAt: '2026-12-10T00:00:01.000Z', durationMs: 1000 }, measurements: context.measurements, checks: context.checks, findings: context.findings, evidence: context.evidence })
    const crossScore = calculateHealth([reportFor(crossOrigin)]).categoryScores.find(item => item.category === 'seo')?.score
    const sameScore = calculateHealth([reportFor(sameOrigin)]).categoryScores.find(item => item.category === 'seo')?.score
    expect(crossScore).toBeLessThan(sameScore as number)
  })

  it('passes a self-referencing canonical', () => {
    const context = { page: { ...page, searchVisibility: { titlePresent: true, metaDescriptionPresent: true, canonicalPresent: true, canonicalUrl: 'https://example.test', canonicalSameOrigin: true, canonicalNormalised: true, h1Count: 1, structuredDataCount: 0, openGraphPresent: false, twitterCardPresent: false, sitemapLinked: false } }, evidence: [] as import('./types').AuditEvidence[], measurements: [] as import('./types').AuditMeasurement[], checks: [] as import('./types').AuditCheck[], findings: [] as import('./types').AuditFinding[] }
    runAuditRules(context, ['seo'])
    expect(context.checks.find(item => item.criterion === 'canonical-url')?.status).toBe('pass')
    expect(context.checks.find(item => item.criterion === 'canonical-url')?.message).toBe('The canonical URL is a valid normalised URL.')
    expect(context.findings.some(item => item.title.startsWith('Canonical URL'))).toBe(false)
  })

  it('still fails an unparseable canonical', () => {
    const context = { page: { ...page, searchVisibility: { titlePresent: true, metaDescriptionPresent: true, canonicalPresent: true, canonicalUrl: undefined, canonicalSameOrigin: undefined, canonicalNormalised: false, h1Count: 1, structuredDataCount: 0, openGraphPresent: false, twitterCardPresent: false, sitemapLinked: false } }, evidence: [] as import('./types').AuditEvidence[], measurements: [] as import('./types').AuditMeasurement[], checks: [] as import('./types').AuditCheck[], findings: [] as import('./types').AuditFinding[] }
    runAuditRules(context, ['seo'])
    expect(context.checks.find(item => item.criterion === 'canonical-url')?.status).toBe('fail')
    expect(context.checks.find(item => item.criterion === 'canonical-url')?.message).toBe('The canonical URL could not be normalised.')
    const finding = context.findings.find(item => item.title === 'Canonical URL is invalid')
    expect(finding?.severity).toBe('medium')
  })

  it('reports document-dependent checks as unavailable on an HTTP error page', () => {
    const context = { page: errorPage, evidence: [] as import('./types').AuditEvidence[], measurements: [] as import('./types').AuditMeasurement[], checks: [] as import('./types').AuditCheck[], findings: [] as import('./types').AuditFinding[] }
    runAuditRules(context, ['performance', 'accessibility', 'seo', 'technical', 'ai'])

    // Everything that judges the document is unknown: the HTML is
    // the server's error response, not the audited page.
    for (const criterion of ['ttfb', 'fcp', 'lcp', 'cls', 'inp', 'title', 'meta-description', 'viewport', 'canonical-url', 'document-language', 'image-alt', 'resource-http-status', 'network-failed-resources', 'structured-data-present', 'structured-data-valid']) {
      expect(context.checks.find(item => item.criterion === criterion)?.status).toBe('unavailable')
    }

    // The error itself is still recorded, once, as the only failure.
    expect(context.checks.find(item => item.criterion === 'document-http-status')?.status).toBe('fail')
    expect(context.findings).toHaveLength(1)
    expect(context.findings[0].title).toBe('Main document returned HTTP 404')
    expect(context.findings[0].severity).toBe('medium')

    // The page cannot be scored as a real page: only the error is
    // measured, so there is no overall score.
    const report: AuditReport = { engineVersion: 'test', run: { id: 'test', status: 'completed', startedAt: '2026-12-10T00:00:00.000Z', completedAt: '2026-12-10T00:00:01.000Z', durationMs: 1000 }, measurements: context.measurements, checks: context.checks, findings: context.findings, evidence: context.evidence }
    const health = calculateHealth([report])
    expect(health.status).toBe('not-measured')
    expect(health.failed).toBe(1)
    expect(health.checks).toBe(1)
    expect(health.unavailable).toBe(19)
    expect(health.measuredCategories).toEqual([])
    expect(health.categoryScores.find(item => item.category === 'technical')?.score).toBe(50)
    for (const category of ['performance', 'accessibility', 'seo', 'ai'] as const) {
      expect(health.categoryScores.find(item => item.category === category)?.score).toBeUndefined()
    }
  })

  it('recognises a meta description declared content-first or with an apostrophe', () => {
    // The old regex required name before content and stopped at any
    // quote, so content-first tags were missed and `It's ...` was
    // truncated to `It`.
    for (const [html, expected] of [
      ['<html><head><title>Example</title><meta content="Content first wins" name="description"></head><body></body></html>', 'Content first wins'],
      ['<html><head><title>Example</title><meta name="description" content="It\'s a great page"></head><body></body></html>', "It's a great page"],
      ["<html><head><title>Example</title><meta name='description' content='Plain single quotes'></head><body></body></html>", 'Plain single quotes'],
    ] as const) {
      const context = { page: { ...page, html }, evidence: [] as import('./types').AuditEvidence[], measurements: [] as import('./types').AuditMeasurement[], checks: [] as import('./types').AuditCheck[], findings: [] as import('./types').AuditFinding[] }
      runAuditRules(context, ['seo'])
      expect(context.checks.find(item => item.criterion === 'meta-description')?.status).toBe('pass')
      expect(context.evidence.find(item => item.description === 'Meta description')?.value).toBe(expected)
      expect(context.findings.some(item => item.title === 'Page is missing a meta description')).toBe(false)
    }
  })

  it('checks for a viewport meta tag', () => {
    // The base fixture has no viewport tag: fail with one finding.
    const missing = { page, evidence: [] as import('./types').AuditEvidence[], measurements: [] as import('./types').AuditMeasurement[], checks: [] as import('./types').AuditCheck[], findings: [] as import('./types').AuditFinding[] }
    runAuditRules(missing, ['seo'])
    expect(missing.checks.find(item => item.criterion === 'viewport')?.status).toBe('fail')
    expect(missing.findings.filter(item => item.title === 'Page is missing a viewport meta tag')).toHaveLength(1)

    // With the tag present the check passes and no finding is raised.
    const present = { page: { ...page, html: '<html><head><title>Example</title><meta name="description" content="Example page"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body></body></html>' }, evidence: [] as import('./types').AuditEvidence[], measurements: [] as import('./types').AuditMeasurement[], checks: [] as import('./types').AuditCheck[], findings: [] as import('./types').AuditFinding[] }
    runAuditRules(present, ['seo'])
    expect(present.checks.find(item => item.criterion === 'viewport')?.status).toBe('pass')
    expect(present.findings.some(item => item.title === 'Page is missing a viewport meta tag')).toBe(false)
  })

  it('measures image-alt once when axe and the page agree', () => {
    // The base fixture has both signals for the same image: an
    // <img> without alt in the HTML and an axe image-alt violation.
    // It must produce one check and one finding, not two.
    const context = { page, evidence: [] as import('./types').AuditEvidence[], measurements: [] as import('./types').AuditMeasurement[], checks: [] as import('./types').AuditCheck[], findings: [] as import('./types').AuditFinding[] }
    runAuditRules(context, ['accessibility'])
    expect(context.checks.some(item => item.criterion === 'axe-image-alt')).toBe(false)
    expect(context.checks.find(item => item.criterion === 'image-alt')?.status).toBe('fail')
    const findings = context.findings.filter(item => item.title === 'Images are missing alternative text')
    expect(findings).toHaveLength(1)
    expect(findings[0].resourceUrl).toBe('https://example.test/hero.jpg')
    expect(context.findings.some(item => item.title === 'Images must have alternate text')).toBe(false)
  })

  it('gives axe findings specific guidance for a known rule', () => {
    const context = {
      page: {
        ...page,
        html: '<html><head><title>Example</title></head><body><button></button></body></html>',
        accessibility: {
          violations: [
            {
              id: 'button-name',
              impact: 'critical',
              help: 'Buttons must have discernible text',
              description: 'Ensure buttons have discernible text',
              nodes: [{ target: ['button'] }],
            },
          ],
        },
      },
      evidence: [] as import('./types').AuditEvidence[],
      measurements: [] as import('./types').AuditMeasurement[],
      checks: [] as import('./types').AuditCheck[],
      findings: [] as import('./types').AuditFinding[],
    }
    runAuditRules(context, ['accessibility'])
    const findings = context.findings.filter(item => item.title === 'Buttons must have discernible text')
    expect(findings).toHaveLength(1)
    expect(findings[0].impact).toBe(
      'Screen reader users cannot tell what the button does, because it has no discernible text.',
    )
    expect(findings[0].recommendation).toBe(
      'Give every button discernible text, an aria-label, or an aria-labelledby reference that names its action.',
    )
  })

  it('falls back to the generic wording for an unmapped axe rule', () => {
    const context = {
      page: {
        ...page,
        html: '<html><head><title>Example</title></head><body></body></html>',
        accessibility: {
          violations: [
            {
              id: 'some-future-rule',
              impact: 'moderate',
              help: 'Some future rule',
              description: 'Ensure some future thing',
              nodes: [{ target: ['div'] }],
            },
          ],
        },
      },
      evidence: [] as import('./types').AuditEvidence[],
      measurements: [] as import('./types').AuditMeasurement[],
      checks: [] as import('./types').AuditCheck[],
      findings: [] as import('./types').AuditFinding[],
    }
    runAuditRules(context, ['accessibility'])
    const findings = context.findings.filter(item => item.title === 'Some future rule')
    expect(findings).toHaveLength(1)
    expect(findings[0].impact).toBe(
      'axe-core identified an accessibility rule violation in the rendered page.',
    )
    expect(findings[0].recommendation).toBe(
      'Review the affected nodes and fix the underlying WCAG issue.',
    )
  })

  it('still skips the axe image-alt violation and keeps the image-alt finding', () => {
    const context = {
      page,
      evidence: [] as import('./types').AuditEvidence[],
      measurements: [] as import('./types').AuditMeasurement[],
      checks: [] as import('./types').AuditCheck[],
      findings: [] as import('./types').AuditFinding[],
    }
    runAuditRules(context, ['accessibility'])
    expect(context.checks.some(item => item.criterion === 'axe-image-alt')).toBe(false)
    expect(context.findings.some(item => item.title === 'Images must have alternate text')).toBe(false)
    const findings = context.findings.filter(item => item.title === 'Images are missing alternative text')
    expect(findings).toHaveLength(1)
    expect(findings[0].impact).toBe('Screen-reader users may miss meaningful image content.')
    expect(findings[0].recommendation).toBe(
      'Add concise alt text to informative images and empty alt text to decorative images.',
    )
  })

  it('ignores images that never render: comments, noscript and template', () => {
    const context = {
      page: {
        ...page,
        html: '<html><head><title>Example</title></head><body><!-- <img src="/comment.jpg"> --><noscript><img src="/noscript.jpg"></noscript><template><img src="/template.jpg"></template></body></html>',
        accessibility: { violations: [] },
      },
      evidence: [] as import('./types').AuditEvidence[],
      measurements: [] as import('./types').AuditMeasurement[],
      checks: [] as import('./types').AuditCheck[],
      findings: [] as import('./types').AuditFinding[],
    }
    runAuditRules(context, ['accessibility'])
    expect(context.checks.find(item => item.criterion === 'image-alt')?.status).toBe('pass')
    expect(context.findings.some(item => item.title === 'Images are missing alternative text')).toBe(false)

    // One real image among the non-rendered ones is still caught.
    const realContext = {
      page: {
        ...context.page,
        html: '<html><head><title>Example</title></head><body><!-- <img src="/comment.jpg"> --><img src="/real.jpg"></body></html>',
      },
      evidence: [] as import('./types').AuditEvidence[],
      measurements: [] as import('./types').AuditMeasurement[],
      checks: [] as import('./types').AuditCheck[],
      findings: [] as import('./types').AuditFinding[],
    }
    runAuditRules(realContext, ['accessibility'])
    const findings = realContext.findings.filter(item => item.title === 'Images are missing alternative text')
    expect(findings).toHaveLength(1)
    expect(findings[0].resourceUrl).toBe('https://example.test/real.jpg')
  })

  it('ignores images inside unterminated comments, noscript and template', () => {
    // An unterminated opener swallows the rest of the document in a
    // browser, so any <img> after it never renders and must not be
    // counted. The strips must consume through end of string, not
    // just through a closing tag that never comes.
    for (const html of [
      '<html><head><title>Example</title></head><body><!-- <img src="/comment.jpg">',
      '<html><head><title>Example</title></head><body><noscript><img src="/noscript.jpg">',
      '<html><head><title>Example</title></head><body><template><img src="/template.jpg">',
    ]) {
      const context = {
        page: {
          ...page,
          html,
          accessibility: { violations: [] },
        },
        evidence: [] as import('./types').AuditEvidence[],
        measurements: [] as import('./types').AuditMeasurement[],
        checks: [] as import('./types').AuditCheck[],
        findings: [] as import('./types').AuditFinding[],
      }
      runAuditRules(context, ['accessibility'])
      expect(context.checks.find(item => item.criterion === 'image-alt')?.status).toBe('pass')
      expect(context.findings.some(item => item.title === 'Images are missing alternative text')).toBe(false)
    }
  })

  it('exempts decorative images and does not accept data-alt as alt text', () => {
    const context = {
      page: {
        ...page,
        html: '<html><head><title>Example</title></head><body><img src="/deco.jpg" role="presentation"><img src="/deco2.jpg" role="none"><img src="/empty.jpg" alt=""><img src="/real.jpg" data-alt="hero"><img src="/ok.jpg" data-alt="hero" alt="A real description"></body></html>',
        accessibility: { violations: [] },
      },
      evidence: [] as import('./types').AuditEvidence[],
      measurements: [] as import('./types').AuditMeasurement[],
      checks: [] as import('./types').AuditCheck[],
      findings: [] as import('./types').AuditFinding[],
    }
    runAuditRules(context, ['accessibility'])
    expect(context.checks.find(item => item.criterion === 'image-alt')?.status).toBe('fail')
    const findings = context.findings.filter(item => item.title === 'Images are missing alternative text')
    expect(findings).toHaveLength(1)
    expect(findings[0].resourceUrl).toBe('https://example.test/real.jpg')
  })

  it('emits one finding per offending image', () => {
    const context = {
      page: {
        ...page,
        html: '<html><head><title>Example</title></head><body><img src="/one.jpg"><img src="/two.jpg"><img src="/ok.jpg" alt="Fine"></body></html>',
        accessibility: { violations: [] },
      },
      evidence: [] as import('./types').AuditEvidence[],
      measurements: [] as import('./types').AuditMeasurement[],
      checks: [] as import('./types').AuditCheck[],
      findings: [] as import('./types').AuditFinding[],
    }
    runAuditRules(context, ['accessibility'])
    expect(context.checks.find(item => item.criterion === 'image-alt')?.status).toBe('fail')
    const findings = context.findings.filter(item => item.title === 'Images are missing alternative text')
    expect(findings).toHaveLength(2)
    expect(findings.map(item => item.resourceUrl).sort()).toEqual(['https://example.test/one.jpg', 'https://example.test/two.jpg'])
    expect(findings.every(item => item.scope === 'resource')).toBe(true)
  })
})

const aiReadyPage: PageSnapshot = {
  ...page,
  html: '<html><head><title>Example</title><script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Example"}</script></head><body></body></html>',
  searchVisibility: { titlePresent: true, metaDescriptionPresent: true, canonicalPresent: false, h1Count: 1, structuredDataCount: 1, openGraphPresent: true, twitterCardPresent: false, sitemapLinked: true },
  aiReadiness: {
    llmsTxt: { status: 200, bytes: 120, headings: 2, links: 3 },
    robots: { status: 200, groups: [{ userAgents: ['*'], disallow: ['/private'], allow: [] }], sitemaps: ['https://example.test/sitemap.xml'] },
  },
}

const aiBarePage: PageSnapshot = {
  ...page,
  searchVisibility: { titlePresent: true, metaDescriptionPresent: true, canonicalPresent: false, h1Count: 1, structuredDataCount: 0, openGraphPresent: false, twitterCardPresent: false, sitemapLinked: false },
  aiReadiness: {
    llmsTxt: { status: 404, bytes: 0, headings: 0, links: 0 },
    robots: { status: 404, groups: [], sitemaps: [] },
  },
}

const runAiRules = (snapshot: PageSnapshot) => {
  const context = { page: snapshot, evidence: [] as import('./types').AuditEvidence[], measurements: [] as import('./types').AuditMeasurement[], checks: [] as import('./types').AuditCheck[], findings: [] as import('./types').AuditFinding[] }
  runAuditRules(context, ['ai'])
  return context
}

const aiCheck = (context: ReturnType<typeof runAiRules>, criterion: string) =>
  context.checks.find(item => item.category === 'ai' && item.criterion === criterion)?.status

describe('audit engine AI readiness rules', () => {
  it('passes every AI readiness check for a site with structured data and llms.txt', () => {
    const context = runAiRules(aiReadyPage)
    expect(context.checks.filter(item => item.category === 'ai')).toHaveLength(6)
    expect(context.checks.filter(item => item.category === 'ai').every(item => item.status === 'pass')).toBe(true)
    expect(context.findings.filter(item => item.category === 'ai')).toHaveLength(0)
  })

  it('fails the missing-signal checks for a site with no structured data or llms.txt', () => {
    const context = runAiRules(aiBarePage)
    expect(aiCheck(context, 'structured-data-present')).toBe('fail')
    expect(aiCheck(context, 'structured-data-valid')).toBe('not_applicable')
    expect(aiCheck(context, 'llms-txt-present')).toBe('fail')
    expect(aiCheck(context, 'llms-txt-content')).toBe('not_applicable')
    expect(aiCheck(context, 'robots-ai-crawlers')).toBe('pass')
    expect(aiCheck(context, 'sitemap-declared')).toBe('fail')
    expect(context.findings.some(item => item.title === 'No structured data for AI systems to read')).toBe(true)
    expect(context.findings.some(item => item.title === 'No llms.txt for AI systems to read')).toBe(true)
    expect(context.findings.some(item => item.title === 'No sitemap declared for crawlers')).toBe(true)
  })

  it('flags structured data that does not parse or carries no type', () => {
    const context = runAiRules({
      ...aiBarePage,
      html: '<html><head><title>Example</title><script type="application/ld+json">{not json</script><script type="application/ld+json">{"name":"No type"}</script></head><body></body></html>',
    })
    expect(aiCheck(context, 'structured-data-present')).toBe('pass')
    expect(aiCheck(context, 'structured-data-valid')).toBe('fail')
    const unusable = context.findings.filter(item => item.title === 'Structured data block is not usable')
    expect(unusable).toHaveLength(1)
    expect(unusable[0].summary).toContain('2 structured data blocks')
  })

  it('flags a robots.txt that fully blocks an AI crawler, but not a partial block', () => {
    const blocked = runAiRules({
      ...aiBarePage,
      aiReadiness: {
        llmsTxt: { status: 404, bytes: 0, headings: 0, links: 0 },
        robots: { status: 200, groups: [{ userAgents: ['GPTBot'], disallow: ['/'], allow: [] }], sitemaps: [] },
      },
    })
    expect(aiCheck(blocked, 'robots-ai-crawlers')).toBe('fail')
    expect(blocked.findings.some(item => item.title === 'robots.txt blocks AI crawlers' && item.summary.includes('GPTBot'))).toBe(true)

    const partial = runAiRules({
      ...aiBarePage,
      aiReadiness: {
        llmsTxt: { status: 404, bytes: 0, headings: 0, links: 0 },
        robots: { status: 200, groups: [{ userAgents: ['GPTBot'], disallow: ['/private'], allow: [] }], sitemaps: [] },
      },
    })
    expect(aiCheck(partial, 'robots-ai-crawlers')).toBe('pass')
  })

  it('treats wildcard and end-anchored rules as blocking the root (RFC 9309)', () => {
    const robotsCheck = (disallow: string[], allow: string[]) =>
      aiCheck(runAiRules({
        ...aiBarePage,
        aiReadiness: {
          llmsTxt: { status: 404, bytes: 0, headings: 0, links: 0 },
          robots: { status: 200, groups: [{ userAgents: ['GPTBot'], disallow, allow }], sitemaps: [] },
        },
      }), 'robots-ai-crawlers')

    // `/*` matches every path, including the root.
    expect(robotsCheck(['/*'], [])).toBe('fail')
    // `/$` matches the root and nothing else.
    expect(robotsCheck(['/$'], [])).toBe('fail')
    // Longest rule wins: `/*` (length 2) beats `Allow: /` (length 1).
    expect(robotsCheck(['/*'], ['/'])).toBe('fail')
    // On a tie an Allow beats a Disallow.
    expect(robotsCheck(['/*'], ['/*'])).toBe('pass')
    expect(robotsCheck(['/'], ['/'])).toBe('pass')
  })

  it('reports the AI file checks as unavailable when the profile was never fetched', () => {
    const context = runAiRules(page)
    expect(aiCheck(context, 'llms-txt-present')).toBe('unavailable')
    expect(aiCheck(context, 'robots-ai-crawlers')).toBe('unavailable')
    expect(aiCheck(context, 'sitemap-declared')).toBe('unavailable')
    // The document itself is still measurable without a profile.
    expect(aiCheck(context, 'structured-data-present')).toBe('fail')
    expect(aiCheck(context, 'structured-data-valid')).toBe('not_applicable')
  })

  it('fails llms.txt content when the file has no headings or links', () => {
    const context = runAiRules({
      ...aiBarePage,
      aiReadiness: {
        llmsTxt: { status: 200, bytes: 40, headings: 0, links: 0 },
        robots: { status: 404, groups: [], sitemaps: [] },
      },
    })
    expect(aiCheck(context, 'llms-txt-present')).toBe('pass')
    expect(aiCheck(context, 'llms-txt-content')).toBe('fail')
    expect(context.findings.some(item => item.title === 'llms.txt has no usable structure')).toBe(true)
  })
})
