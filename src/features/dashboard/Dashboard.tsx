import { Link } from 'react-router-dom'
import { categoryLabels } from '../../data/mock'
import { useWorkspaceData } from '../workspace/useWorkspaceData'
import { ActiveAuditJobs } from '../audits/Audits'
import { Card, PageHeading, Score, Progress } from '../../components/ui'
import { formatDate, formatDuration } from '../../lib/format'

export function Dashboard() {
  const { audits, websites, activeJobs, loading, error } = useWorkspaceData()
  const audit = audits[audits.length - 1]
  const website = audit ? websites.find(item => item.id === audit.websiteId) ?? websites[0] : undefined

  return <div className="stack">
    <PageHeading eyebrow="Overview" title="Your digital presence at a glance." description="See what matters most, fix the highest-impact issues and track progress over time." action={<Link className="btn btn-primary" to="/app/audits/new">Run an audit</Link>} />

    {loading ? <Card><p className="muted">Loading your workspace…</p></Card>
      : error ? <Card><p className="error" role="alert">{error}</p></Card>
      : <>
    {activeJobs.length ? <ActiveAuditJobs jobs={activeJobs} websites={websites} /> : null}
    {!audit ? <Card className="empty-state">
        <span className="eyebrow">No audits yet</span>
        <h2>Run your first audit to see your website&rsquo;s health here.</h2>
        <p>{websites.length ? `You have ${websites.length === 1 ? '1 property' : `${websites.length} properties`} in your workspace and no completed audits yet.` : 'Add a website and run an audit — this overview shows your own measured results, never sample data.'}</p>
        <Link className="btn btn-primary" to="/app/audits/new">Run your first audit</Link>
      </Card>
      : <>
    <div className="hero-metrics">
      <Card className="score-card">
        <div><span className="muted">Overall health</span>{audit.score === undefined ? <div className="score"><strong>—</strong><span>Not measured</span></div> : <Score value={audit.score} label="Measured" />}</div>
        <div className="metric-copy"><span className="eyebrow">Latest audit</span><strong>{website?.name ?? audit.url}</strong><p>{formatDate(audit.createdAt)} · {formatDuration(audit.durationMs)} audit runtime.</p><Link to={`/app/audits/${audit.id}`}>View audit →</Link></div>
      </Card>
      <Card><span className="muted">Websites</span><strong className="big-number">{websites.length}</strong><p>{websites.length === 1 ? '1 property' : `${websites.length} properties`} under care.</p><Link to="/app/websites">Manage websites →</Link></Card>
      <Card><span className="muted">Open actions</span><strong className="big-number">{audit.issues.filter(i => i.status !== 'resolved').length}</strong><p>Prioritised by impact and effort</p><Link to="/app/recommendations">View actions →</Link></Card>
    </div>

    <div className="grid-2">
      <Card>
        <div className="section-head"><div><span className="eyebrow">Health by domain</span><h2>Scores that mean something</h2></div><Link to="/app/performance">Details →</Link></div>
        <div className="score-list">{audit.scores.map(s => <div className="score-row" key={s.category}><span>{categoryLabels[s.category]}</span>{s.score === undefined ? <span className="muted">Not measured</span> : <><Progress value={s.score} /><strong>{s.score}</strong></>}</div>)}</div>
      </Card>
      <Card>
        <div className="section-head"><div><span className="eyebrow">Next actions</span><h2>Start with the biggest wins</h2></div><Link to="/app/recommendations">All actions →</Link></div>
        <div className="action-list">{audit.issues.filter(i => i.status !== 'resolved').sort((a, b) => b.priority - a.priority).slice(0, 4).map(i => <Link className="action" key={i.id} to="/app/recommendations"><span className={`dot ${i.severity}`} /><span><strong>{i.title}</strong><small>{i.category} · {i.effort} effort · priority {i.priority}</small></span><span>→</span></Link>)}</div>
      </Card>
    </div>
  </>}
  </>}
  </div>
}
