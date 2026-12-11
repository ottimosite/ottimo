import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuditOverview } from './AuditOverview'

const website = { id: 'site-1', name: 'Example site', url: 'https://example.com', createdAt: '2026-12-07T00:00:00.000Z' }

const failedPages = [
  'https://example.com/work',
  'https://example.com/work/local-ai-environment/',
  'https://example.com/work/ottimo/',
  'https://example.com/work/personal-dashboard/',
  'https://example.com/work/warpdrive/',
].map(url => ({
  url,
  code: 'browser_error',
  message: 'page.content: Target page, context or browser has been closed',
}))

const partialAudit = {
  id: 'audit-partial',
  websiteId: 'site-1',
  url: 'https://example.com',
  createdAt: '2026-12-07T22:56:00.000Z',
  durationMs: 26282,
  score: 95,
  health: {
    score: 95,
    status: 'good',
    measuredCategories: ['performance', 'accessibility', 'seo', 'technical'],
    excludedCategories: [],
    checks: 60,
    passed: 55,
    failed: 5,
    unavailable: 0,
    methodology: 'Health is shown only when the audit has enough measured evidence.',
  },
  scores: [
    { category: 'performance', score: 74, measurement: 'measured' },
    { category: 'accessibility', score: 63, measurement: 'measured' },
    { category: 'seo', score: 100, measurement: 'measured' },
    { category: 'technical', score: 100, measurement: 'measured' },
  ],
  issues: [],
  actions: [],
  standards: ['WCAG 2.2 AA', 'Core Web Vitals', 'Technical SEO'],
  partial: true,
  failedPages,
  healthModel: {
    version: '1',
    generatedAt: '2026-12-07T22:56:00.000Z',
    websiteUrl: 'https://example.com',
    pages: [
      'https://example.com/',
      'https://example.com/about/',
      'https://example.com/contact/',
      'https://example.com/work/aat-l3-study-app/',
      'https://example.com/about',
    ].map(url => ({ url, archetype: 'page', observations: [], issueIds: [], actionIds: [] })),
    journeys: [],
    categoryCoverage: {
      performance: 'measured',
      accessibility: 'partial',
      seo: 'measured',
      technical: 'measured',
    },
  },
  stats: { source: 'live' },
}

const { repository } = vi.hoisted(() => ({
  repository: {
    audits: () => [] as unknown[],
    websites: () => [] as unknown[],
    findAudit: (_id: string) => undefined as unknown,
    findWebsite: (_id: string) => undefined as unknown,
  },
}))

vi.mock('../../services/local-repository', () => ({ localRepository: repository }))
vi.mock('./AuditCommandCentre2', () => ({ AuditCommandCentre2: () => null }))
vi.mock('./AIDecisionPanel', () => ({ AIDecisionPanel: () => null }))
vi.mock('./EvidenceExplorer', () => ({ EvidenceExplorer: ({ audit }: { audit: { issues: unknown[] } }) => <div>Evidence explorer for {audit.issues.length} findings</div> }))
vi.mock('./ResourcePerformancePanel', () => ({ ResourcePerformancePanel: () => null }))

