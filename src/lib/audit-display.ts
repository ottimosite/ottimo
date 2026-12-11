import type { Audit, AuditCheckSummary, AuditIssue, Category } from '../types/domain'

/**
 * Shared display builders for the workspace audit page and exported
 * report. Both renderings describe the same stored evidence, so the
 * sorting, summary model, check grouping, labels, limits and count
 * wording live here once; each surface only formats the result.
 */

const MAX_RESOURCE_DETAIL_LENGTH = 80
const MAX_EVIDENCE_DETAILS_LENGTH = 600

const pluralSuffix = (count: number) => (count === 1 ? '' : 's')

export const AUDIT_CATEGORY_LABELS: Record<Category, string> = {
  performance: 'Performance',
  accessibility: 'Accessibility',
  seo: 'SEO',
  usability: 'Usability',
  technical: 'Technical',
  ai: 'AI readiness',
}

/** The five audit lenses, in presentation order. The page calls SEO
 * “Search” in its summary; the export keeps the category label. */
export const AUDIT_SUMMARY_LENSES: Array<{ key: Category; label: string; pageLabel: string }> = [
  { key: 'performance', label: 'Performance', pageLabel: 'Performance' },
  { key: 'accessibility', label: 'Accessibility', pageLabel: 'Accessibility' },
  { key: 'seo', label: 'SEO', pageLabel: 'Search' },
  { key: 'technical', label: 'Technical', pageLabel: 'Technical' },
  { key: 'ai', label: 'AI readiness', pageLabel: 'AI readiness' },
]

export const severityRank: Record<AuditIssue['severity'], number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
}

export function sortIssuesByPriority(issues: AuditIssue[]): AuditIssue[] {
  return [...issues].sort((a, b) => b.priority - a.priority || severityRank[b.severity] - severityRank[a.severity])
}

