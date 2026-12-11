import { describe, expect, it, vi } from 'vitest'
import { buildAuditReportHtml, downloadAuditReport } from './audit-report'
import { buildOptimizationActions } from '../audit-engine/actions'
import type { Audit, AuditIssue, OptimizationAction } from '../types/domain'

const baseAction: OptimizationAction = {
  id:'action-1', issueId:'issue-1', fingerprint:'performance|slow-page', title:'Improve page performance',
  category:'performance', severity:'high', impact:'high', confidence:'high', effort:'low', priorityScore:90,
  status:'open', lifecycleStatus:'planned', affectedPages:['https://example.com'], affectedResources:[],
  evidenceCount:1, dependencies:[], implementationSteps:['Reduce blocking work'],
  verification:[{description:'Finding no longer reported',affectedPages:['https://example.com']}],
  expectedOutcome:'Faster page', priority:{impact:80,severity:80,confidence:1,effort:1,evidence:2,score:90}
}

const audit: Audit = {
  id: 'audit-1', websiteId: 'site-1', url: 'https://example.com', createdAt: '2026-09-20T07:00:00Z',
  durationMs: 1200, scores: [
    { category: 'performance', score: 72, measurement: 'measured' },
    { category: 'accessibility', score: 95, measurement: 'measured' },
    { category: 'seo', score: 88, measurement: 'measured' },
    { category: 'technical', score: 90, measurement: 'measured' },
    { category: 'ai', score: 80, measurement: 'measured' },
  ], issues: [{
    id:'issue-1', category:'performance', severity:'high', title:'Slow page', summary:'The page is slow.',
    impact:'Visitors wait longer.', solution:'Reduce blocking work.', effort:'low', priority:90, status:'open',
    evidence:{status:'measured',value:3200,unit:'ms',details:'LCP observed at 3200ms'}
  }],
  actions:[baseAction],
  health:{score:72,status:'needs-improvement',measuredCategories:['performance','accessibility','seo','technical','ai'],excludedCategories:[],checks:1,passed:0,failed:1,unavailable:0,methodology:'Evidence-backed score'},
  comparison:{previousAuditId:'audit-0',previousCreatedAt:'2026-09-19T07:00:00Z',comparedAt:'2026-09-20T07:00:00Z',changes:[{type:'new',fingerprint:'performance|slow-page',title:'Slow page',category:'performance',currentSeverity:'high',affectedPages:['https://example.com']}],resolved:0,newFindings:1,improved:0,regressed:0,unchanged:0},
  standards:['Core Web Vitals']
}

