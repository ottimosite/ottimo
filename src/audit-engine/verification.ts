import { compareAudits, fingerprintFor } from './audit-comparison'
import type { Audit, OptimizationAction } from '../types/domain'

export type VerificationStatus = 'verified' | 'failed' | 'inconclusive'

export interface ActionVerification {
  actionId: string
  status: VerificationStatus
  verifiedAt: string
  previousAuditId: string
  currentAuditId: string
  evidence: string
  affectedPages: string[]
}

/**
 * Page URLs come from the same engine run on both sides (affected pages from
 * aggregation, measured pages from the health model), so only the trailing
 * slash varies. Compare on the trimmed, trailing-slash-stripped form.
 */
const normalisePageUrl = (url: string) => url.trim().replace(/\/+$/, '')

/**
 * Locate the finding an action was created for. Prefer the issue id, then
 * fall back to the action's fingerprint — never the action's own id, which
 * is not a finding fingerprint and must not be compared against them.
 */
function findOriginalFinding(previous: Audit, action: OptimizationAction) {
  if (action.issueId) {
    const byId = previous.issues.find(issue => issue.id === action.issueId)
    if (byId) return byId
  }
  if (action.fingerprint) {
    return previous.issues.find(issue => fingerprintFor(issue) === action.fingerprint)
  }
  return undefined
}

export function verifyActions(previous: Audit, current: Audit, verifiedAt = new Date().toISOString()): ActionVerification[] {
  // A real comparison, by finding fingerprint: a finding counts as resolved
  // only when the comparison says so. Absence alone is not proof — the
  // coverage check below is what makes a "resolved" comparison verifiable.
  const comparison = compareAudits(previous, current)
  // Pages the current audit actually measured. The health model is built
  // from the pages whose run completed, so its page list is the measured
  // set. When it is missing (older stored audits), coverage cannot be
  // established and nothing may be marked verified on this evidence.
  const measuredPages = current.healthModel
    ? new Set(current.healthModel.pages.map(page => normalisePageUrl(page.url)))
    : null
  const failedPages = new Set((current.failedPages ?? []).map(page => normalisePageUrl(page.url)))

  return (previous.actions ?? []).map((action: OptimizationAction) => {
    const result = (status: VerificationStatus, evidence: string): ActionVerification => ({
      actionId: action.id,
      status,
      verifiedAt,
      previousAuditId: previous.id,
      currentAuditId: current.id,
      evidence,
      affectedPages: action.affectedPages,
    })

    const original = findOriginalFinding(previous, action)
    const fingerprint = original ? fingerprintFor(original) : action.fingerprint
    if (!original && !fingerprint) {
      return result(
        'inconclusive',
        'The original finding could not be found in the previous audit, so the re-audit cannot confirm whether the action was completed.',
      )
    }

    // Still present if the same finding (by fingerprint or id) is there, or
    // if a finding with the same title is there — the finding may have
    // changed shape, but it has not gone away.
    const stillPresent = current.issues.some(issue =>
      fingerprintFor(issue) === fingerprint ||
      (action.issueId !== '' && issue.id === action.issueId) ||
      issue.title.toLowerCase() === action.title.toLowerCase(),
    )
    if (stillPresent) {
      return result('failed', 'The associated finding is still present in the latest audit.')
    }

    const resolvedByComparison = comparison.changes.some(
      change => change.type === 'resolved' && change.fingerprint === fingerprint,
    )
    if (!resolvedByComparison) {
      return result(
        'inconclusive',
        'The latest audit did not provide enough evidence to determine whether the action was completed.',
      )
    }

    // The finding is gone — but that only proves the fix if the pages it
    // was found on were actually measured in the re-audit. A page that was
    // not crawled (crawl cap) or that failed to load says nothing about
    // whether the finding is fixed.
    const affectedPages = original?.affectedPages ?? action.affectedPages ?? []
    if (affectedPages.length === 0) {
      return result('verified', 'The associated finding is no longer present in the latest audit.')
    }
    if (measuredPages === null) {
      return result(
        'inconclusive',
        'The finding was not detected in this audit, but the re-audit does not record which pages were measured, so the fix could not be confirmed.',
      )
    }
    const unmeasured = affectedPages.filter(page => !measuredPages.has(normalisePageUrl(page)))
    if (unmeasured.length > 0) {
      const failedCount = unmeasured.filter(page => failedPages.has(normalisePageUrl(page))).length
      const plural = unmeasured.length === 1 ? '' : 's'
      const verb = unmeasured.length === 1 ? 'was' : 'were'
      const failedNote = failedCount > 0 ? ` (${failedCount} failed to load)` : ''
      return result(
        'inconclusive',
        `The finding was not detected in this audit, but ${unmeasured.length} affected page${plural} ${verb} not successfully measured in the re-audit${failedNote}, so the fix could not be confirmed.`,
      )
    }

    return result(
      'verified',
      'The associated finding is no longer present in the latest audit, and every affected page was successfully measured in the re-audit.',
    )
  })
}
