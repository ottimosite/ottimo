import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { categoryLabels } from '../../data/mock'
import { ServerAuditProvider, AuthenticationRequiredError } from '../../services/server-audit'
import { saveReturnTo } from '../auth/return-to'
import { describeAuditError } from '../../services/audit-jobs'
import { localRepository } from '../../services/local-repository'
import type { AuditJob } from '../../services/persistence'
import type { Audit, Category, Severity, Status } from '../../types/domain'
import { Badge, Button, Card, PageHeading, Progress } from '../../components/ui'
import { formatDate, formatDateTime, pluralise } from '../../lib/format'
import { resourceDetail, truncateEvidenceDetails } from '../../lib/audit-display'
import { isValidUrl, normaliseUrl, canonicaliseUrl } from '../../lib/validation'
import { compareAudits } from '../../audit-engine/audit-comparison'
import { verifyActions } from '../../audit-engine/verification'
import type { AuditProgress } from '../../audit-engine/types'

const jobStateLabel = (state: AuditJob['state']) =>
  state === 'audit_queued' ? 'Queued' : state === 'audit_running' ? 'Running' : 'Failed'

/**
 * A running or queued job with no progress for over an hour (Adrian,
 * 2026-12-10). The worker writes progress with a fresh updatedAt on
 * every progress write, so a stale updatedAt means the worker has not
 * reported in over an hour — the run "looks stuck". This is a display
 * rule only; the terminal-state mechanism is a January item.
 */
const STALE_JOB_MS = 60 * 60 * 1000
const isJobStale = (job: AuditJob) => {
  if (job.state !== 'audit_running' && job.state !== 'audit_queued') return false
  const updatedAt = Date.parse(job.updatedAt ?? '')
  return Number.isFinite(updatedAt) && Date.now() - updatedAt > STALE_JOB_MS
}

/**
 * The jobs a user can still come back to — queued, running, or the latest
 * failed per website — rendered the same way on Audits, the dashboard and
 * History. Each row links back to the run page, which reattaches to the
 * live job (audit-start is idempotent) or retries a failed one, so the
 * run page's "you don't need to keep this page open" is no longer a
 * dead end: the job is listed here until it resolves.
 */
export function ActiveAuditJobs({ jobs, websites }: { jobs: AuditJob[]; websites: Array<{ id: string; name: string; url: string }> }) {
  if (!jobs.length) return null
  return <Card>
    <div className="section-head"><div><span className="eyebrow">In progress</span><h2>Audits in progress</h2></div><span className="muted">{jobs.length} open</span></div>
    <div className="audit-list">
      {jobs.map(job => {
        const website = websites.find(item => item.id === job.websiteId)
        const progress = job.progress
        const stale = isJobStale(job)
        return <Link className="audit-item" key={job.id} to={`/app/audits/new?website=${encodeURIComponent(job.websiteId)}`}>
          <span className="audit-score" aria-hidden="true">{job.state === 'audit_failed_retryable' ? '!' : '↻'}</span>
          <span><strong>{website?.name ?? website?.url ?? job.websiteId}</strong><small>
            {stale ? 'Looks stuck' : jobStateLabel(job.state)} · started {formatDateTime(job.createdAt)}
            {progress ? ` · ${progress.currentStep === 'discovering' ? 'Discovering pages' : 'Measuring pages'} — ${progress.pagesTotal ? `${progress.pagesMeasured} of ${progress.pagesTotal} pages measured` : `${progress.pagesMeasured} page${progress.pagesMeasured === 1 ? '' : 's'} measured so far`}` : ''}
            {job.error ? ` · ${describeAuditError(job.error.message)}` : ''}
            {stale ? ' · No progress for over an hour — the worker may have stopped.' : ''}
          </small></span>
          <span>{stale ? 'Run the audit again →' : job.state === 'audit_failed_retryable' ? 'Retry →' : 'View run →'}</span>
        </Link>
      })}
    </div>
  </Card>
}

