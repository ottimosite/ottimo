import { useEffect, useState } from 'react'
import { ServerAuditProvider } from '../../services/server-audit'
import { localRepository } from '../../services/local-repository'
import type { Audit, Website } from '../../types/domain'

export interface WorkspaceData {
  audits: Audit[]
  websites: Website[]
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
export function useWorkspaceData(): WorkspaceData {
  const demoMode = import.meta.env.MODE === 'e2e' || import.meta.env.MODE === 'test'
  const [audits, setAudits] = useState<Audit[]>(() => (demoMode ? localRepository.audits() : []))
  const [websites, setWebsites] = useState<Website[]>(() => (demoMode ? localRepository.websites() : []))
  const [loading, setLoading] = useState(!demoMode)
  const [error, setError] = useState('')

  useEffect(() => {
    if (demoMode) return
    let cancelled = false
    void new ServerAuditProvider().listAudits()
      .then(result => {
        if (cancelled) return
        setAudits(result.audits)
        setWebsites(result.websites)
        setLoading(false)
      })
      .catch(cause => {
        if (cancelled) return
        setError(cause instanceof Error ? cause.message : 'The workspace could not be loaded.')
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [demoMode])

  return { audits, websites, loading, error }
}
