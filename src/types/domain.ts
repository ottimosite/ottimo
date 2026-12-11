export type Category = 'performance' | 'accessibility' | 'seo' | 'usability' | 'technical' | 'ai'
export type Severity = 'critical' | 'high' | 'medium' | 'low'
export type Status = 'open' | 'in_progress' | 'resolved'
export type ActionLifecycleStatus = 'planned' | 'in_progress' | 'verification' | 'resolved' | 'failed' | 'inconclusive'
export type Effort = 'low' | 'medium' | 'high'
export type AuditStandard = 'WCAG 2.2 AA' | 'Core Web Vitals' | 'Technical SEO'
export type MeasurementStatus = 'measured' | 'inferred' | 'unavailable'

export interface PerformanceMetrics {
  collectionMs?: number
  fetchMs?: number
  htmlParseMs?: number
  firstResponseMs?: number
  fcpMs?: number
  lcpMs?: number
  domContentLoadedMs?: number
  cls?: number
  inpMs?: number
  /** True when inpMs was measured from the synthetic lab interaction pass, not from real users. */
  inpSynthetic?: boolean
  /** How many scripted interactions the lab pass completed for this page. */
  inpInteractions?: number
  ttfbMs?: number
  mode: 'browser-fetch' | 'rendered-page' | 'unavailable'
}

export interface TechnologySignal { name: string; category: 'cms' | 'framework' | 'analytics' | 'hosting' | 'cdn' | 'library' | 'commerce'; confidence: 'high' | 'medium' | 'low'; evidence: string }
export interface SearchVisibilityProfile { titlePresent: boolean; titleLength?: number; metaDescriptionPresent: boolean; metaDescriptionLength?: number; canonicalPresent: boolean; canonicalUrl?: string; canonicalSameOrigin?: boolean; canonicalNormalised?: boolean; h1Count: number; structuredDataCount: number; openGraphPresent: boolean; twitterCardPresent: boolean; sitemapLinked: boolean }
export interface SocialPresenceProfile { profiles: string[]; shareMetadata: string[]; socialScripts: string[] }

export interface PerformanceSiteSummary {
  pagesMeasured: number
  lcpMs?: { median: number; worst: number; worstPage?: string }
  fcpMs?: { median: number; worst: number; worstPage?: string }
  ttfbMs?: { median: number; worst: number; worstPage?: string }
  cls?: { median: number; worst: number; worstPage?: string }
  inpMs?: { median: number; worst: number; worstPage?: string }
}

export interface SiteIntelligenceSummary {
  performance: PerformanceSiteSummary
  search: SearchVisibilitySummary
  technology: TechnologySummary
  social: SocialSummary
}

export interface SearchVisibilitySummary {
  pagesMeasured: number
  titleCoverage: number
  metaDescriptionCoverage: number
  canonicalCoverage: number
  openGraphCoverage: number
  twitterCardCoverage: number
  /** Percentage of measured pages linking a sitemap (L1). Optional: audits saved before Batch F carry no value. */
  sitemapCoverage?: number
  structuredDataPages: number
  pagesWithMultipleH1: number
  indexabilityObserved: 'indexable' | 'blocked' | 'mixed' | 'unavailable'
}

export interface TechnologySummary {
  signals: TechnologySignal[]
  categories: string[]
}

export interface SocialSummary {
  profileCount: number
  shareMetadataPages: number
  socialScriptPages: number
  profiles: string[]
}

export interface DiscoverySummary {
  finalUrl: string
  https: boolean
  robotsFound: boolean
  sitemapFound: boolean
  sitemapPageCount?: number
  discoveredPageCount: number
  /** Pages successfully measured in this audit (issue #365). */
  measuredPageCount?: number
  technologies: string[]
  technologySignals?: TechnologySignal[]
  searchVisibility?: SearchVisibilityProfile
  socialPresence?: SocialPresenceProfile
  searchSummary?: SearchVisibilitySummary
  technologySummary?: TechnologySummary
  socialSummary?: SocialSummary
}

export interface ActionVerification {
  actionId: string
  status: 'verified' | 'failed' | 'inconclusive'
  verifiedAt: string
  previousAuditId: string
  currentAuditId: string
  evidence: string
  affectedPages: string[]
}