export function AuditList() {
  const location = useLocation()
  const websiteId = new URLSearchParams(location.search).get('website')
  const [audits, setAudits] = useState<Audit[]>([])
  const [websites, setWebsites] = useState<Array<{ id: string; name: string; url: string }>>([])
  const [activeJobs, setActiveJobs] = useState<AuditJob[]>([])
  const [error, setError] = useState('')
  // The empty state must not render until the fetch has finished — the
  // list starts empty, so "no audits yet" flashed on every load.
  const [loading, setLoading] = useState(true)
  const e2eMode = import.meta.env.MODE === 'e2e'

  useEffect(() => {
    let cancelled = false
    let interval: ReturnType<typeof setInterval> | undefined
    if (e2eMode) {
      setAudits(localRepository.audits())
      setWebsites(localRepository.websites())
      setLoading(false)
      return () => { cancelled = true }
    }

    const load = async () => {
      try {
        const result = await new ServerAuditProvider().listAudits()
        if (cancelled) return
        setAudits(result.audits)
        setWebsites(result.websites)
        setLoading(false)
        const jobs = result.activeJobs ?? []
        setActiveJobs(jobs)
        // Live progress while a job is in flight: re-fetch every 5 s
        // until no job is left open, then stop polling.
        if (jobs.length > 0 && !interval) {
          interval = setInterval(() => { void load() }, 5000)
        } else if (jobs.length === 0 && interval) {
          clearInterval(interval)
          interval = undefined
        }
      } catch (cause) {
        if (!cancelled) {
          setLoading(false)
          setError(cause instanceof Error ? cause.message : 'The audits could not be loaded.')
        }
      }
    }
    void load()
    return () => { cancelled = true; if (interval) clearInterval(interval) }
  }, [e2eMode])

  const visibleAudits = websiteId ? audits.filter(audit => audit.websiteId === websiteId) : audits
  const visibleJobs = websiteId ? activeJobs.filter(job => job.websiteId === websiteId) : activeJobs

  return <div className="stack">
    <PageHeading eyebrow="Audits" title="Turn a URL into a clear action plan." description="Run the live audit engine against the rendered website and turn its evidence into an action plan." action={<Link className="btn btn-primary" to="/app/audits/new">New audit</Link>} />
    {visibleJobs.length ? <ActiveAuditJobs jobs={visibleJobs} websites={websites} /> : null}
    <Card>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {loading ? <p className="muted">Loading your audits…</p> : <div className="audit-list">
        {visibleAudits.map(audit => <Link className="audit-item" key={audit.id} to={`/app/audits/${audit.id}`}>
          <span className="audit-score">{audit.score ?? "—"}</span>
          <span><strong>{websites.find(item => item.id === audit.websiteId)?.name ?? audit.url}</strong><small>{formatDate(audit.createdAt)} · {audit.issues.filter(issue => issue.status !== 'resolved').length} open issues</small></span>
          <span>→</span>
        </Link>)}
        {!error && !visibleAudits.length && !visibleJobs.length ? <div><strong>No audits yet</strong><p className="muted">You have not run an audit yet. Run your first audit and it will appear here.</p><Link className="btn btn-primary" to="/app/audits/new">Run your first audit</Link></div> : null}
        {!error && !visibleAudits.length && visibleJobs.length ? <p className="muted">Your first report will appear here when the audit finishes.</p> : null}
      </div>}
    </Card>
  </div>
}

/**
 * How long the run page polls audit-status before surfacing a stalled
 * job instead of spinning forever. A healthy audit finishes in well
 * under 10 minutes even with a cold start; the same bound is the
 * server-side stale-job threshold, so by the time the client times out
 * the job has been marked failed and the next submit queues a fresh one.
 */
export const AUDIT_POLL_TIMEOUT_MS = 10 * 60 * 1000