export function joinLabels(labels: string[], oxfordComma = false): string {
  if (labels.length <= 1) return labels[0] ?? ''
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`
  return `${labels.slice(0, -1).join(', ')}${oxfordComma ? ',' : ''} and ${labels[labels.length - 1]}`
}

/**
 * One plain-words sentence for a top finding, taken only from the
 * finding's own summary and shortened at a word boundary. Nothing is
 * generated or invented; a missing or title-identical summary adds no
 * sentence rather than repeating the title.
 */
export function plainWordsSummary(issue: AuditIssue): string {
  const summary = issue.summary.trim()
  if (!summary || summary === issue.title.trim()) return ''
  if (summary.length <= 160) return /[.!?]$/.test(summary) ? summary : `${summary}.`
  const cut = summary.slice(0, 160)
  const boundary = cut.lastIndexOf(' ')
  return `${boundary > 80 ? cut.slice(0, boundary) : cut}…`
}

export interface ExecutiveSummaryModel {
  score: number | undefined
  checks: number | undefined
  passed: number | undefined
  topIssues: AuditIssue[]
  fineCategories: Category[]
  everyLensHasOpenFinding: boolean
  unmeasuredCategories: Category[]
  usabilityMeasured: boolean
}

/**
 * Deterministic executive-summary data shared by page and export.
 * Callers pass the issue set their surface summarises (open issues on
 * the page, all recorded issues in the export); the top-three sort,
 * measured-lens rule and fine/unmeasured derivation are identical.
 */
export function buildExecutiveSummaryModel(audit: Audit, issues: AuditIssue[]): ExecutiveSummaryModel {
  const measuredLens = (key: Category) =>
    (audit.scores ?? []).some(score => score.category === key && score.measurement === 'measured')
  const issueCategories = new Set(issues.map(issue => issue.category))
  return {
    score: audit.health?.score,
    checks: audit.health?.checks,
    passed: audit.health?.passed,
    topIssues: sortIssuesByPriority(issues).slice(0, 3),
    fineCategories: AUDIT_SUMMARY_LENSES
      .filter(lens => measuredLens(lens.key) && !issueCategories.has(lens.key))
      .map(lens => lens.key),
    everyLensHasOpenFinding: AUDIT_SUMMARY_LENSES.every(lens => issueCategories.has(lens.key)),
    unmeasuredCategories: AUDIT_SUMMARY_LENSES
      .filter(lens => !measuredLens(lens.key))
      .map(lens => lens.key),
    usabilityMeasured: measuredLens('usability'),
  }
}

export interface CheckSummaryGroup {
  category: Category
  entries: AuditCheckSummary[]
}

/** Five lenses first; any other stored category follows, never dropped. */
export function buildCheckSummaryGroups(summary: AuditCheckSummary[] | undefined): CheckSummaryGroup[] {
  if (!summary?.length) return []
  const categories: Category[] = AUDIT_SUMMARY_LENSES.map(lens => lens.key)
  for (const entry of summary) {
    if (!categories.includes(entry.category)) categories.push(entry.category)
  }
  return categories
    .map(category => ({ category, entries: summary.filter(entry => entry.category === category) }))
    .filter(group => group.entries.length > 0)
}

/**
 * Defensive cap for stored evidence details. New audits already store
 * truncated selector lists, but audits saved before that fix can carry
 * a long selector dump in details; the page cuts those at a word
 * boundary with "…" and offers the full text expandable in place.
 * Short details pass through unchanged.
 */
export function truncateEvidenceDetails(details: string): string {
  if (details.length <= MAX_EVIDENCE_DETAILS_LENGTH) return details
  const cut = details.slice(0, MAX_EVIDENCE_DETAILS_LENGTH)
  const boundary = cut.lastIndexOf(' ')
  return `${boundary > MAX_EVIDENCE_DETAILS_LENGTH / 2 ? cut.slice(0, boundary) : cut}…`
}

/**
 * Distinguishing detail for an issue/action row: the first affected
 * resource, cut at a path boundary where possible when it exceeds
 * ~80 characters, plus " +N more" when there is more than one.
 * Rows with no affected resources return an empty string and render
 * exactly as before.
 */
/** Shorten a URL at a path boundary where possible, to ~80 characters. */
export function truncateDisplayUrl(value: string): string {
  if (value.length <= MAX_RESOURCE_DETAIL_LENGTH) return value
  const cut = value.slice(0, MAX_RESOURCE_DETAIL_LENGTH - 1)
  const boundary = cut.lastIndexOf('/')
  return `${boundary > MAX_RESOURCE_DETAIL_LENGTH / 2 ? cut.slice(0, boundary) : cut}…`
}

export function resourceDetail(resources: string[] | undefined): string {
  if (!resources?.length) return ''
  const shown = truncateDisplayUrl(resources[0])
  return resources.length > 1 ? `${shown} +${resources.length - 1} more` : shown
}

const CHECK_CRITERION_LABELS: Record<string, string> = {
  ttfb: 'Time to first byte (TTFB)',
  fcp: 'First contentful paint (FCP)',
  lcp: 'Largest contentful paint (LCP)',
  cls: 'Cumulative layout shift (CLS)',
  inp: 'Interaction to next paint (INP)',
  title: 'Page title',
  'meta-description': 'Meta description',
  viewport: 'Viewport meta tag',
  'canonical-url': 'Canonical URL',
  'document-language': 'Document language',
  'image-alt': 'Image alternative text',
  'document-http-status': 'Document HTTP status',
  'resource-http-status': 'Resource HTTP status',
  'network-failed-resources': 'Failed network resources',
  'structured-data-present': 'Structured data present',
  'structured-data-valid': 'Structured data valid',
  'llms-txt-present': 'llms.txt present',
  'llms-txt-content': 'llms.txt content',
  'robots-ai-crawlers': 'AI crawler access in robots.txt',
  'sitemap-declared': 'Sitemap declared',
}

const humanizeCriterion = (criterion: string): string => {
  if (criterion.startsWith('axe-')) {
    const rule = criterion.slice('axe-'.length).replaceAll('-', ' ')
    return `Axe rule: ${rule.charAt(0).toUpperCase()}${rule.slice(1)}`
  }
  const words = criterion.replaceAll('-', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export const checkCriterionLabel = (criterion: string): string =>
  CHECK_CRITERION_LABELS[criterion] ?? humanizeCriterion(criterion)

export const checkCountsLine = (entry: AuditCheckSummary): string => {
  const total = entry.pagesPassed + entry.pagesFailed + entry.pagesUnavailable
  const pageWord = `page${pluralSuffix(total)}`
  if (entry.pagesPassed === 0 && entry.pagesFailed === 0) {
    return `not measured on ${entry.pagesUnavailable} of ${total} ${pageWord}`
  }
  const parts: string[] = []
  if (entry.pagesPassed > 0) parts.push(`passed on ${entry.pagesPassed} of ${total} ${pageWord}`)
  if (entry.pagesFailed > 0) {
    parts.push(entry.pagesPassed > 0
      ? `${entry.pagesFailed} failed`
      : `failed on ${entry.pagesFailed} of ${total} ${pageWord}`)
  }
  if (entry.pagesUnavailable > 0) parts.push(`${entry.pagesUnavailable} not measured`)
  return parts.join(', ')
}