describe('audit report export',()=>{
  const measuredPages = (count: number) => Array.from({ length: count }, (_, i) => ({
    url: `https://example.com/page-${i + 1}`, archetype: 'page', observations: [], issueIds: [], actionIds: [],
  }))
  const healthModelFor = (count: number) => ({
    pages: measuredPages(count),
  }) as unknown as Audit['healthModel']
  const discoveryFor = (discoveredPageCount: number) => ({
    source: 'live' as const,
    discovery: {
      finalUrl: 'https://example.com', https: true, robotsFound: false, sitemapFound: false,
      discoveredPageCount, technologies: [],
    },
  })
  const technologySignals = [
    { name: 'Next.js', category: 'framework' as const, confidence: 'high' as const, evidence: '_next/static chunk observed' },
    { name: 'React', category: 'library' as const, confidence: 'high' as const, evidence: 'React root marker observed' },
  ]
  const statsWithTechnology = (signals: typeof technologySignals) => {
    const stats = discoveryFor(10)
    return {
      ...stats,
      discovery: {
        ...stats.discovery,
        technologySignals: signals,
        technologySummary: { signals, categories: [...new Set(signals.map(signal => signal.category))] },
      },
    }
  }
  it('states coverage for a truncated run',()=>{
    const html = buildAuditReportHtml({ ...audit, healthModel: healthModelFor(10), stats: discoveryFor(15), truncated: true }, 'Example')
    expect(html).toContain('Based on 10 of 15 pages')
    expect(html).toContain('the crawl stopped at the page limit, so 5 pages weren’t measured')
  })
  it('states coverage for a complete run',()=>{
    const html = buildAuditReportHtml({ ...audit, healthModel: healthModelFor(10), stats: discoveryFor(10) }, 'Example')
    expect(html).toContain('Based on 10 of 10 pages')
  })
  it('states coverage for a partial run with failed pages',()=>{
    const html = buildAuditReportHtml({
      ...audit, healthModel: healthModelFor(10), stats: discoveryFor(12), partial: true,
      failedPages: [
        { url: 'https://example.com/page-11', code: 'load_failed', message: 'Page could not be loaded.' },
        { url: 'https://example.com/page-12', code: 'load_failed', message: 'Page could not be loaded.' },
      ],
    }, 'Example')
    expect(html).toContain('Based on 10 of 12 pages')
    expect(html).toContain('2 pages couldn’t be measured')
  })
  it('states the measured count when no discovery total was recorded',()=>{
    const html = buildAuditReportHtml({ ...audit, healthModel: healthModelFor(10) }, 'Example')
    expect(html).toContain('10 pages measured')
    expect(html).not.toContain('Based on 10 of')
  })
  it('falls back safely for an old audit with no health model or stats',()=>{
    expect(() => buildAuditReportHtml(audit, 'Example')).not.toThrow()
    expect(buildAuditReportHtml(audit, 'Example')).toContain('No pages were measured.')
    expect(buildAuditReportHtml(audit, 'Example')).toContain('No technology could be identified confidently from the rendered pages.')
  })
  it('shows the detected technology stack from the same source as the app card',()=>{
    const html = buildAuditReportHtml({ ...audit, healthModel: healthModelFor(10), stats: statsWithTechnology(technologySignals) }, 'Example')
    expect(html).toContain('Technology fingerprint')
    expect(html).toContain('Next.js')
    expect(html).toContain('React')
    expect(html).toContain('framework · high confidence · _next/static chunk observed')
    expect(html).toContain('library · high confidence · React root marker observed')
    expect(html).toContain('2 unique signals across the audited pages.')
  })
  it('shows the empty state when no technology signals were identified',()=>{
    const html = buildAuditReportHtml({ ...audit, healthModel: healthModelFor(10), stats: statsWithTechnology([]) }, 'Example')
    expect(html).toContain('Technology fingerprint')
    expect(html).toContain('No technology could be identified confidently from the rendered pages.')
    expect(html).not.toContain('unique signals across the audited pages.')
  })
  it('shows the empty state, without throwing, for an old audit with no stats at all',()=>{
    expect(() => buildAuditReportHtml(audit, 'Example')).not.toThrow()
    expect(buildAuditReportHtml(audit, 'Example')).toContain('No technology could be identified confidently from the rendered pages.')
  })
  it('builds a deterministic evidence-backed HTML report',()=>{
    const html=buildAuditReportHtml(audit,'Example')
    expect(html).toContain('Example')
    expect(html).toContain('72/100')
    expect(html).toContain('Slow page')
    expect(html).toContain('LCP observed at 3200ms')
    expect(html).toContain('Improve page performance')
    expect(html).toContain('new')
    expect(html).not.toContain('conversion rate')
  })
  const executiveSummarySection = (html: string) => {
    const start = html.indexOf('<h2>Executive summary</h2>')
    const end = html.indexOf('<div class="note">', start)
    return html.slice(start, end)
  }
  it('summarises the score, top issue and fine lenses from the audit itself',()=>{
    const summary = executiveSummarySection(buildAuditReportHtml(audit,'Example'))
    // The export carries the audit page's longer summary, word for word
    // (shared builder in audit-display.ts); only the lens label differs.
    expect(summary).toContain('Example scored 72 out of 100. No pages were measured.')
    expect(summary).toContain('Fix first')
    expect(summary).toContain('Slow page — high severity.')
    expect(summary).toContain('The page is slow.')
    expect(summary).toContain('What is fine:')
    expect(summary).toContain('0 checks passed out of 1 measured.')
    // Performance has the one issue; the other four measured lenses are fine.
    expect(summary).toContain('Accessibility, SEO, Technical, and AI readiness had no open findings.')
    expect(summary).toContain('What was not measured:')
    expect(summary).toContain('Usability is not measured by the engine yet.')
    // The old boilerplate says nothing about the audit and must be gone.
    expect(summary).not.toContain('Ottimo interprets the evidence collected during this audit')
    expect(summary).not.toContain('This report reflects the saved audit state at the time it was generated.')
  })
  it('labels the priority table column Overall severity and defines it in place',()=>{
    const html = buildAuditReportHtml(audit, 'Example')
    expect(html).toContain('<th>Overall severity</th>')
    expect(html).not.toContain('<th>Impact</th>')
    expect(html).toContain('Overall severity combines how serious an issue is with how widely it occurs. A high-severity issue found on two or more pages counts as critical overall, and a medium-severity issue on five or more pages counts as high. Severity in the findings below describes a single occurrence; overall severity describes the site as a whole.')
  })
  it('says no findings were recorded, without throwing, for an audit with no issues',()=>{
    const html = buildAuditReportHtml({ ...audit, issues: [], actions: [] }, 'Example')
    expect(() => buildAuditReportHtml({ ...audit, issues: [], actions: [] }, 'Example')).not.toThrow()
    expect(executiveSummarySection(html)).toContain('No open findings were recorded.')
    expect(executiveSummarySection(html)).not.toContain('<li>')
  })
  it('says Not measured, without throwing, when the health score is undefined',()=>{
    const noScore: Audit = {
      ...audit,
      health: {
        status: 'not-measured', measuredCategories: [], excludedCategories: ['performance', 'accessibility', 'seo', 'technical', 'ai'],
        checks: 1, passed: 0, failed: 1, unavailable: 0, methodology: 'Evidence-backed score',
      },
    }
    expect(() => buildAuditReportHtml(noScore, 'Example')).not.toThrow()
    const summary = executiveSummarySection(buildAuditReportHtml(noScore, 'Example'))
    expect(summary).toContain('Not measured')
    expect(summary).toContain('Slow page')
  })
  it('lists at most the top 3 issues in the summary',()=>{
    const extraIssues: AuditIssue[] = [2, 3, 4].map(n => ({
      id: `issue-${n}`, category: 'accessibility', severity: 'medium', title: `Extra issue ${n}`,
      summary: 'Another finding.', impact: 'It matters.', solution: 'Fix it.', effort: 'low',
      priority: 90 - n, status: 'open',
    }))
    const html = buildAuditReportHtml({ ...audit, issues: [...audit.issues, ...extraIssues] }, 'Example')
    const summary = executiveSummarySection(html)
    expect(summary).toContain('Slow page')
    expect(summary).toContain('Extra issue 2')
    expect(summary).toContain('Extra issue 3')
    expect(summary).not.toContain('Extra issue 4')
    // The fourth issue still appears in the findings section below.
    expect(html).toContain('Extra issue 4')
  })
  it('omits the fine-lenses sentence when no lens was measured without issues',()=>{
    const html = buildAuditReportHtml({ ...audit, scores: [] }, 'Example')
    expect(executiveSummarySection(html)).not.toContain('had no open findings')
    expect(executiveSummarySection(html)).toContain('Slow page')
  })
  it('formats the Analysis metric as a human duration, not raw milliseconds',()=>{
    const html=buildAuditReportHtml(audit,'Example')
    expect(html).toContain('1.2 s')
    expect(html).not.toContain('1200 ms')
  })
  it('distinguishes identical action titles with their affected resource URL',()=>{
    const imageAltAction = (id: string, resource: string): OptimizationAction => ({
      ...baseAction,
      id, issueId: id, fingerprint: `accessibility|images-are-missing-alternative-text|${resource}`,
      title: 'Images are missing alternative text', category: 'accessibility', severity: 'high',
      affectedResources: [resource], priorityScore: 80,
    })
    const html = buildAuditReportHtml({ ...audit, actions: [
      imageAltAction('action-alt-1', 'https://example.com/images/hero.jpg'),
      imageAltAction('action-alt-2', 'https://example.com/images/product.jpg'),
    ] }, 'Example')
    expect(html).toContain('https://example.com/images/hero.jpg')
    expect(html).toContain('https://example.com/images/product.jpg')
    // Each URL appears exactly once, in its own row — the rows are no longer identical.
    expect(html.split('https://example.com/images/hero.jpg').length - 1).toBe(1)
    expect(html.split('https://example.com/images/product.jpg').length - 1).toBe(1)
  })
  it('shows the first affected resource plus a count when an action has several',()=>{
    const html = buildAuditReportHtml({ ...audit, actions: [{
      ...baseAction,
      title: 'Resource may be adding avoidable page weight', category: 'performance',
      affectedResources: ['https://example.com/assets/app.js', 'https://example.com/assets/vendor.js'],
    }] }, 'Example')
    expect(html).toContain('https://example.com/assets/app.js +1 more')
    expect(html).not.toContain('https://example.com/assets/vendor.js')
  })
  it('renders an action with no affected resources exactly as before',()=>{
    const html = buildAuditReportHtml(audit, 'Example')
    expect(html).toContain('<strong>Improve page performance</strong><br><span class="muted">Performance</span>')
  })
  it('truncates a very long affected resource URL with an ellipsis',()=>{
    const longUrl = `https://example.com/images/${'a'.repeat(100)}.jpg`
    expect(longUrl.length).toBeGreaterThan(80)
    const html = buildAuditReportHtml({ ...audit, actions: [{
      ...baseAction,
      title: 'Images are missing alternative text', category: 'accessibility',
      affectedResources: [longUrl],
    }] }, 'Example')
    expect(html).toContain('…')
    expect(html).not.toContain(longUrl)
    expect(html).toContain(longUrl.slice(0, 79))
  })
  const evidenceLine = (html: string) => {
    const match = html.match(/<p class="evidence">.*?<\/p>/)
    expect(match).not.toBeNull()
    return match![0]
  }
  it('caps a pre-existing long evidence details string with an ellipsis',()=>{
    // An old stored audit can still carry a full selector dump in details;
    // the export must not print the wall, even though toResult now truncates.
    const selectors = Array.from({ length: 30 }, (_, i) => `div.product-card:nth-child(${i + 1}) > a.title`).join(', ')
    const longDetails = `Text has low contrast. Affected pages: 10 Affected element: ${selectors}`
    expect(longDetails.length).toBeGreaterThan(600)
    const html = buildAuditReportHtml({ ...audit, issues: [{
      ...audit.issues[0],
      evidence: { status: 'measured', details: longDetails },
    }] }, 'Example')
    const line = evidenceLine(html)
    expect(line).toContain('Affected element: div.product-card:nth-child(1)')
    expect(line).toContain('…')
    expect(line).not.toContain(longDetails)
    expect(line).not.toContain('nth-child(30)')
  })
  it('renders short evidence details byte-identical',()=>{
    const html = buildAuditReportHtml(audit, 'Example')
    expect(evidenceLine(html)).toBe('<p class="evidence"><strong>Evidence:</strong> measured · LCP observed at 3200ms</p>')
  })
  it('carries issue.affectedResources onto the action the way the stored audit does',()=>{
    // Same wiring as server-audit's toResult: the issue's affectedResources
    // (populated from the finding's resourceUrl by aggregation) become the
    // action's affectedResources, which the report then renders.
    const issue: AuditIssue = {
      id: 'issue-alt', category: 'accessibility', severity: 'high',
      title: 'Images are missing alternative text', summary: 'The image does not expose an alt attribute.',
      impact: 'Screen-reader users may miss meaningful image content.',
      solution: 'Add concise alt text to informative images.', effort: 'low', priority: 80, status: 'open',
      affectedPages: ['https://example.com'], affectedResources: ['https://example.com/images/hero.jpg'],
    }
    const actions = buildOptimizationActions([issue])
    expect(actions[0].affectedResources).toEqual(['https://example.com/images/hero.jpg'])
    const html = buildAuditReportHtml({ ...audit, actions }, 'Example')
    expect(html).toContain('Images are missing alternative text')
    expect(html).toContain('https://example.com/images/hero.jpg')
  })
  const vitalsHealthModel = (performance: Record<string, { median: number; worst: number; worstPage?: string }>, pages?: ReturnType<typeof measuredPages>) => ({
    pages: pages ?? measuredPages(2),
    siteIntelligence: { performance },
  }) as unknown as Audit['healthModel']
  const fullPerformance = {
    lcpMs: { median: 2400, worst: 5200, worstPage: `https://example.com/${'a'.repeat(100)}` },
    fcpMs: { median: 900, worst: 1800, worstPage: 'https://example.com/page-2' },
    ttfbMs: { median: 320, worst: 900, worstPage: 'https://example.com/page-2' },
    cls: { median: 0.1, worst: 0.25, worstPage: 'https://example.com/page-1' },
    inpMs: { median: 120, worst: 480, worstPage: 'https://example.com/page-2' },
  }
  const vitalsObservation = (kind: string, value: number, url: string) => ({
    id: `obs-${kind}`, kind, value, unit: 'ms', status: 'measured' as const,
    pageUrl: url, provenance: { source: 'browser', observedAt: '2026-09-20T07:00:00Z' },
  })
  const vitalsPages = () => ([
    {
      url: 'https://example.com/page-1', archetype: 'page',
      observations: [
        vitalsObservation('performance.lcp', 2100, 'https://example.com/page-1'),
        vitalsObservation('performance.fcp', 800, 'https://example.com/page-1'),
        vitalsObservation('performance.cls', 0.04, 'https://example.com/page-1'),
        vitalsObservation('performance.inp', 110, 'https://example.com/page-1'),
        vitalsObservation('performance.ttfb', 300, 'https://example.com/page-1'),
      ],
      issueIds: [], actionIds: [],
    },
    {
      url: 'https://example.com/page-2', archetype: 'page',
      observations: [vitalsObservation('performance.lcp', 5200, 'https://example.com/page-2')],
      issueIds: [], actionIds: [],
    },
  ]) as unknown as ReturnType<typeof measuredPages>
  it('shows the measured web vitals with median, worst value and worst page',()=>{
    const html = buildAuditReportHtml({ ...audit, healthModel: vitalsHealthModel(fullPerformance, vitalsPages()) }, 'Example')
    expect(html).toContain('Web vitals')
    expect(html).toContain('Lab measurements')
    expect(html).toContain('2400 ms')
    expect(html).toContain('5200 ms')
    expect(html).toContain('https://example.com/page-2')
    expect(html).toContain('0.1')
    expect(html).toContain('0.25')
    expect(html).toContain('120 ms')
    expect(html).toContain('320 ms')
    expect(html).toContain('900 ms')
    // The very long LCP worst-page URL is truncated, not printed in full.
    expect(html).toContain('…')
    expect(html).not.toContain(`https://example.com/${'a'.repeat(100)}`)
  })
  it('shows per-page vitals from the page observations, with Not measured where a page has none',()=>{
    const html = buildAuditReportHtml({ ...audit, healthModel: vitalsHealthModel(fullPerformance, vitalsPages()) }, 'Example')
    expect(html).toContain('2100 ms')
    expect(html).toContain('0.04')
    expect(html).toContain('110 ms')
    // Page 2 was measured for LCP only, so its other per-page cells say so.
    expect(html).toContain('Not measured')
  })
  it('includes every measured page in the per-page vitals table, even with no observations',()=>{
    const pages=[...vitalsPages(),{url:'https://example.com/page-3',archetype:'page',observations:[],issueIds:[],actionIds:[]}] as unknown as ReturnType<typeof measuredPages>
    const html = buildAuditReportHtml({ ...audit, healthModel: vitalsHealthModel(fullPerformance, pages) }, 'Example')
    expect(html).toContain('https://example.com/page-3')
  })
  it('shows CLS to three decimals, matching the audit page',()=>{
    const pages=[{url:'https://example.com/page-1',archetype:'page',observations:[vitalsObservation('performance.cls',0.004,'https://example.com/page-1')],issueIds:[],actionIds:[]}] as unknown as ReturnType<typeof measuredPages>
    const html = buildAuditReportHtml({ ...audit, healthModel: vitalsHealthModel(fullPerformance, pages) }, 'Example')
    expect(html).toContain('<td>0.004</td>')
  })
  it('renders Not measured for INP when it was not measured',()=>{
    const { inpMs: _inp, ...withoutInp } = fullPerformance
    const html = buildAuditReportHtml({ ...audit, healthModel: vitalsHealthModel(withoutInp) }, 'Example')
    expect(html).toContain('Web vitals')
    expect(html).toContain('<strong>INP</strong></td><td>Not measured</td><td>Not measured</td>')
    expect(html).toContain('2400 ms')
  })
  it('renders Not measured vitals, without throwing, for an old audit with no health model',()=>{
    expect(() => buildAuditReportHtml(audit, 'Example')).not.toThrow()
    const html = buildAuditReportHtml(audit, 'Example')
    expect(html).toContain('Web vitals')
    for (const label of ['LCP', 'CLS', 'INP', 'TTFB', 'FCP']) expect(html).toContain(`<strong>${label}</strong>`)
    expect(html).toContain('Not measured')
  })
  it('downloads the generated report',()=>{
    const click=vi.fn()
    const anchor={click,href:'',download:'',remove:vi.fn()} as unknown as HTMLAnchorElement
    vi.spyOn(document,'createElement').mockReturnValue(anchor)
    vi.spyOn(document.body,'appendChild').mockImplementation(() => anchor)
    Object.defineProperty(URL, 'createObjectURL', { configurable:true, value:vi.fn(() => 'blob:test') })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable:true, value:vi.fn() })
    downloadAuditReport(audit,'Example')
    expect(click).toHaveBeenCalledOnce()
    expect(anchor.download).toBe('example-ottimo-audit.html')
  })
  it('renders a category-score comparison change with its score delta, never empty severities',()=>{
    const html = buildAuditReportHtml({ ...audit, comparison:{previousAuditId:'audit-0',previousCreatedAt:'2026-09-19T07:00:00Z',comparedAt:'2026-09-20T07:00:00Z',changes:[{type:'improved',fingerprint:'accessibility|health-score',title:'accessibility health score',category:'accessibility',previousScore:80,currentScore:86,affectedPages:[]}],resolved:0,newFindings:0,improved:1,regressed:0,unchanged:0} }, 'Example')
    expect(html).toContain('Score 80 → 86')
    expect(html).not.toContain('— → —')
    expect(html).toContain('<td>Accessibility</td>')
  })
  it('labels the ai category in findings and actions, never the raw enum',()=>{
    const html = buildAuditReportHtml({ ...audit,
      issues:[{...audit.issues[0],category:'ai'}],
      actions:[{...baseAction,category:'ai'}],
    }, 'Example')
    expect(html).toContain('<span class="muted">AI readiness</span>')
    expect(html).not.toContain('<span class="muted">ai</span>')
  })
  const checkSummarySection = (html: string) => {
    const start = html.indexOf('<h2>Checks passed</h2>')
    const end = html.indexOf('<h2>Priority actions</h2>', start)
    return html.slice(start, end)
  }
  it('lists the passed checks grouped by lens, with per-page counts',()=>{
    const html = buildAuditReportHtml({ ...audit, checkSummary: [
      { criterion: 'canonical-url', category: 'seo', pagesPassed: 10, pagesFailed: 0, pagesUnavailable: 0, status: 'passed' },
      { criterion: 'lcp', category: 'performance', pagesPassed: 9, pagesFailed: 1, pagesUnavailable: 0, status: 'failed' },
      { criterion: 'llms-txt-present', category: 'ai', pagesPassed: 1, pagesFailed: 0, pagesUnavailable: 0, status: 'passed' },
    ] }, 'Example')
    const section = checkSummarySection(html)
    expect(section).toContain('Checks passed')
    expect(section).toContain('Every check the audit ran')
    // Lenses in the app's order: Performance before SEO before AI readiness.
    expect(section.indexOf('Performance')).toBeLessThan(section.indexOf('SEO'))
    expect(section.indexOf('SEO')).toBeLessThan(section.indexOf('AI readiness'))
    expect(section).toContain('Canonical URL')
    expect(section).toContain('passed on 10 of 10 pages')
    expect(section).toContain('Largest contentful paint (LCP)')
    expect(section).toContain('passed on 9 of 10 pages, 1 failed')
    // A site-level check measured once reads out of 1, not out of 10.
    expect(section).toContain('llms.txt present')
    expect(section).toContain('passed on 1 of 1 page')
    // The section sits after Web vitals and before Priority actions.
    expect(html.indexOf('<h2>Checks passed</h2>')).toBeGreaterThan(html.indexOf('<h2>Web vitals</h2>'))
    expect(html.indexOf('<h2>Checks passed</h2>')).toBeLessThan(html.indexOf('<h2>Priority actions</h2>'))
  })
  it('shows mixed and failed checks honestly, never as passed',()=>{
    const html = buildAuditReportHtml({ ...audit, checkSummary: [
      { criterion: 'title', category: 'seo', pagesPassed: 0, pagesFailed: 2, pagesUnavailable: 0, status: 'failed' },
      { criterion: 'viewport', category: 'seo', pagesPassed: 1, pagesFailed: 0, pagesUnavailable: 1, status: 'mixed' },
      { criterion: 'image-alt', category: 'accessibility', pagesPassed: 0, pagesFailed: 0, pagesUnavailable: 2, status: 'unavailable' },
    ] }, 'Example')
    const section = checkSummarySection(html)
    expect(section).toContain('Page title')
    expect(section).toContain('failed on 2 of 2 pages')
    expect(section).toContain('Viewport meta tag')
    expect(section).toContain('passed on 1 of 2 pages, 1 not measured')
    expect(section).toContain('Image alternative text')
    expect(section).toContain('not measured on 2 of 2 pages')
    expect(section).not.toContain('passed on 2 of 2 pages')
  })
  it('says check results were not recorded, without throwing, for an old audit with no check summary',()=>{
    expect(() => buildAuditReportHtml(audit, 'Example')).not.toThrow()
    const html = buildAuditReportHtml(audit, 'Example')
    expect(checkSummarySection(html)).toContain('Check results were not recorded for this audit.')
    // No invented list: the section carries no check rows at all.
    expect(checkSummarySection(html)).not.toContain('<li>')
  })
})