/**
 * What the run page can offer for this failure. Only some failures are
 * worth retrying: retrying a website that is not in the workspace, or a
 * monthly allowance that is already used up, loops the same failure.
 * The classification reads the plain-language message (the same approach
 * describeAuditError uses) and falls back to retryable, so an unknown
 * failure is never hidden behind a wrong explanation.
 */
type AuditErrorKind = 'retryable' | 'not-retryable' | 'timeout' | 'limit'

function classifyAuditError(message: string, pollTimedOut: boolean): AuditErrorKind {
  if (pollTimedOut) return 'timeout'
  // Monthly allowance (M6): "You've used all 10 audits for this month. ..."
  if (/used all \d+ audits for this month/i.test(message)) return 'limit'
  if (message === 'The requested website is not part of your workspace.') return 'not-retryable'
  return 'retryable'
}

export function NewAudit() {
  const location = useLocation()
  const search = new URLSearchParams(location.search)
  const requestedWebsiteId = search.get('website') ?? ''
  const requestedAuditId = search.get('audit') ?? ''
  const requestedUrl = normaliseUrl(search.get('url') ?? '')
  // Memoised on the raw query string: rebuilding this array on every
  // render changed the effect dependency below, so the effect's cleanup
  // cancelled the run (and its status poll) as soon as setStatus
  // re-rendered — the page then sat on "Queued" forever with no polling
  // and no error, which is exactly the 21:05 retest symptom.
  const categoriesParam = search.get('categories') ?? ''
  const categories = useMemo(() => categoriesParam.split(',').filter(Boolean), [categoriesParam])
  const [url, setUrl] = useState(requestedUrl)
  const [status, setStatus] = useState<'loading' | 'queued' | 'running' | 'complete' | 'error'>('loading')
  const [error, setError] = useState('')
  // What the error view can offer for this failure (see classifyAuditError).
  const [errorKind, setErrorKind] = useState<AuditErrorKind | null>(null)
  // Re-running the audit in place after a retryable failure, without a
  // full page reload: bumping this re-runs the effect below.
  const [attempt, setAttempt] = useState(0)
  // Real progress from the worker, carried by the audit-status poll:
  // pages measured so far, and the total once discovery has built the
  // page queue. Nothing here is estimated — no progress, no bar.
  const [progress, setProgress] = useState<AuditProgress | undefined>(undefined)
  const navigate = useNavigate()
  const startedRef = useRef(false)

  // Under `npm run dev` the audit runs in-process on this machine, so it
  // dies with the dev server (Ctrl+C) or a sleeping laptop — unlike
  // production, where the background worker keeps going. The run page says
  // so locally instead of promising the audit keeps running. The flag is
  // set by scripts/dev-local.mjs for the Vite child only, so builds and
  // tests keep the production copy.
  const isLocalDev = import.meta.env.VITE_LOCAL_AUDIT === 'true'

  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let resolveWait: (() => void) | undefined

    const wait = (milliseconds: number) => new Promise<void>(resolve => {
      resolveWait = resolve
      timer = setTimeout(() => { resolveWait = undefined; resolve() }, milliseconds)
    })

    const run = async () => {
      let pollTimedOut = false
      try {
        const provider = new ServerAuditProvider()
        const { audits, websites } = await provider.listAudits()
        const matchedAudit = requestedAuditId ? audits.find(item => item.id === requestedAuditId) : undefined
        const targetUrl = requestedAuditId && !requestedUrl ? matchedAudit?.url ?? '' : requestedUrl
        const website = requestedWebsiteId
          ? websites.find(item => item.id === requestedWebsiteId)
          : websites.find(item => canonicaliseUrl(item.url) === canonicaliseUrl(targetUrl))

        if (!website && (requestedWebsiteId || !targetUrl)) {
          throw new Error('The requested website is not part of your workspace.')
        }

        const displayUrl = website?.url ?? targetUrl
        if (!cancelled) {
          setUrl(displayUrl)
          setStatus('queued')
        }

        // A URL with no matching website record is created for this
        // workspace when the audit starts, so auditing a website that is
        // not in the workspace yet works instead of failing the check.
        const job = website
          ? await provider.startAudit(website.id, categories)
          : await provider.startAuditForUrl(targetUrl, categories)
        const pollStartedAt = Date.now()
        let current = await provider.getAuditStatus(job.jobId)
        if (!cancelled) setProgress(current.progress)
        while (!cancelled && current.state !== 'audit_ready' && current.state !== 'audit_failed_retryable') {
          setStatus(current.state === 'audit_running' ? 'running' : 'queued')
          await wait(2000)
          if (Date.now() - pollStartedAt > AUDIT_POLL_TIMEOUT_MS) {
            pollTimedOut = true
            throw new Error('Your website is already saved — check Audits later to see whether it finished.')
          }
          current = await provider.getAuditStatus(job.jobId)
          if (!cancelled) setProgress(current.progress)
        }

        if (cancelled) return
        if (current.state === 'audit_failed_retryable') {
          // Mapped to plain language once, in the catch below.
          throw new Error(current.error?.message ?? 'The audit could not be completed.')
        }

        const audit = await provider.getAudit(current.auditId ?? job.jobId)
        setStatus('complete')
        navigate('/app/audits/' + audit.id, { replace: true })
      } catch (cause) {
        if (!cancelled) {
          if (cause instanceof AuthenticationRequiredError) {
            // The session died, not the audit. Route to sign-in with the
            // run page stored as the return-to: audit-start is idempotent
            // (PR #334), so coming back reattaches to the same job instead
            // of queueing a duplicate. Never show an audit-failure screen
            // for a dead session (issue #345, M10).
            saveReturnTo(location.pathname + location.search)
            navigate('/signin?expired=1', { replace: true })
            return
          }
          setStatus('error')
          const raw = cause instanceof Error ? cause.message : 'Ottimo could not complete the audit.'
          // Plain language for every failure point, not just the failed
          // job: describeAuditError maps known raw messages and passes
          // unknown ones through unchanged.
          setError(describeAuditError(raw))
          setErrorKind(classifyAuditError(raw, pollTimedOut))
        }
      }
    }

    void run()
    return () => {
      cancelled = true
      // StrictMode double-invokes this effect in dev: the first mount's
      // run is cancelled above, so the guard must be released or the
      // remount returns early and nothing ever polls again — the run page
      // then sits on the scanning screen after the audit finishes.
      // Re-running is safe: audit-start is idempotent (PR #334), so the
      // remount reattaches to the same job instead of queueing a
      // duplicate.
      startedRef.current = false
      if (timer) clearTimeout(timer)
      // A wait cut short by cleanup must resolve instead of hanging
      // forever: the cancelled run would otherwise never finish.
      resolveWait?.()
    }
  }, [attempt, categories, navigate, requestedAuditId, requestedUrl, requestedWebsiteId])

  // Retry a retryable failure in place: reset the run guard and re-run
  // the effect above, without a full page reload.
  const retryAudit = () => {
    startedRef.current = false
    setError('')
    setErrorKind(null)
    setProgress(undefined)
    setStatus('loading')
    setAttempt(attempt + 1)
  }

  return <div className="audit-loading">
    <div className="audit-loading-copy">
      <span className="eyebrow">Ottimo audit</span>
      <h1>{status === 'error' ? (errorKind === 'timeout' ? 'The audit is taking longer than expected.' : errorKind === 'limit' ? 'You’ve used this month’s audits.' : 'We could not complete the audit.') : status === 'complete' ? 'Your report is ready.' : 'Your report is being built.'}</h1>
      <p>{status === 'error' ? (errorKind === 'timeout' ? <>It may still be running — you don’t need to keep this page open. Your audit stays listed in <Link to="/app/audits">Audits</Link> until it finishes.</> : errorKind === 'limit' ? 'Your free allowance is used up for this month. Upgrade for more audits, or wait until it renews.' : errorKind === 'not-retryable' ? 'This website isn’t part of your workspace yet. Add it first, then run the audit.' : 'Something went wrong while running the audit. You can try again without starting over.') : isLocalDev ? <>We are rendering the site, collecting evidence and turning it into a useful report. You don&rsquo;t need to keep this page open, but keep this terminal running — the audit runs on this machine and stops if local dev stops or the laptop sleeps. Your audit stays listed in <Link to="/app/audits">Audits</Link> until it finishes.</> : <>We are rendering the site, collecting evidence and turning it into a useful report. You don&rsquo;t need to keep this page open — your audit keeps running and stays listed in <Link to="/app/audits">Audits</Link> until it finishes.</>}</p>
    </div>
    <Card className="audit-loading-card">
      <div className="audit-loading-site">
        <span className="onboarding-site-mark" aria-hidden="true">↗</span>
        <div><small>{status === 'queued' ? 'Queued' : status === 'running' ? 'Analysing' : 'Website'}</small><strong>{url || 'Your saved website'}</strong></div>
      </div>
      {error ? <div className="audit-loading-error" role="alert"><p>{error}</p>
        {errorKind === 'timeout'
          ? <Link className="btn btn-primary" to="/app/audits">View Audits</Link>
          : errorKind === 'limit'
            ? <Link className="btn btn-primary" to="/pricing">See plans</Link>
            : errorKind === 'not-retryable'
              ? <Link className="btn btn-primary" to="/app/websites">Go to Websites</Link>
              : <Button onClick={retryAudit}>Try again</Button>}
        <p className="muted">Still stuck? <Link to="/contact">Contact us</Link> and we’ll take a look.</p>
      </div> : <>
        <div className="audit-loading-steps" aria-live="polite">
          <div className={status === 'queued' ? 'audit-loading-step current' : 'audit-loading-step active'}><span>01</span><div><strong>Queueing your audit</strong><small>Checking the saved website and workspace access.</small></div><i aria-hidden="true">{status === 'queued' ? '◌' : '✓'}</i></div>
          <div className={status === 'running' ? 'audit-loading-step current' : status === 'complete' ? 'audit-loading-step active' : 'audit-loading-step'}><span>02</span><div><strong>Collecting evidence</strong><small>Rendering the site and analysing available pages.</small></div><i aria-hidden="true">{status === 'running' ? '◌' : status === 'complete' ? '✓' : '○'}</i></div>
          <div className={status === 'complete' ? 'audit-loading-step active' : 'audit-loading-step'}><span>03</span><div><strong>Building your report</strong><small>Turning observations into findings and recommendations.</small></div><i aria-hidden="true">{status === 'complete' ? '✓' : '○'}</i></div>
        </div>
        {status === 'running' && progress ? <div className="audit-loading-progress" aria-live="polite">
          <div><strong>{progress.currentStep === 'discovering' ? 'Discovering pages' : 'Measuring pages'}</strong><small>{progress.pagesTotal ? `${progress.pagesMeasured} of ${progress.pagesTotal} pages measured` : `${progress.pagesMeasured} page${progress.pagesMeasured === 1 ? '' : 's'} measured so far`}</small></div>
          {progress.pagesTotal ? <Progress value={Math.round(progress.pagesMeasured / progress.pagesTotal * 100)} label="Audit progress" /> : null}
        </div> : null}
      </>}
    </Card>
  </div>
}

