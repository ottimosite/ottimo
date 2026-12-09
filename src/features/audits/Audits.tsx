import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { categoryLabels } from '../../data/mock'
import { ServerAuditProvider, AuthenticationRequiredError } from '../../services/server-audit'
import { saveReturnTo } from '../auth/return-to'
import { describeAuditError } from '../../services/audit-jobs'
import { localRepository } from '../../services/local-repository'
import type { AuditJob } from '../../services/persistence'
import type { Audit, Category, Severity, Status } from '../../types/domain'
import { Badge, Button, Card, PageHeading, Progress } from '../../components/ui'
import { formatDate, formatDateTime } from '../../lib/format'
import { isValidUrl, normaliseUrl, canonicaliseUrl } from '../../lib/validation'
import { compareAudits } from '../../audit-engine/audit-comparison'
import { verifyActions } from '../../audit-engine/verification'
import type { AuditProgress } from '../../audit-engine/types'

const jobStateLabel = (state: AuditJob['state']) =>
  state === 'audit_queued' ? 'Queued' : state === 'audit_running' ? 'Running' : 'Failed'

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
        return <Link className="audit-item" key={job.id} to={`/app/audits/new?website=${encodeURIComponent(job.websiteId)}`}>
          <span className="audit-score" aria-hidden="true">{job.state === 'audit_failed_retryable' ? '!' : '↻'}</span>
          <span><strong>{website?.name ?? website?.url ?? job.websiteId}</strong><small>
            {jobStateLabel(job.state)} · started {formatDateTime(job.createdAt)}
            {progress ? ` · ${progress.currentStep === 'discovering' ? 'Discovering pages' : 'Measuring pages'} — ${progress.pagesTotal ? `${progress.pagesMeasured} of ${progress.pagesTotal} pages measured` : `${progress.pagesMeasured} page${progress.pagesMeasured === 1 ? '' : 's'} measured so far`}` : ''}
            {job.error ? ` · ${describeAuditError(job.error.message)}` : ''}
          </small></span>
          <span>{job.state === 'audit_failed_retryable' ? 'Retry →' : 'View run →'}</span>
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
  const e2eMode = import.meta.env.MODE === 'e2e'

  useEffect(() => {
    let cancelled = false
    let interval: ReturnType<typeof setInterval> | undefined
    if (e2eMode) {
      setAudits(localRepository.audits())
      setWebsites(localRepository.websites())
      return () => { cancelled = true }
    }

    const load = async () => {
      try {
        const result = await new ServerAuditProvider().listAudits()
        if (cancelled) return
        setAudits(result.audits)
        setWebsites(result.websites)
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
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'The audits could not be loaded.')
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
      <div className="audit-list">
        {visibleAudits.map(audit => <Link className="audit-item" key={audit.id} to={`/app/audits/${audit.id}`}>
          <span className="audit-score">{audit.score ?? "—"}</span>
          <span><strong>{websites.find(item => item.id === audit.websiteId)?.name ?? audit.url}</strong><small>{formatDate(audit.createdAt)} · {audit.issues.filter(issue => issue.status !== 'resolved').length} open issues</small></span>
          <span>→</span>
        </Link>)}
        {!error && !visibleAudits.length && !visibleJobs.length ? <p className="muted">No released audits are available yet. Start a new audit to create the first report.</p> : null}
        {!error && !visibleAudits.length && visibleJobs.length ? <p className="muted">Your first report will appear here when the audit finishes.</p> : null}
      </div>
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
  // Real progress from the worker, carried by the audit-status poll:
  // pages measured so far, and the total once discovery has built the
  // page queue. Nothing here is estimated — no progress, no bar.
  const [progress, setProgress] = useState<AuditProgress | undefined>(undefined)
  const navigate = useNavigate()
  const startedRef = useRef(false)

  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const wait = (milliseconds: number) => new Promise<void>(resolve => {
      timer = setTimeout(resolve, milliseconds)
    })

    const run = async () => {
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
            throw new Error('The audit is taking longer than expected. It may still be running — try again in a few minutes; your website is already saved.')
          }
          current = await provider.getAuditStatus(job.jobId)
          if (!cancelled) setProgress(current.progress)
        }

        if (cancelled) return
        if (current.state === 'audit_failed_retryable') {
          throw new Error(describeAuditError(current.error?.message))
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
          setError(cause instanceof Error ? cause.message : 'Ottimo could not complete the audit.')
        }
      }
    }

    void run()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [categories, navigate, requestedAuditId, requestedUrl, requestedWebsiteId])

  return <div className="audit-loading">
    <div className="audit-loading-copy">
      <span className="eyebrow">Ottimo audit</span>
      <h1>{status === 'error' ? 'We could not complete the audit.' : status === 'complete' ? 'Your report is ready.' : 'Your report is being built.'}</h1>
      <p>{status === 'error' ? 'The audit service returned an error. You can retry without starting the onboarding process again.' : <>We are rendering the site, collecting evidence and turning it into a useful report. You don&rsquo;t need to keep this page open — your audit keeps running and stays listed in <Link to="/app/audits">Audits</Link> until it finishes.</>}</p>
    </div>
    <Card className="audit-loading-card">
      <div className="audit-loading-site">
        <span className="onboarding-site-mark" aria-hidden="true">↗</span>
        <div><small>{status === 'queued' ? 'Queued' : status === 'running' ? 'Analysing' : 'Website'}</small><strong>{url || 'Your saved website'}</strong></div>
      </div>
      {error ? <div className="audit-loading-error" role="alert"><p>{error}</p><Button onClick={() => window.location.reload()}>Try again</Button></div> : <>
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

export function AuditDetail() { const { id } = useParams(); const audit = id ? localRepository.findAudit(id) : undefined; if (!audit) return <Card><h1>Audit not found</h1><Link to="/app/audits">Back to audits</Link></Card>; return <div className="stack"><PageHeading eyebrow="Audit result" title={audit.url} description={`${formatDate(audit.createdAt)} · completed in ${audit.durationMs}ms`} action={<div className="result-score"><strong>{audit.score ?? "—"}</strong><span>{audit.score === undefined ? "not measured" : "/ 100"}</span></div>} /><div className="grid-3">{audit.scores.map(score => <Card key={score.category}><span className="muted">{categoryLabels[score.category]}</span><div className="mini-score"><strong>{score.score ?? "—"}</strong>{score.score === undefined ? <small>Not measured</small> : <Progress value={score.score} />}</div></Card>)}</div><Card><div className="section-head"><div><span className="eyebrow">Findings</span><h2>What needs attention</h2></div><span className="muted">{audit.issues.length} findings</span></div><IssueTable issues={audit.issues} /></Card></div> }

export function IssueTable({ issues }: { issues: Audit['issues'] }) {
  const [search, setSearch] = useState('')
  const [severity, setSeverity] = useState('all')
  const [status, setStatus] = useState('all')
  const shown = useMemo(
    () => issues
      .filter(issue => (severity === 'all' || issue.severity === severity) && (status === 'all' || issue.status === status) && `${issue.title} ${issue.summary}`.toLowerCase().includes(search.toLowerCase()))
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
          <div className="issue-explanation">
            <div><small>What we found</small><p>{issue.summary}</p></div>
            <div><small>Why it matters</small><p>{issue.impact}</p></div>
            <div><small>What to do</small><p>{issue.solution}</p></div>
            <div><small>How serious is it?</small><p>{severityMeaning}</p></div>
          </div>
          {issue.criterion && <p className="criterion"><strong>Standard:</strong> {issue.criterion}</p>}
          <div className="issue-evidence">
            <div><small>Evidence</small><p>{evidence?.details ?? 'The audit recorded a finding, but no additional evidence detail is available.'}</p></div>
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
