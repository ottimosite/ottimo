import type { AuditCategory } from '../audit-engine'
import { transitionLifecycle, type LifecycleState } from './account-lifecycle'
import type { AuditJob, ServerStorageAdapter, TenantPrincipal } from './persistence'
import { TenantRepository } from './persistence'

export const auditCategories: AuditCategory[] = ['performance', 'accessibility', 'seo', 'technical']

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

export function createAuditRepository(adapter: ServerStorageAdapter): TenantRepository {
  return new TenantRepository(adapter)
}
