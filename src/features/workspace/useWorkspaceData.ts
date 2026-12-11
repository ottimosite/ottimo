import { useEffect, useState } from 'react'
import { ServerAuditProvider } from '../../services/server-audit'
import { localRepository } from '../../services/local-repository'
import type { AuditJob } from '../../services/persistence'
import type { Audit, Website } from '../../types/domain'

export interface WorkspaceData {
  audits: Audit[]
  websites: Website[]
  /** Jobs the user can still come back to — running, queued, or the latest failed per website. */
  activeJobs: AuditJob[]
  loading: boolean
  error: string
}

/**
 * The server is the source of truth for workspace data. AuditList,
 * Websites and AuditOverview already load through ServerAuditProvider;
 * this hook is the same pattern shared by the remaining workspace pages
 * (dashboard, categories, website detail, insights, reports, history,
 * recommendations), so no page renders local demo data in production.
 *
 * In e2e and unit-test builds there is no server session, so the hook
 * reads the deterministic local repository instead — the same fallback
 * AuditOverview uses. Production builds never take that path.
 */
// Concurrent mounts (app shell + page) share one in-flight request;
// the cache clears on settle so later navigation still refetches fresh.
let inFlight: ReturnType<ServerAuditProvider['listAudits']> | null = null
function listAuditsShared() {
  inFlight ??= new ServerAuditProvider().listAudits().finally(() => { inFlight = null })
  return inFlight
}

export function useWorkspaceData(enabled = true): WorkspaceData {
  const demoMode = import.meta.env.MODE === 'e2e' || import.meta.env.MODE === 'test'
  const [audits, setAudits] = useState<Audit[]>(() => (demoMode ? localRepository.audits() : []))
  const [websites, setWebsites] = useState<Website[]>(() => (demoMode ? localRepository.websites() : []))
  // No server session in e2e/test builds, so there is no live job to
  // surface — the demo repository has no jobs at all.
  const [activeJobs, setActiveJobs] = useState<AuditJob[]>([])
  const [loading, setLoading] = useState(enabled && !demoMode)
  const [error, setError] = useState('')

  useEffect(() => {
    if (demoMode || !enabled) return
    let cancelled = false
    void listAuditsShared()
      .then(result => {
        if (cancelled) return
        setAudits(result.audits)
        setWebsites(result.websites)
        setActiveJobs(result.activeJobs ?? [])
        setLoading(false)
      })
      .catch(cause => {
        if (cancelled) return
        setError(cause instanceof Error ? cause.message : 'The workspace could not be loaded.')
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [demoMode, enabled])

  return { audits, websites, activeJobs, loading, error }
}
