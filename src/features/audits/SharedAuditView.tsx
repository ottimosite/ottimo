import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { getSharedAudit } from '../../services/server-audit'
import { auditCoverage } from '../../lib/audit-coverage'
import { formatDate } from '../../lib/format'
import { plainPageFailureMessage } from '../../lib/page-failures'
import { downloadAuditReport } from '../../lib/audit-report'
import { Badge, Button, Card, Score } from '../../components/ui'
import { ChangePanel, EvidenceCoveragePanel, HealthModelPanel, IntelligencePanel, PerformancePanel } from './AuditOverview'
import { IssueTable } from './Audits'
import { ResourcePerformancePanel } from './ResourcePerformancePanel'
import type { Audit } from '../../types/domain'

// The one plain error for every unresolvable link — unknown, expired and
// revoked are indistinguishable here, exactly as the endpoint answers
// them, so there is no oracle for guessing tokens.
const UNAVAILABLE_MESSAGE = 'This shared report link is not available. It may have expired or been revoked.'

/**
 * Public shared audit report (S12) at /s/:token: read-only, no sign-in,
 * no workspace chrome. It reuses the workspace report's presentational
 * panels (PerformancePanel, IntelligencePanel, HealthModelPanel,
 * ChangePanel, EvidenceCoveragePanel, ResourcePerformancePanel,
 * IssueTable) and the same coverage computation, so the shared report
 * cannot drift from the in-app one — same caveats, same evidence.
 *
 * Deliberately absent: the engineer diagnostics panel, the action queue
 * and command centre, the AI decision panel, "Run again", the mode
 * switch, and every link into /app/*. The only actions are Export
 * report (the same HTML download the workspace offers, so a recipient
 * can save a PDF via Print) and Print.
 */
