import type { AuditCheckSummary } from '../types/domain'

/**
 * Page-side display helpers for Batch C (M13).
 *
 * These deliberately mirror the private helpers in
 * src/lib/audit-report.ts: the export module is out of scope for this
 * batch, but the workspace page and the exported report must describe
 * the same stored evidence in the same words. Keep the limits, labels
 * and count wording identical until the two renderings share one
 * builder.
 */

const MAX_RESOURCE_DETAIL_LENGTH = 80
const MAX_EVIDENCE_DETAILS_LENGTH = 600

const pluralSuffix = (count: number) => (count === 1 ? '' : 's')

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
export function resourceDetail(resources: string[] | undefined): string {
  if (!resources?.length) return ''
  const first = resources[0]
  let shown = first
  if (first.length > MAX_RESOURCE_DETAIL_LENGTH) {
    const cut = first.slice(0, MAX_RESOURCE_DETAIL_LENGTH - 1)
    const boundary = cut.lastIndexOf('/')
    shown = `${boundary > MAX_RESOURCE_DETAIL_LENGTH / 2 ? cut.slice(0, boundary) : cut}…`
  }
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
