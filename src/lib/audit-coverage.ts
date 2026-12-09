import type { Audit } from '../types/domain'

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
    if (truncated && audit.partial && failedPageCount > 0) return `Based on ${measuredPageCount} of ${discoveredPageCount} pages — ${failedPageCount} page${failedPageCount === 1 ? '' : 's'} couldn’t be measured, and the crawl stopped at the page limit.`
    if (truncated) return `Based on ${measuredPageCount} of ${discoveredPageCount} pages — the crawl stopped at the page limit, so ${discoveredPageCount - measuredPageCount} page${discoveredPageCount - measuredPageCount === 1 ? '' : 's'} weren’t measured.`
    if (audit.partial && failedPageCount > 0) return `Based on ${measuredPageCount} of ${measuredPageCount + failedPageCount} pages — ${failedPageCount} page${failedPageCount === 1 ? '' : 's'} couldn’t be measured.`
    return null
  })()
  return { measuredPageCount, failedPageCount, discoveredPageCount, truncated, coverageTotal, coverageNote }
}
