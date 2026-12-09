import { STORAGE_SCHEMA_VERSION, type ServerStorageAdapter } from './persistence'

/**
 * Metering caps (M6, issue #348): agreed with Adrian 2026-12-09.
 *
 * - 10 audits per month per workspace (completed, non-partial audits only —
 *   the M4 rule: a partial run is not a delivered audit, and retrying one
 *   must not be charged as a second audit).
 * - 1 website per workspace. The free tier is one site: the differentiator
 *   between tiers is the expert hands-on work, not the website count
 *   (Adrian, 2026-12-09 13:53). Enforced in websites-add and in
 *   audit-start's bare-URL path, which auto-creates a website record.
 * - 10 pages per audit is already the engine cap (audit-site-background
 *   passes maxPages: 10 to runSiteAudit; clampAuditLimits enforces it) —
 *   verified, not re-implemented here.
 *
 * There is no billing here: M6 is caps only. Plans, checkout and Stripe
 * are M5, a separate item.
 *
 * Monthly usage is one durable record per tenant per calendar month
 * (UTC): `tenant/<tenantId>/usage/<YYYY-MM>`, holding the ids of the
 * completed, non-partial audits counted in that month. The count is the
 * length of that list, so recording is idempotent on the audit id — a
 * retried worker invocation can never double-count, and a partial audit
 * never lands in the list at all. The record lives in the same durable
 * tenant store as audits and jobs (no new SQL migration, no new secrets),
 * so it survives across function instances — the per-IP sliding-window
 * limiter in audit-start is only a burst guard on top of this.
 */

export const FREE_TIER_LIMITS = {
  auditsPerMonth: 10,
  maxWebsitesPerWorkspace: 1,
  maxPagesPerAudit: 10,
} as const

/**
 * The caps live in FREE_TIER_LIMITS — one definition — so M5
 * (billing/entitlements) can raise them per plan later instead of the
 * numbers being hard-coded in several places. Enforcement reads these
 * derived constants; nothing else in the codebase should hard-code a cap.
 *
 * maxPagesPerAudit is the free tier's page allowance as stated here; the
 * engine enforces the same 10 today from audit-safety.ts
 * (DEFAULT_AUDIT_SAFETY_LIMITS.maxPages / clampAuditLimits, verified by
 * the M6 agent) — M5 can unify the two when it introduces entitlements.
 */
export const AUDITS_PER_MONTH = FREE_TIER_LIMITS.auditsPerMonth
export const MAX_WEBSITES_PER_WORKSPACE = FREE_TIER_LIMITS.maxWebsitesPerWorkspace
export const MAX_PAGES_PER_AUDIT = FREE_TIER_LIMITS.maxPagesPerAudit

export interface MonthlyUsage {
  month: string
  auditIds: string[]
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

/** Calendar month of a date, UTC, as `YYYY-MM`. */
export function monthKey(date: Date): string {
  const at = Number.isFinite(date.getTime()) ? date : new Date()
  return `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, '0')}`
}

export function usageKey(tenantId: string, month: string): string {
  return `tenant/${tenantId}/usage/${month}`
}

/** "1 February" — the day the monthly allowance renews after `now`. */
export function nextMonthResetLabel(now = new Date()): string {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
  return `1 ${MONTH_NAMES[next.getUTCMonth()]}`
}

/** Whole seconds from `now` until the allowance renews (1st of next month, UTC). */
export function secondsUntilNextMonth(now = new Date()): number {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
  return Math.max(1, Math.ceil((next.getTime() - now.getTime()) / 1000))
}

export function monthlyLimitMessage(now = new Date()): string {
  return `You've used all ${AUDITS_PER_MONTH} audits for this month. Your allowance renews on ${nextMonthResetLabel(now)}.`
}

function websiteWord(count: number): string {
  return count === 1 ? 'website' : 'websites'
}

export function websiteLimitMessage(): string {
  const cap = MAX_WEBSITES_PER_WORKSPACE
  return `You can add up to ${cap} ${websiteWord(cap)} per workspace. This workspace already has ${cap} ${websiteWord(cap)}.`
}

async function readUsage(
  adapter: ServerStorageAdapter,
  tenantId: string,
  month: string,
): Promise<MonthlyUsage | undefined> {
  const envelope = await adapter.read<MonthlyUsage>(usageKey(tenantId, month))
  if (!envelope || envelope.tenantId !== tenantId) return undefined
  const data = envelope.data
  if (!data || typeof data !== 'object' || !Array.isArray(data.auditIds)) return undefined
  return data
}

/** Completed, non-partial audits counted for this tenant in the current month. */
export async function getMonthlyAuditCount(
  adapter: ServerStorageAdapter,
  tenantId: string,
  now = new Date(),
): Promise<number> {
  if (!tenantId) return 0
  const usage = await readUsage(adapter, tenantId, monthKey(now))
  return usage?.auditIds.length ?? 0
}

/**
 * Count a completed audit against the month it started in — unless it is
 * partial, in which case it is not a delivered audit and never counts
 * (M4 rule). Recording is idempotent on the audit id: calling this twice
 * for the same audit counts it once, so a retried worker invocation can
 * never double-count. Returns whether this call counted the audit and
 * the month's count afterwards.
 */
export async function recordCompletedAudit(
  adapter: ServerStorageAdapter,
  tenantId: string,
  audit: { id: string; partial?: boolean },
  startedAt: Date,
  now = new Date(),
): Promise<{ counted: boolean; count: number }> {
  if (!tenantId || !audit?.id) throw new Error('INVALID_USAGE')
  const month = monthKey(startedAt)
  const current = await readUsage(adapter, tenantId, month)
  const auditIds = current?.auditIds ?? []
  if (audit.partial === true) return { counted: false, count: auditIds.length }
  if (auditIds.includes(audit.id)) return { counted: false, count: auditIds.length }
  const next: MonthlyUsage = { month, auditIds: [...auditIds, audit.id] }
  await adapter.write(usageKey(tenantId, month), {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    tenantId,
    updatedAt: now.toISOString(),
    data: next,
  })
  return { counted: true, count: next.auditIds.length }
}