function renderOverview(id = 'audit-partial') {
  return render(
    <MemoryRouter initialEntries={[`/app/audits/${id}`]}>
      <Routes>
        <Route path="/app/audits/:id" element={<AuditOverview />} />
        <Route path="/app/audits/new/run" element={<div>run page</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

const truncatedAudit = {
  ...partialAudit,
  id: 'audit-truncated',
  partial: false,
  failedPages: [],
  truncated: true,
  healthModel: {
    ...partialAudit.healthModel,
    pages: Array.from({ length: 10 }, (_, index) => ({
      url: index === 0 ? 'https://example.com/' : `https://example.com/page-${index}/`,
      archetype: 'page',
      observations: [],
      issueIds: [],
      actionIds: [],
    })),
  },
  stats: { source: 'live', discovery: { discoveredPageCount: 250, measuredPageCount: 10 } },
}

const partialTruncatedAudit = {
  ...partialAudit,
  id: 'audit-partial-truncated',
  truncated: true,
  stats: { source: 'live', discovery: { discoveredPageCount: 250, measuredPageCount: 5 } },
}

const siteStructureAudit = {
  ...partialAudit,
  id: 'audit-site-structure',
  healthModel: {
    ...partialAudit.healthModel,
    journeys: [
      { id: 'discovery-to-contact', name: 'Discovery → enquiry', pageUrls: ['https://example.com/', 'https://example.com/contact/'], issueIds: [], actionIds: [], confidence: 'medium', rationale: 'Inferred from observed URL structure and page archetypes; no conversion analytics are assumed.' },
    ],
  },
}

const priorityAudit = {
  ...partialAudit,
  id: 'audit-priority',
  actions: [
    {
      id: 'action-1', issueId: 'issue-1', title: 'Fix the missing titles', category: 'seo', severity: 'high',
      impact: 'high', confidence: 'high', effort: 'low', priorityScore: 85, status: 'open',
      lifecycleStatus: 'planned', fingerprint: 'x', affectedPages: ['https://example.com/'],
      affectedResources: [], evidenceCount: 1,
      priority: { impact: 0, confidence: 0, effort: 0, severity: 0, scope: 0, evidence: 0, dependency: 0, verification: 0, regressionRisk: 0, score: 85 },
      dependencies: [], implementationSteps: [], verification: [], expectedOutcome: 'Titles present.',
    },
  ],
}

const summaryAudit = {
  ...partialAudit,
  id: 'audit-summary',
  score: 96,
  health: {
    ...partialAudit.health,
    score: 96,
    measuredCategories: ['performance', 'accessibility', 'seo', 'technical', 'ai'],
    checks: 173,
    passed: 159,
    failed: 14,
  },
  scores: [
    { category: 'performance', score: 98, measurement: 'measured' },
    { category: 'accessibility', score: 88, measurement: 'measured' },
    { category: 'seo', score: 100, measurement: 'measured' },
    { category: 'technical', score: 100, measurement: 'measured' },
    { category: 'ai', score: 92, measurement: 'measured' },
  ],
  issues: [
    {
      id: 'issue-contrast', category: 'accessibility', severity: 'high',
      title: 'Elements must meet minimum colour contrast',
      summary: 'Some text does not stand out enough from its background for everyone to read.',
      impact: 'Low-contrast text is hard to read.', solution: 'Increase the contrast.',
      effort: 'medium', priority: 90, status: 'open', confidence: 'high',
      affectedPages: Array.from({ length: 5 }, (_, index) => `https://example.com/page-${index}/`),
      affectedResources: [], evidenceCount: 5,
      evidence: { status: 'measured', source: 'axe-core', details: 'Contrast failures were measured.' },
    },
    {
      id: 'issue-llms', category: 'ai', severity: 'low',
      title: 'No llms.txt for AI systems to read',
      summary: 'There is no file at the site root telling AI systems what they may read.',
      impact: 'AI systems have less guidance.', solution: 'Add an llms.txt file.',
      effort: 'low', priority: 20, status: 'open', confidence: 'high',
      affectedPages: Array.from({ length: 9 }, (_, index) => `https://example.com/page-${index}/`),
      affectedResources: [], evidenceCount: 1,
      evidence: { status: 'measured', source: 'browser', details: 'No llms.txt was found.' },
    },
  ],
  actions: Array.from({ length: 6 }, (_, index) => ({
    ...priorityAudit.actions[0],
    id: `action-${index + 1}`,
    issueId: `issue-${index + 1}`,
    title: `Action ${index + 1}`,
    priorityScore: 90 - index,
    affectedPages: ['https://example.com/', 'https://example.com/about/'],
    affectedResources: [
      `https://example.com/images/action-${index + 1}-a-very-long-resource-name-that-keeps-going.png`,
      'https://example.com/images/other.png',
    ],
  })),
  failedPages: Array.from({ length: 8 }, (_, index) => ({
    url: `https://example.com/failed-${index}/`,
    code: 'browser_error',
    message: 'page.content: Target page, context or browser has been closed',
  })),
  healthModel: {
    ...partialAudit.healthModel,
    pages: Array.from({ length: 9 }, (_, index) => ({
      url: index === 0 ? 'https://example.com/' : `https://example.com/page-${index}/`,
      archetype: 'page', observations: [], issueIds: [], actionIds: [],
    })),
  },
  checkSummary: [
    { criterion: 'lcp', category: 'performance', pagesPassed: 8, pagesFailed: 1, pagesUnavailable: 0, status: 'failed' },
    { criterion: 'axe-color-contrast', category: 'accessibility', pagesPassed: 4, pagesFailed: 5, pagesUnavailable: 0, status: 'failed' },
    { criterion: 'title', category: 'seo', pagesPassed: 9, pagesFailed: 0, pagesUnavailable: 0, status: 'passed' },
    { criterion: 'llms-txt-present', category: 'ai', pagesPassed: 0, pagesFailed: 9, pagesUnavailable: 0, status: 'failed' },
  ],
}

describe('AuditOverview partial audit', () => {
  it('shows plain language for failed pages, never raw engine jargon', async () => {
    repository.audits = () => [partialAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => partialAudit as never
    repository.findWebsite = () => website as never
    renderOverview()

    expect(await screen.findByRole('heading', { name: /5 pages couldn’t be loaded/i })).toBeInTheDocument()
    expect(screen.getAllByText('The browser closed while loading this page.')).toHaveLength(5)
    expect(screen.getByText(/This report covers 5 of 10 pages\. The 5 pages that couldn’t be loaded were skipped and not scored\./)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/page\.content/i)
    expect(document.body.textContent).not.toMatch(/target page, context or browser/i)
  })

  it('carries the partial caveat on the headline score', async () => {
    repository.audits = () => [partialAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => partialAudit as never
    repository.findWebsite = () => website as never
    renderOverview()

    await screen.findByRole('heading', { name: /5 pages couldn’t be loaded/i })
    expect(screen.getByText(/Based on 5 of 10 pages — 5 pages couldn’t be measured\./)).toBeInTheDocument()
  })

  it('offers a retry that re-runs the audit', async () => {
    repository.audits = () => [partialAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => partialAudit as never
    repository.findWebsite = () => website as never
    renderOverview()

    const retry = await screen.findByRole('button', { name: /retry the audit/i })
    fireEvent.click(retry)
    expect(await screen.findByText('run page')).toBeInTheDocument()
  })

  it('hides the changes section when there is no previous audit to compare with', async () => {
    repository.audits = () => [partialAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => partialAudit as never
    repository.findWebsite = () => website as never
    renderOverview()

    await screen.findByRole('heading', { name: /5 pages couldn’t be loaded/i })
    expect(screen.queryByRole('heading', { name: /did anything change/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /changes/i })).not.toBeInTheDocument()
  })
})

describe('AuditOverview truncated crawl (issue #365)', () => {
  it('shows the coverage caveat for a truncated run with no failed pages', async () => {
    repository.audits = () => [truncatedAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => truncatedAudit as never
    repository.findWebsite = () => website as never
    renderOverview('audit-truncated')

    expect(await screen.findByText(/Based on 10 of 250 pages — the crawl stopped at the page limit, so 240 pages weren’t measured\./)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /couldn’t be loaded/i })).not.toBeInTheDocument()
  })

  it('states the full coverage when a run is both partial and truncated', async () => {
    repository.audits = () => [partialTruncatedAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => partialTruncatedAudit as never
    repository.findWebsite = () => website as never
    renderOverview('audit-partial-truncated')

    await screen.findByRole('heading', { name: /5 pages couldn’t be loaded/i })
    expect(screen.getByText(/Based on 5 of 250 pages — 5 pages couldn’t be measured, and the crawl stopped at the page limit\./)).toBeInTheDocument()
    expect(screen.getByText(/This report covers 5 of 250 pages\. The 5 pages that couldn’t be loaded were skipped and not scored\. The crawl also stopped at the page limit, so pages beyond that weren’t measured\./)).toBeInTheDocument()
  })
})

describe('AuditOverview site structure and one scale (Batch B)', () => {
  it('labels inferred journeys as site structure, not visitor journeys', async () => {
    repository.audits = () => [siteStructureAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => siteStructureAudit as never
    repository.findWebsite = () => website as never
    renderOverview('audit-site-structure')

    await screen.findByRole('heading', { name: /5 pages couldn’t be loaded/i })
    expect(screen.getByText('Site structure')).toBeInTheDocument()
    expect(screen.getByText(/how the pages in this audit link together, as the audit inferred them/i)).toBeInTheDocument()
    expect(screen.getByText(/Discovery → enquiry/i)).toBeInTheDocument()
    expect(screen.queryByText('Journeys')).not.toBeInTheDocument()
  })

  it('names the page whose vitals the performance panel shows', async () => {
    repository.audits = () => [siteStructureAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => siteStructureAudit as never
    repository.findWebsite = () => website as never
    renderOverview('audit-site-structure')

    await screen.findByRole('heading', { name: /5 pages couldn’t be loaded/i })
    expect(screen.getByText(/Entry page \(first measured page\): https:\/\/example\.com\//)).toBeInTheDocument()
  })

  it('shows the action queue priority on the same scale as the findings', async () => {
    repository.audits = () => [priorityAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => priorityAudit as never
    repository.findWebsite = () => website as never
    renderOverview('audit-priority')

    expect(await screen.findByText(/Priority 85\/100/i)).toBeInTheDocument()
    expect(screen.getByText(/Fix the missing titles/i)).toBeInTheDocument()
  })
})

describe('AuditOverview summary, reorder and checks (Batch C)', () => {
  it('renders the longer executive summary from this audit’s own findings', async () => {
    repository.audits = () => [summaryAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => summaryAudit as never
    repository.findWebsite = () => website as never
    renderOverview('audit-summary')

    expect(await screen.findByText('Example site scored 96 out of 100, based on 9 of 17 pages measured.')).toBeInTheDocument()
    expect(screen.getByText(/Elements must meet minimum colour contrast — high severity\. Found on 5 pages\./)).toBeInTheDocument()
    expect(screen.getAllByText(/Some text does not stand out enough from its background/)).toHaveLength(2)
    expect(screen.getByText(/No llms\.txt for AI systems to read — low severity\. Found on 9 pages\./)).toBeInTheDocument()
    expect(screen.getByText(/Performance, Search, and Technical had no open findings\. 159 checks passed out of 173 measured\./)).toBeInTheDocument()
    expect(screen.getByText(/Usability is not measured by the engine yet\. 8 pages could not be loaded — see the list above\./)).toBeInTheDocument()
  })

  it('puts substance before chrome and renders the full distinct action list', async () => {
    repository.audits = () => [summaryAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => summaryAudit as never
    repository.findWebsite = () => website as never
    renderOverview('audit-summary')

    await screen.findByRole('heading', { name: 'What should you take away?' })
    const text = document.body.textContent ?? ''
    const order = [
      'What should you take away?',
      'Overall health',
      'Where the experience stands',
      'Your optimisation queue',
      'How the page performed',
      'Evidence, meaning and recommendations',
      'Checks passed',
      'What Ottimo learned about the site',
      'What this audit checked',
    ].map(label => text.indexOf(label))
    expect(order.every(index => index >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(screen.queryByText('Next decision')).not.toBeInTheDocument()
    expect(screen.queryByText('Highest-impact actions')).not.toBeInTheDocument()

    for (let index = 1; index <= 6; index += 1) {
      expect(screen.getByText(`Action ${index}`)).toBeInTheDocument()
    }
    expect(screen.getByText(/action-1-a-very-long-resource-name.*\+1 more/)).toBeInTheDocument()
    expect(screen.getAllByText(/2 affected pages/)).toHaveLength(6)
  })

  it('renders the passed-checks inventory grouped by lens', async () => {
    repository.audits = () => [summaryAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => summaryAudit as never
    repository.findWebsite = () => website as never
    renderOverview('audit-summary')

    expect(await screen.findByRole('heading', { name: 'Checks passed' })).toBeInTheDocument()
    expect(screen.getByText(/Every check the audit ran, grouped by lens/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Performance' })).toBeInTheDocument()
    expect(screen.getByText(/Largest contentful paint \(LCP\)/)).toBeInTheDocument()
    expect(screen.getByText(/passed on 8 of 9 pages, 1 failed/)).toBeInTheDocument()
    expect(screen.getByText(/Axe rule: Color contrast/)).toBeInTheDocument()
    expect(screen.getByText(/llms\.txt present/)).toBeInTheDocument()
    expect(screen.getByText(/failed on 9 of 9 pages/)).toBeInTheDocument()
  })

  it('states honestly when an old audit has no recorded check inventory', async () => {
    repository.audits = () => [partialAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => partialAudit as never
    repository.findWebsite = () => website as never
    renderOverview()

    expect(await screen.findByRole('heading', { name: 'Checks passed' })).toBeInTheDocument()
    expect(screen.getByText('Check results were not recorded for this audit.')).toBeInTheDocument()
  })
})


describe('AuditOverview merged findings and removals (Batch E)', () => {
  it('shows findings once with an evidence/full-list toggle', async () => {
    repository.audits = () => [summaryAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => summaryAudit as never
    repository.findWebsite = () => website as never
    renderOverview('audit-summary')

    expect(await screen.findByRole('heading', { name: 'Evidence, meaning and recommendations' })).toBeInTheDocument()
    expect(screen.getByText(/The same findings, shown once/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Full list' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Search issues')).toBeInTheDocument()
    expect(screen.queryByText('Evidence explorer for 2 findings')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Evidence view' }))
    expect(screen.getByRole('button', { name: 'Evidence view' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Evidence explorer for 2 findings')).toBeInTheDocument()
    expect(screen.queryByLabelText('Search issues')).not.toBeInTheDocument()
    expect(screen.getAllByRole('heading', { name: 'Evidence, meaning and recommendations' })).toHaveLength(1)
  })

  it('drops the mode switch and third-party screenshot card', async () => {
    repository.audits = () => [summaryAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => summaryAudit as never
    repository.findWebsite = () => website as never
    renderOverview('audit-summary')

    await screen.findByRole('heading', { name: 'What should you take away?' })
    expect(screen.queryByRole('button', { name: 'Customer view' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Engineer view' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Page snapshot' })).not.toBeInTheDocument()
    expect(document.body.innerHTML).not.toContain('image.thum.io')
  })
})

const searchSummaryBase = {
  pagesMeasured: 4,
  titleCoverage: 100,
  metaDescriptionCoverage: 75,
  canonicalCoverage: 50,
  openGraphCoverage: 10,
  twitterCardCoverage: 0,
  structuredDataPages: 2,
  pagesWithMultipleH1: 1,
  indexabilityObserved: 'indexable',
}

const sitemapCoverageAudit = {
  ...partialAudit,
  id: 'audit-sitemap-coverage',
  stats: {
    source: 'live',
    discovery: {
      discoveredPageCount: 4,
      measuredPageCount: 4,
      searchSummary: { ...searchSummaryBase, sitemapCoverage: 25 },
    },
  },
}

const legacySearchSummaryAudit = {
  ...partialAudit,
  id: 'audit-legacy-search-summary',
  stats: {
    source: 'live',
    discovery: {
      discoveredPageCount: 4,
      measuredPageCount: 4,
      searchSummary: { ...searchSummaryBase },
    },
  },
}

describe('AuditOverview sitemap coverage (Batch K)', () => {
  it('renders sitemap coverage when the summary carries it', async () => {
    repository.audits = () => [sitemapCoverageAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => sitemapCoverageAudit as never
    repository.findWebsite = () => website as never
    renderOverview('audit-sitemap-coverage')

    expect(await screen.findByText('pages linking a sitemap')).toBeInTheDocument()
    expect(screen.getByText('25%')).toBeInTheDocument()
    expect(screen.getByText('pages with titles')).toBeInTheDocument()
  })

  it('renders nothing extra for an old audit without the field', async () => {
    repository.audits = () => [legacySearchSummaryAudit] as never[]
    repository.websites = () => [website] as never[]
    repository.findAudit = () => legacySearchSummaryAudit as never
    repository.findWebsite = () => website as never
    renderOverview('audit-legacy-search-summary')

    expect(await screen.findByText('pages with titles')).toBeInTheDocument()
    expect(screen.queryByText(/pages linking a sitemap/)).not.toBeInTheDocument()
  })
})
