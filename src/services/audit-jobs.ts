import type { AuditCategory } from '../audit-engine'
import { transitionLifecycle, type LifecycleState } from './account-lifecycle'
import type { AuditJob, ServerStorageAdapter, TenantPrincipal } from './persistence'
import { TenantRepository } from './persistence'

export const auditCategories: AuditCategory[] = ['performance', 'accessibility', 'seo', 'technical', 'ai']

/**
 * A queued or running job older than this is treated as dead: a healthy
 * audit (at most 10 pages, 10 s per page, concurrency 2) finishes in well
 * under 10 minutes even with a cold start, so a job this old will never
 * complete. Audit-start recovers it instead of leaving later audits
 * blocked behind it forever.
 */
export const STALE_AUDIT_JOB_MS = 10 * 60 * 1000

export function isStaleAuditJob(job: AuditJob, now = new Date()): boolean {
  return now.getTime() - new Date(job.updatedAt).getTime() > STALE_AUDIT_JOB_MS
}

/**
 * The tenant's currently active job for a website, if any. Only queued or
 * running jobs count: a ready or failed job does not block a fresh audit.
 * Returns undefined when the website has never had a job, or its latest
 * job already finished — including jobs queued before the latest-job
 * pointer existed, which audit-start must handle via the lifecycle's age.
 */
export async function findActiveAuditJob(
  repository: TenantRepository,
  principal: TenantPrincipal,
  websiteId: string,
): Promise<AuditJob | undefined> {
  const jobId = await repository.getLatestAuditJobId(principal, websiteId)
  if (!jobId) return undefined
  const job = await repository.getAuditJob(principal, jobId)
  return job && (job.state === 'audit_queued' || job.state === 'audit_running') ? job : undefined
}

/**
 * Marks a dead job as failed and moves the tenant lifecycle out of the
 * queued/running state, so a fresh audit can be queued. The
 * fail_audit_retryable transition is allowed from both audit_queued and
 * audit_running; queueAuditJob then uses retry_audit from the failed
 * state. Returns the recovered lifecycle.
 */
export async function recoverStaleAuditJob(
  repository: TenantRepository,
  principal: TenantPrincipal,
  job: AuditJob,
  now = new Date().toISOString(),
): Promise<LifecycleState> {
  const failed: AuditJob = {
    ...job,
    state: 'audit_failed_retryable',
    updatedAt: now,
    error: {
      code: 'AUDIT_STALE_JOB',
      message: 'The audit did not progress for 10 minutes, so it was marked as failed.',
      retryable: true,
    },
  }
  await repository.saveAuditJob(principal, failed)
  const lifecycle = await repository.getLifecycle(principal)
  if (!lifecycle) throw new Error('LIFECYCLE_NOT_INITIALIZED')
  if (lifecycle.audit === 'audit_queued' || lifecycle.audit === 'audit_running') {
    const recovered = transitionLifecycle(lifecycle, 'fail_audit_retryable', now)
    await repository.saveLifecycle(principal, recovered)
    return recovered
  }
  return lifecycle
}

export function normaliseAuditCategories(input: unknown): AuditCategory[] {
  if (!Array.isArray(input)) return auditCategories
  const selected = input.filter((value): value is AuditCategory => typeof value === 'string' && auditCategories.includes(value as AuditCategory))
  return selected.length ? selected : auditCategories
}

export async function queueAuditJob(
  repository: TenantRepository,
  principal: TenantPrincipal,
  websiteId: string,
  categories: AuditCategory[],
  now = new Date().toISOString(),
): Promise<{ job: AuditJob; lifecycle: LifecycleState }> {
  const current = await repository.getLifecycle(principal)
  if (!current) throw new Error('LIFECYCLE_NOT_INITIALIZED')
  // Queueing after a failed (or recovered stale) audit reuses the retry
  // transition: queue_audit is only allowed from no audit or audit_ready.
  const transition = current.audit === 'audit_failed_retryable' ? 'retry_audit' : 'queue_audit'
  const lifecycle = transitionLifecycle(current, transition, now)
  const job: AuditJob = {
    id: crypto.randomUUID(),
    websiteId,
    state: 'audit_queued',
    createdAt: now,
    updatedAt: now,
  }
  await repository.saveAuditJob(principal, job)
  await repository.saveLatestAuditJobId(principal, websiteId, job.id)
  await repository.saveLifecycle(principal, lifecycle)
  return { job, lifecycle }
}

export function auditJobError(error: unknown, now = new Date().toISOString()): Pick<AuditJob, 'state' | 'updatedAt' | 'error'> {
  return {
    state: 'audit_failed_retryable',
    updatedAt: now,
    error: {
      code: 'AUDIT_EXECUTION_FAILED',
      message: error instanceof Error ? error.message : 'The audit could not be completed.',
      retryable: true,
    },
  }
}

/**
 * Turns a stored audit-job error message into plain language for the run
 * page and the Audits list. The stored message stays raw — it is the
 * diagnostic record, and the audit function keeps the original error for
 * logs — so only what the user reads is mapped. Unknown messages pass
 * through unchanged: a new failure class must never be hidden behind a
 * wrong explanation. Messages that are already plain language (the
 * security errors, the stale-job notice) match no pattern and pass
 * through as-is.
 */
export function describeAuditError(message: string | undefined): string {
  if (!message) return 'The audit could not be completed.'
  if (
    /Target page, context or browser has been closed/i.test(message)
    || /The browser closed while loading the page/i.test(message)
    || /ERR_INSUFFICIENT_RESOURCES/i.test(message)
  ) {
    return 'The browser closed while loading this site. It may be too heavy to render here — try again, or try a lighter page.'
  }
  if (/The browser did not receive a document response/i.test(message)) {
    return 'The website did not return a page. Try again, or check the site is online.'
  }
  if (/Timeout \d+ms exceeded/i.test(message) || /timed out/i.test(message)) {
    return 'The site took too long to load. Try again in a few minutes.'
  }
  if (/ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ENOTFOUND|hostname could not be resolved/i.test(message)) {
    return 'We could not reach this website. Check the address and that the site is online.'
  }
  if (/exceeds the collection limit/i.test(message)) {
    return 'The page is too large for an audit. Try a smaller page.'
  }
  return message
}

export function createAuditRepository(adapter: ServerStorageAdapter): TenantRepository {
  return new TenantRepository(adapter)
}
