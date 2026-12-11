import { PlaywrightPageCollector, type PageCollector } from './collector'
import { AuditSecurityError } from './security'
import { runAuditRules } from './rules'
import type { AuditCheck, AuditErrorCode, AuditEvidence, AuditFinding, AuditMeasurement, AuditReport, AuditRequest } from './types'

export const AUDIT_ENGINE_VERSION = '0.1.0'

/**
 * Classify a collection failure (L3). The guard already knows when a
 * target is an invalid URL or an unresolvable hostname and carries that
 * code on AuditSecurityError; the collector's oversized-page throw and
 * browser DNS failures are recognised by message, the same messages
 * describeAuditError maps for the run page. Order matters: a DNS
 * failure message can also mention the page, so it is checked before
 * the generic browser match.
 */
const errorCode = (error: unknown): AuditErrorCode => {
  if (error instanceof AuditSecurityError) return error.code ?? 'security_blocked'
  if (error instanceof Error && /ERR_NAME_NOT_RESOLVED|ENOTFOUND|getaddrinfo|hostname could not be resolved/i.test(error.message)) return 'dns_failure'
  if (error instanceof Error && /exceeds the collection limit/i.test(error.message)) return 'response_too_large'
  if (error instanceof Error && /not a valid URL|Invalid URL/i.test(error.message)) return 'invalid_url'
  if (error instanceof Error && /timeout/i.test(error.message)) return 'timeout'
  if (error instanceof Error && /browser|chromium|page/i.test(error.message)) return 'browser_error'
  return 'audit_failed'
}

export class AuditEngine {
  constructor(private readonly collector: PageCollector = new PlaywrightPageCollector()) {}

  async audit(request: AuditRequest): Promise<AuditReport> {
    const startedAt = new Date().toISOString()
    const started = performance.now()
    const runId = crypto.randomUUID()

    try {
      const page = await this.collector.collect(request)
      const evidence: AuditEvidence[] = []
      const measurements: AuditMeasurement[] = []
      const checks: AuditCheck[] = []
      const findings: AuditFinding[] = []
      runAuditRules(
        { page, evidence, measurements, checks, findings },
        request.categories ?? ['performance', 'accessibility', 'seo', 'technical', 'ai'],
      )
      return {
        engineVersion: AUDIT_ENGINE_VERSION,
        run: { id: runId, status: 'completed', startedAt, completedAt: new Date().toISOString(), durationMs: Math.round(performance.now() - started) },
        page,
        evidence,
        measurements,
        checks,
        findings,
      }
    } catch (error) {
      const code = errorCode(error)
      const diagnostics = error instanceof AuditSecurityError
        // A DNS failure may be transient, so it stays retryable; an
        // invalid URL or a genuine security block will fail the same
        // way on every retry.
        ? { code, stage: code === 'dns_failure' ? 'dns' as const : 'validation' as const, message: error.message, technicalDetails: error.stack, targetUrl: request.url, retryable: code === 'dns_failure' }
        : { code, stage: code === 'timeout' ? 'navigation' as const : code === 'dns_failure' ? 'dns' as const : code === 'response_too_large' ? 'collection' as const : 'unknown' as const, message: error instanceof Error ? error.message : 'Audit failed.', technicalDetails: error instanceof Error ? error.stack : undefined, targetUrl: request.url, retryable: true }
      return {
        engineVersion: AUDIT_ENGINE_VERSION,
        run: { id: runId, status: 'failed', startedAt, completedAt: new Date().toISOString(), durationMs: Math.round(performance.now() - started) },
        evidence: [],
        measurements: [],
        checks: [],
        findings: [],
        error: { code: diagnostics.code, message: diagnostics.message, recoverable: diagnostics.retryable },
        diagnostics,
      }
    }
  }
}