export interface AuditComparison {
  previousAuditId: string
  previousCreatedAt: string
  comparedAt: string
  changes: Array<{
    type: 'resolved' | 'new' | 'improved' | 'regressed' | 'unchanged'
    fingerprint: string
    title: string
    category: Category
    previousSeverity?: Severity
    currentSeverity?: Severity
    previousScore?: number
    currentScore?: number
    affectedPages: string[]
  }>
  resolved: number
  newFindings: number
  improved: number
  regressed: number
  unchanged: number
}

export interface WebsiteHealthModel {
  version: string
  generatedAt: string
  websiteUrl: string
  pages: Array<{
    url: string
    archetype: string
    title?: string
    observations: Array<{
      id: string
      kind: string
      value?: string | number | boolean
      unit?: string
      status: MeasurementStatus
      pageUrl?: string
      provenance: {
        source: string
        observedAt: string
        sourceId?: string
        confidence?: 'high' | 'medium' | 'low'
        description?: string
      }
    }>
    issueIds: string[]
    actionIds: string[]
  }>
  journeys: Array<{
    id: string
    name: string
    pageUrls: string[]
    issueIds: string[]
    actionIds: string[]
    confidence: 'high' | 'medium' | 'low'
    rationale: string
  }>
  observations: Array<{
    id: string
    kind: string
    value?: string | number | boolean
    unit?: string
    status: MeasurementStatus
    pageUrl?: string
    provenance: {
      source: string
      observedAt: string
      sourceId?: string
      confidence?: 'high' | 'medium' | 'low'
      description?: string
    }
  }>
  issueCount: number
  actionCount: number
  categoryCoverage: Record<Category, 'measured' | 'partial' | 'unavailable'>
  siteIntelligence: SiteIntelligenceSummary
}

export interface Website {
  id: string
  name: string
  url: string
  createdAt: string
  lastAuditId?: string
  healthModel?: WebsiteHealthModel
}

export interface AuditHealthSummary { score?: number; status: 'good' | 'needs-improvement' | 'needs-attention' | 'not-measured'; measuredCategories: Category[]; excludedCategories: Category[]; checks: number; passed: number; failed: number; unavailable: number; methodology: string }

export interface AuditScore {
  category: Category
  score?: number
  previous?: number
  measurement?: MeasurementStatus
}

export interface AuditEvidence {
  status: MeasurementStatus
  value?: string | number | boolean
  unit?: string
  source?: string
  observedAt?: string
  details?: string
}

export interface AuditIssue {
  id: string
  category: Category
  severity: Severity
  title: string
  summary: string
  impact: string
  solution: string
  effort: Effort
  priority: number
  status: Status
  standards?: AuditStandard[]
  criterion?: string
  evidence?: AuditEvidence
  confidence?: 'high' | 'medium' | 'low'
  affectedPages?: string[]
  affectedResources?: string[]
  occurrenceCount?: number
  evidenceCount?: number
  fingerprint?: string
}

export interface ActionImpactSummary {
  critical: number
  high: number
  medium: number
  low: number
}

export interface ActionDependency {
  id: string
  description: string
  blocking: boolean
}

export interface VerificationCriterion {
  description: string
  affectedPages: string[]
}

export interface ActionPriorityBreakdown {
  /** Legacy factor retained for backwards-compatible stored actions. */
  impact: number
  severity: number
  confidence: number
  effort: number
  evidence: number
  scope?: number
  dependency?: number
  verification?: number
  regressionRisk?: number
  score: number
}

export interface ActionEvidenceLink {
  label: string
  href: string
  relation: 'finding' | 'audit' | 'verification' | 'guidance'
}

export interface ActionWorkContext {
  owner?: string
  implementationNotes?: string
  evidenceLinks: ActionEvidenceLink[]
  originatingFindingId: string
  originatingAuditId?: string
}

export interface OptimizationAction {
  id: string
  issueId: string
  fingerprint: string
  title: string
  category: Category
  severity: Severity
  impact: 'critical' | 'high' | 'medium' | 'low'
  confidence: 'high' | 'medium' | 'low'
  effort: Effort
  priorityScore: number
  status: Status
  lifecycleStatus: ActionLifecycleStatus
  affectedPages: string[]
  affectedResources: string[]
  evidenceCount: number
  dependencies: ActionDependency[]
  implementationSteps: string[]
  verification: VerificationCriterion[]
  expectedOutcome: string
  priority: ActionPriorityBreakdown
  work?: ActionWorkContext
}

