import type { Audit } from '@ottimo/contracts'
import { pluralise } from './format'

/**
 * Crawl coverage for a saved audit (issue #365, M4): the engine caps a run
 * at 10 pages and reports `truncated` when more pages were discovered than
 * measured, and a partial run records the pages that could not be loaded.
 * This is the single computation behind the hero caveat and the partial
 * banner in both the workspace report (AuditOverview) and the shared
 * public report (SharedAuditView), so the two can never drift apart.
 */
export interface AuditCoverage {
  measuredPageCount: number
  failedPageCount: number
  discoveredPageCount: number | undefined
  truncated: boolean
  coverageTotal: number
  coverageNote: string | null
}

export function auditCoverage(audit: Audit): AuditCoverage {
  const measuredPageCount = audit.healthModel?.pages.length ?? 0
  const failedPageCount = audit.failedPages?.length ?? 0
  const discoveredPageCount = audit.stats?.discovery?.discoveredPageCount
  const truncated = audit.truncated === true && typeof discoveredPageCount === 'number' && discoveredPageCount > measuredPageCount
  const coverageTotal = truncated ? discoveredPageCount : measuredPageCount + failedPageCount
  const coverageNote = (() => {
    if (truncated && audit.partial && failedPageCount > 0) return `Based on ${measuredPageCount} of ${discoveredPageCount} pages — ${failedPageCount} ${pluralise(failedPageCount, 'page')} couldn’t be measured, and the crawl stopped at the page limit.`
    if (truncated) return `Based on ${measuredPageCount} of ${discoveredPageCount} pages — the crawl stopped at the page limit, so ${discoveredPageCount - measuredPageCount} ${pluralise(discoveredPageCount - measuredPageCount, 'page')} weren’t measured.`
    if (audit.partial && failedPageCount > 0) return `Based on ${measuredPageCount} of ${measuredPageCount + failedPageCount} pages — ${failedPageCount} ${pluralise(failedPageCount, 'page')} couldn’t be measured.`
    return null
  })()
  return { measuredPageCount, failedPageCount, discoveredPageCount, truncated, coverageTotal, coverageNote }
}

/**
 * The coverage line shown on the audit page for every audit (M13).
 * Deliberately mirrors `coverageLine` in src/lib/audit-report.ts — the
 * export module is the source of the wording and is out of scope for
 * this batch, so the two copies must be kept identical by hand until
 * the export imports this shared one. Same branch order, same words:
 * a zero-measured run, then the discovered-total form with its suffixes,
 * then the failed-only form, then the plain count.
 */
export function coverageLine(audit: Audit): string {
  const { measuredPageCount, failedPageCount, discoveredPageCount, truncated } = auditCoverage(audit)
  if (measuredPageCount === 0) return 'No pages were measured.'
  if (typeof discoveredPageCount === 'number') {
    let line = `Based on ${measuredPageCount} of ${discoveredPageCount} pages`
    if (truncated && failedPageCount > 0) line += ` — ${failedPageCount} ${pluralise(failedPageCount, 'page')} couldn’t be measured, and the crawl stopped at the page limit.`
    else if (truncated) line += ` — the crawl stopped at the page limit, so ${discoveredPageCount - measuredPageCount} ${pluralise(discoveredPageCount - measuredPageCount, 'page')} weren’t measured.`
    else if (failedPageCount > 0) line += ` — ${failedPageCount} ${pluralise(failedPageCount, 'page')} couldn’t be measured.`
    return line
  }
  if (failedPageCount > 0) return `Based on ${measuredPageCount} of ${measuredPageCount + failedPageCount} pages — ${failedPageCount} ${pluralise(failedPageCount, 'page')} couldn’t be measured.`
  return `${measuredPageCount} ${pluralise(measuredPageCount, 'page')} measured`
}