export function SharedAuditView() {
  const { token } = useParams()
  const [state, setState] = useState<
    | { status: 'loading' }
    | { status: 'ready'; audit: Audit; websiteName: string }
    | { status: 'error' }
  >({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    if (!token) {
      setState({ status: 'error' })
      return () => { cancelled = true }
    }
    void getSharedAudit(token)
      .then(value => { if (!cancelled) setState({ status: 'ready', audit: value.audit, websiteName: value.websiteName }) })
      .catch(() => { if (!cancelled) setState({ status: 'error' }) })
    return () => { cancelled = true }
  }, [token])

  useEffect(() => {
    document.title = state.status === 'ready'
      ? `Shared audit report — ${state.websiteName} — Ottimo`
      : 'Shared audit report — Ottimo'
  }, [state])

  if (state.status === 'loading') return <div className="stack audit-overview"><Card><h1>Loading shared report…</h1><p className="muted">Retrieving the shared audit report.</p></Card></div>
  if (state.status === 'error') return <div className="stack audit-overview"><Card><h1>Shared report unavailable</h1><p>{UNAVAILABLE_MESSAGE}</p></Card></div>

  const { audit, websiteName } = state
  const { measuredPageCount, failedPageCount, truncated, coverageTotal, coverageNote } = auditCoverage(audit)
  const stats = audit.stats
  return <div className="stack audit-overview">
    <header className="audit-hero">
      <div className="audit-hero-main">
        <div className="audit-title-block">
          <span className="eyebrow">Shared audit report · read-only</span>
          <h1>{websiteName}</h1>
          <a className="audit-url" href={audit.url} target="_blank" rel="noreferrer">{audit.url}<span aria-hidden="true"> ↗</span></a>
          <div className="audit-meta" aria-label="Audit details"><span>{formatDate(audit.createdAt)}</span><span>{audit.durationMs}ms analysis</span><span>{audit.issues.length} finding{audit.issues.length === 1 ? '' : 's'}</span></div>
          <p className="muted">Shared by Ottimo — read-only report, audited {formatDate(audit.createdAt)}.</p>
        </div>
        <div className="audit-actions">
          <Button variant="secondary" onClick={() => downloadAuditReport(audit, websiteName)}>Export report</Button>
          <Button variant="ghost" onClick={() => window.print()}>Print</Button>
        </div>
      </div>
    </header>

    {audit.partial && failedPageCount > 0 && <Card className="partial-audit-banner">
      <div className="section-head"><div><span className="eyebrow">Partial audit</span><h2>{failedPageCount} page{failedPageCount === 1 ? '' : 's'} couldn’t be loaded.</h2></div><Badge tone="medium">{failedPageCount} failed page{failedPageCount === 1 ? '' : 's'}</Badge></div>
      <p>This report covers {measuredPageCount} of {coverageTotal} pages. The {failedPageCount} page{failedPageCount === 1 ? '' : 's'} that couldn’t be loaded {failedPageCount === 1 ? 'was' : 'were'} skipped and not scored.{truncated ? ' The crawl also stopped at the page limit, so pages beyond that weren’t measured.' : ''}</p>
      <ul className="partial-audit-pages">{audit.failedPages?.map((page, index) => <li key={`${page.url}-${index}`}><code>{page.url}</code><span>{plainPageFailureMessage(page)}</span></li>)}</ul>
    </Card>}

    <div className="audit-summary-grid audit-health-row">
      <Card className="audit-health">
        <div className="health-score-block"><span className="muted">Overall health</span>{audit.health?.score === undefined ? <div className="score"><strong>—</strong><span>Not measured</span></div> : <Score value={audit.health.score} label={audit.health.status === 'good' ? 'Good' : audit.health.status === 'needs-improvement' ? 'Needs improvement' : 'Needs attention'} />} {audit.health?.score !== undefined && <small className="muted">{audit.health.checks} measured checks · {audit.health.passed} passed · {audit.health.failed} failed</small>} {coverageNote && <small className="muted">{coverageNote}</small>} {audit.health?.excludedCategories.length ? <small className="muted">Not scored: {audit.health.excludedCategories.join(', ')}</small> : null}</div>
        <div className="health-explanation"><span className="eyebrow">How the score works</span><p>{audit.health?.methodology ?? 'Health is shown only when the audit has enough measured evidence.'}</p></div>
      </Card>
    </div>
    <div className="audit-insight-grid"><EvidenceCoveragePanel audit={audit} /></div>
    <section id="audit-performance" className="audit-detail-section" aria-labelledby="audit-performance-heading">
      <div className="section-head"><div><span className="eyebrow">Performance evidence</span><h2 id="audit-performance-heading">How the page performed</h2><p className="section-subtitle">Start with the measured experience, then inspect resource-level attribution when useful.</p></div></div>
      <PerformancePanel metrics={stats?.performance} />
      <ResourcePerformancePanel audit={audit} />
    </section>
    <section id="audit-intelligence" className="audit-detail-section" aria-labelledby="audit-intelligence-heading">
      <div className="section-head"><div><span className="eyebrow">Website intelligence</span><h2 id="audit-intelligence-heading">What Ottimo learned about the site</h2><p className="section-subtitle">Search, technology, social discovery and page-model signals are grouped here instead of competing with the primary decision flow.</p></div></div>
      <IntelligencePanel stats={stats} />
      <HealthModelPanel audit={audit} />
    </section>
    <section id="audit-changes" className="audit-detail-section" aria-labelledby="audit-changes-heading">
      <div className="section-head"><div><span className="eyebrow">Verification & comparison</span><h2 id="audit-changes-heading">Did anything change?</h2><p className="section-subtitle">Use later audit evidence to distinguish improvement, regression and unresolved work.</p></div></div>
      <ChangePanel audit={audit} />
    </section>
    <Card className="standards-card audit-standards">
      <div><span className="eyebrow">Audit basis</span><h2>Standards applied</h2><p>These are the lenses used to interpret this audit.</p></div>
      <div className="standards-list">{(audit.standards ?? ['WCAG 2.2 AA', 'Core Web Vitals', 'Technical SEO']).map(standard => <span className="standard-tag" key={standard}>{standard}</span>)}</div>
    </Card>
    <section id="findings"><Card><div className="section-head"><div><span className="eyebrow">Full findings</span><h2>Evidence, meaning and recommendations</h2></div><span className="muted">Search, filter and sort the audit</span></div><IssueTable issues={audit.issues} /></Card></section>
  </div>
}