export type AuditCheckSummaryStatus = 'passed' | 'failed' | 'mixed' | 'unavailable'

/**
 * One entry of the per-criterion passed-checks inventory (item 8).
 * Aggregated by toResult from the engine's per-page checks: one entry per
 * distinct criterion, with the per-page outcome counts, never per-page
 * records. Optional because audits saved before this change carry no
 * inventory — the report renders an honest "not recorded" line for them.
 */
export interface AuditCheckSummary {
  criterion: string
  category: Category
  pagesPassed: number
  pagesFailed: number
  pagesUnavailable: number
  status: AuditCheckSummaryStatus
}

export interface Audit {
  health?: AuditHealthSummary
  id: string
  websiteId: string
  url: string
  createdAt: string
  score?: number
  partial?: boolean
  /** True when the crawl stopped at the page limit with pages still undiscovered (issue #365). */
  truncated?: boolean
  failedPages?: Array<{ url: string; code: string; message: string }>
  durationMs: number
  scores: AuditScore[]
  issues: AuditIssue[]
  actions?: OptimizationAction[]
  healthModel?: WebsiteHealthModel
  /** Per-criterion check inventory, aggregated by toResult. Absent on audits saved before it existed. */
  checkSummary?: AuditCheckSummary[]
  comparison?: AuditComparison
  verifications?: ActionVerification[]
  stats?: AuditStats
  standards?: AuditStandard[]
  diagnostics?: { code: string; stage: string; message: string; technicalDetails?: string; targetUrl?: string; pageUrl?: string; retryable: boolean }
}

export interface PerformanceResourceAttribution {
  pageUrl: string
  url: string
  type: string
  host: string
  transferBytes?: number
  durationMs?: number
  /** Pages this resource was observed on (grouped by URL, Batch B). */
  pageCount?: number
  transferShare?: number
  durationShare?: number
  evidence: MeasurementStatus
}

export interface PerformanceResourceSummary {
  resourceCount: number
  totalTransferBytes: number
  /** False when the live worker captured no transfer sizes at all — the panel then says "size unavailable" instead of "0 B". Absent on audits saved before Batch B. */
  hasTransferSizes?: boolean
  byType: Array<{ type: string; count: number; transferBytes?: number }>
  largest: Array<{ url: string; type: string; transferBytes?: number; durationMs?: number; pageCount?: number }>
  slowest: Array<{ url: string; type: string; transferBytes?: number; durationMs?: number; pageCount?: number }>
  contributors: PerformanceResourceAttribution[]
}

export interface AuditStats {
  htmlBytes?: number
  imageCount?: number
  linkCount?: number
  externalLinkCount?: number
  headingCount?: number
  scriptCount?: number
  formCount?: number
  buttonCount?: number
  wordCount?: number
  title?: string
  language?: string
  screenshotUrl?: string
  screenshotMode?: 'full-page' | 'viewport'
  pageScope?: 'single-page' | 'site-crawl'
  performance?: PerformanceMetrics
  resourcePerformance?: PerformanceResourceSummary
  discovery?: DiscoverySummary
  source: 'live' | 'local'
  technologySignals?: TechnologySignal[]
  searchVisibility?: SearchVisibilityProfile
  socialPresence?: SocialPresenceProfile
}

export interface Recommendation extends AuditIssue {
  auditId: string
  websiteId: string
}

export interface Report {
  id: string
  auditId: string
  createdAt: string
  title: string
}

export interface Project {
  id: string
  name: string
  websiteIds: string[]
}

export interface User {
  id: string
  name: string
  email: string
}

export interface AuditResult {
  health?: AuditHealthSummary
  score?: number
  partial?: boolean
  /** True when the crawl stopped at the page limit with pages still undiscovered (issue #365). */
  truncated?: boolean
  failedPages?: Array<{ url: string; code: string; message: string }>
  scores: AuditScore[]
  issues: AuditIssue[]
  actions?: OptimizationAction[]
  healthModel?: WebsiteHealthModel
  /** Per-criterion check inventory, aggregated by toResult from the engine's per-page checks. */
  checkSummary?: AuditCheckSummary[]
  comparison?: AuditComparison
  verifications?: ActionVerification[]
  durationMs: number
  stats?: AuditStats
  standards?: AuditStandard[]
  diagnostics?: { code: string; stage: string; message: string; technicalDetails?: string; targetUrl?: string; pageUrl?: string; retryable: boolean }
}