export function IssueTable({ issues }: { issues: Audit['issues'] }) {
  const [search, setSearch] = useState('')
  const [severity, setSeverity] = useState('all')
  const [status, setStatus] = useState('all')
  const shown = useMemo(
    () => issues
      .filter(issue => (severity === 'all' || issue.severity === severity) && (status === 'all' || issue.status === status) && `${issue.title} ${issue.summary} ${(issue.affectedResources ?? []).join(' ')}`.toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => b.priority - a.priority),
    [issues, search, severity, status],
  )

  return <>
    <div className="filters">
      <input aria-label="Search issues" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search issues..." />
      <select aria-label="Filter severity" value={severity} onChange={event => setSeverity(event.target.value as Severity | 'all')}><option value="all">All severity</option><option>critical</option><option>high</option><option>medium</option><option>low</option></select>
      <select aria-label="Filter status" value={status} onChange={event => setStatus(event.target.value as Status | 'all')}><option value="all">All status</option><option value="open">open</option><option value="in_progress">in progress</option><option value="resolved">resolved</option></select>
    </div>
    <div className="issue-list">
      {shown.map(issue => {
        const evidence = issue.evidence
        const detail = resourceDetail(issue.affectedResources)
        const affectedPageCount = issue.affectedPages?.length ?? 0
        const evidenceDetails = evidence?.details
        const severityMeaning = issue.severity === 'critical'
          ? 'A failure with a potentially severe effect on access, functionality or discoverability.'
          : issue.severity === 'high'
            ? 'A significant issue that can materially affect users or website quality.'
            : issue.severity === 'medium'
              ? 'A meaningful issue worth addressing, but generally with less immediate impact.'
              : 'A lower-impact issue or improvement opportunity.'
        const confidenceMeaning = issue.confidence === 'high'
          ? 'Strong evidence supports this finding.'
          : issue.confidence === 'medium'
            ? 'The evidence supports the finding, with some uncertainty.'
            : issue.confidence === 'low'
              ? 'Treat this as a signal that needs validation.'
              : 'Confidence has not been assigned.'
        return <article className="issue issue-explained" key={issue.id}>
          <div className="issue-top">
            <div><Badge tone={issue.severity}>{issue.severity}</Badge> <span className="muted">{categoryLabels[issue.category as Category]}</span><h3>{issue.title}</h3></div>
            <div className="issue-priority"><strong>Priority {issue.priority}</strong><small>higher means more urgent to investigate</small></div>
          </div>
          {(detail || affectedPageCount > 0) && <p className="muted">{detail}{detail && affectedPageCount > 0 ? ' · ' : ''}{affectedPageCount > 0 ? `${affectedPageCount} affected ${pluralise(affectedPageCount, 'page')}` : ''}</p>}
          <div className="issue-explanation">
            <div><small>What we found</small><p>{issue.summary}</p></div>
            <div><small>Why it matters</small><p>{issue.impact}</p></div>
            <div><small>What to do</small><p>{issue.solution}</p></div>
            <div><small>How serious is it?</small><p>{severityMeaning}</p></div>
          </div>
          {issue.criterion && <p className="criterion"><strong>Standard:</strong> {issue.criterion}</p>}
          <div className="issue-evidence">
            <div><small>Evidence</small>{evidenceDetails && evidenceDetails.length > 600
              ? <details><summary>{truncateEvidenceDetails(evidenceDetails)} Show full detail</summary><p>{evidenceDetails}</p></details>
              : <p>{evidenceDetails ?? 'The audit recorded a finding, but no additional evidence detail is available.'}</p>}</div>
            <div><small>Source</small><p>{evidence?.source ?? 'Not specified'} · {evidence?.status ?? 'unavailable'}</p></div>
            <div><small>Confidence</small><p>{confidenceMeaning}</p></div>
          </div>
          <div className="issue-foot"><span>{issue.effort} effort</span><Badge tone={issue.status}>{issue.status.replace('_', ' ')}</Badge>{issue.standards?.map(standard => <span className="standard-tag" key={standard}>{standard}</span>)}</div>
        </article>
      })}
      {!shown.length && <div className="empty-state"><strong>No findings match those filters.</strong><p>Try clearing the search or choosing a different severity or status.</p></div>}
    </div>
  </>
}
