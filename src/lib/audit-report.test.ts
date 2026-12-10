import { describe, expect, it, vi } from 'vitest'
import { buildAuditReportHtml, downloadAuditReport } from './audit-report'
import type { Audit } from '../types/domain'

const audit: Audit = {
  id: 'audit-1', websiteId: 'site-1', url: 'https://example.com', createdAt: '2026-09-20T07:00:00Z',
  durationMs: 1200, scores: [], issues: [{
    id:'issue-1', category:'performance', severity:'high', title:'Slow page', summary:'The page is slow.',
    impact:'Visitors wait longer.', solution:'Reduce blocking work.', effort:'low', priority:90, status:'open',
    evidence:{status:'measured',value:3200,unit:'ms',details:'LCP observed at 3200ms'}
  }],
  actions:[{
    id:'action-1', issueId:'issue-1', fingerprint:'performance|slow-page', title:'Improve page performance',
    category:'performance', severity:'high', impact:'high', confidence:'high', effort:'low', priorityScore:90,
    status:'open', lifecycleStatus:'planned', affectedPages:['https://example.com'], affectedResources:[],
    evidenceCount:1, dependencies:[], implementationSteps:['Reduce blocking work'],
    verification:[{description:'Finding no longer reported',affectedPages:['https://example.com']}],
    expectedOutcome:'Faster page', priority:{impact:80,severity:80,confidence:1,effort:1,evidence:2,score:90}
  }],
  health:{score:72,status:'needs-improvement',measuredCategories:['performance'],excludedCategories:[],checks:1,passed:0,failed:1,unavailable:0,methodology:'Evidence-backed score'},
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
  it('formats the Analysis metric as a human duration, not raw milliseconds',()=>{
    const html=buildAuditReportHtml(audit,'Example')
    expect(html).toContain('1.2 s')
    expect(html).not.toContain('1200 ms')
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
})