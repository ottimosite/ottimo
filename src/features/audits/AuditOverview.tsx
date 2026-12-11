import { Link, useNavigate, useParams } from 'react-router-dom'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { categoryLabels } from '../../data/mock'
import { localRepository } from '../../services/local-repository'
import { ServerAuditProvider } from '../../services/server-audit'
import { auditCoverage, coverageLine } from '../../lib/audit-coverage'
import { auditStandards } from '../../services/audit'
import { Badge, Button, Card, Progress, Score } from '../../components/ui'
import { formatDate, formatDuration, pluralise } from '../../lib/format'
import { plainPageFailureMessage } from '../../lib/page-failures'
import { downloadAuditReport } from '../../lib/audit-report'
import { IssueTable } from './Audits'
import type { Audit, AuditIssue, Category, OptimizationAction } from '../../types/domain'
import { checkCountsLine, checkCriterionLabel, resourceDetail } from '../../lib/audit-display'
import { buildOptimizationActions } from '../../audit-engine/actions'
import { blockingDependencies } from '../../audit-engine/action-dependencies'
import { AuditCommandCentre2 } from './AuditCommandCentre2'
import { AIDecisionPanel } from './AIDecisionPanel'
import { EvidenceExplorer } from './EvidenceExplorer'
import { ResourcePerformancePanel } from './ResourcePerformancePanel'

type MetricState = 'good' | 'needs-improvement' | 'poor' | 'unavailable'

interface MetricDefinition {
  label: string
  unit: string
  value?: number
  state: MetricState
  meaning: string
  impact: string
  action: string
  benchmark: string
}

const stateLabel: Record<MetricState, string> = { good: 'Good', 'needs-improvement': 'Needs improvement', poor: 'Needs attention', unavailable: 'Not measured' }
const stateClass: Record<MetricState, string> = { good: 'metric-good', 'needs-improvement': 'metric-needs-improvement', poor: 'metric-poor', unavailable: 'metric-unavailable' }
const formatStat = (value: number | undefined, suffix = '') => value === undefined ? '—' : `${value.toLocaleString()}${suffix}`
const screenshotFor = (url: string) => `https://image.thum.io/get/width/1200/fullpage/${url}`

function classifyThreshold(value: number | undefined, good: number, improvement: number): MetricState {
  if (value === undefined) return 'unavailable'
  return value <= good ? 'good' : value <= improvement ? 'needs-improvement' : 'poor'
}

function MetricCard({ metric }: { metric: MetricDefinition }) {
  const value = metric.value === undefined ? '—' : metric.unit === 'ms' ? `${Math.round(metric.value)} ms` : metric.value.toFixed(3)
  return <article className={`performance-metric-explained ${stateClass[metric.state]}`}>
    <div className="metric-card-top"><div><span className="metric-label">{metric.label}</span><strong className="metric-value">{value}</strong></div><span className={`metric-state ${stateClass[metric.state]}`}>{stateLabel[metric.state]}</span></div>
    <p><strong>What it means:</strong> {metric.meaning}</p>
    <p><strong>Why it matters:</strong> {metric.impact}</p>
    <p><strong>What to do:</strong> {metric.action}</p>
    <small className="metric-benchmark">{metric.benchmark}</small>
  </article>
}

// Exported for the shared public report (SharedAuditView, S12): the
// presentational panels are the same report in both places, so the shared
// view reuses them instead of re-rendering the audit a second way.
export function PerformancePanel({ metrics, entryPageUrl }: { metrics: NonNullable<NonNullable<Audit['stats']>['performance']> | undefined; entryPageUrl?: string }) {
  const definitions: MetricDefinition[] = [
    { label: 'Time to first byte', unit: 'ms', value: metrics?.ttfbMs, state: classifyThreshold(metrics?.ttfbMs, 800, 1800), meaning: 'How long the browser waited before the server started responding.', impact: 'A slow response delays everything that follows, especially on slower networks.', action: 'Check server processing time, caching, CDN coverage and backend requests.', benchmark: 'Good ≤ 800 ms · Needs improvement 801–1,800 ms · Needs attention > 1,800 ms' },
    { label: 'First contentful paint', unit: 'ms', value: metrics?.fcpMs, state: classifyThreshold(metrics?.fcpMs, 1800, 3000), meaning: 'How quickly the first piece of page content becomes visible.', impact: 'Earlier visible content makes a page feel faster and gives visitors immediate feedback.', action: 'Reduce render-blocking work, improve server response and prioritise above-the-fold assets.', benchmark: 'Good ≤ 1.8 s · Needs improvement 1.8–3 s · Needs attention > 3 s' },
    { label: 'Largest contentful paint', unit: 'ms', value: metrics?.lcpMs, state: classifyThreshold(metrics?.lcpMs, 2500, 4000), meaning: 'How quickly the main or largest visible content finishes rendering.', impact: 'LCP is a Core Web Vital and strongly affects whether the page feels ready to use.', action: 'Optimise the LCP element, prioritise its resource and reduce server/rendering delays.', benchmark: 'Good ≤ 2.5 s · Needs improvement 2.5–4 s · Needs attention > 4 s' },
    { label: 'Cumulative layout shift', unit: '', value: metrics?.cls, state: classifyThreshold(metrics?.cls, 0.1, 0.25), meaning: 'How much visible content unexpectedly moves while the page loads.', impact: 'Unexpected movement causes mis-clicks, frustration and accessibility problems.', action: 'Reserve space for images, ads and embeds and avoid inserting content above existing content.', benchmark: 'Good ≤ 0.10 · Needs improvement 0.10–0.25 · Needs attention > 0.25' },
    { label: 'Interaction to next paint', unit: 'ms', value: metrics?.inpMs, state: classifyThreshold(metrics?.inpMs, 200, 500), meaning: metrics?.inpSynthetic ? `How quickly the page responds visually after a user interaction. Measured in the lab from ${metrics?.inpInteractions ?? 0} scripted interaction(s) — a lab figure, not real-user data.` : 'How quickly the page responds visually after a user interaction.', impact: 'Slow INP makes buttons, menus and forms feel unresponsive even when the page has loaded.', action: 'Reduce long JavaScript tasks, split expensive work and keep the main thread available for interaction.', benchmark: 'Good ≤ 200 ms · Needs improvement 200–500 ms · Needs attention > 500 ms' },
    { label: 'DOM content loaded', unit: 'ms', value: metrics?.domContentLoadedMs, state: metrics?.domContentLoadedMs === undefined ? 'unavailable' : 'good', meaning: 'When the initial HTML has been parsed and the document is ready for DOM-dependent work.', impact: 'It is a diagnostic signal rather than a Core Web Vital; unusually long times can reveal heavy parsing or blocking work.', action: 'Use it alongside FCP and LCP to locate where loading time is being spent rather than treating it as a pass/fail score.', benchmark: 'Diagnostic metric · compare against your own pages and changes over time' },
  ]
  return <Card className="performance-panel">
    <div className="section-head"><div><span className="eyebrow">Performance translated</span><h2>What these numbers actually mean</h2></div><span className="standard-tag">Core Web Vitals</span></div>
    <p className="performance-intro">Entry page (first measured page){entryPageUrl ? `: ${entryPageUrl}` : ''}. These numbers describe that page only — other pages have their own measurements in the evidence explorer.</p>
    <p className="performance-intro">Ottimo does not expect you to know what a millisecond or a layout-shift score means. Each measurement is translated into a plain-language status, its user impact and the practical next step.</p>
    <div className="metric-legend" aria-label="Performance status legend"><span className="metric-state metric-good">Good</span><span className="metric-state metric-needs-improvement">Needs improvement</span><span className="metric-state metric-poor">Needs attention</span></div>
    <div className="performance-explained-grid">{definitions.map(metric => <MetricCard key={metric.label} metric={metric} />)}</div>
  </Card>
}

function AuditModeSwitch({ mode, setMode }: { mode: 'customer' | 'engineer'; setMode: (mode: 'customer' | 'engineer') => void }) {
  return <div className="audit-mode-switch" role="group" aria-label="Audit output mode">
    <button className={mode === 'customer' ? 'active' : ''} onClick={() => setMode('customer')}>Customer view</button>
    <button className={mode === 'engineer' ? 'active' : ''} onClick={() => setMode('engineer')}>Engineer view</button>
  </div>
}

export function IntelligencePanel({ stats }: { stats: Audit['stats'] }) {
  const technologies = stats?.discovery?.technologySignals ?? []
  const search = stats?.discovery?.searchVisibility
  const social = stats?.discovery?.socialPresence
  const searchSummary = stats?.discovery?.searchSummary
  const socialSummary = stats?.discovery?.socialSummary
  const technologySummary = stats?.discovery?.technologySummary
  return <div className="audit-intelligence-grid">
    <Card><span className="eyebrow">Technology fingerprint</span><h2>What powers this site</h2>{technologies.length ? <div className="signal-list">{technologies.map(t => <span key={t.name}><strong>{t.name}</strong><small>{t.category} · {t.confidence} confidence · {t.evidence}</small></span>)}</div> : <p className="muted">No technology could be identified confidently from the rendered pages.</p>}{technologySummary && <small className="muted">{technologySummary.signals.length} unique signals across the audited pages.</small>}</Card>
    <Card><span className="eyebrow">Search visibility</span><h2>Can search engines understand it?</h2>{searchSummary ? <div className="profile-list"><span><strong>{searchSummary.titleCoverage}%</strong> pages with titles</span><span><strong>{searchSummary.metaDescriptionCoverage}%</strong> pages with meta descriptions</span><span><strong>{searchSummary.canonicalCoverage}%</strong> pages with canonicals</span><span><strong>{searchSummary.openGraphCoverage}%</strong> pages with Open Graph</span><span><strong>{searchSummary.structuredDataPages}</strong> pages with structured data</span><span><strong>{searchSummary.pagesWithMultipleH1}</strong> pages with multiple H1s</span></div> : search ? <div className="profile-list"><span><strong>{search.titlePresent ? 'Present' : 'Missing'}</strong> title</span><span><strong>{search.metaDescriptionPresent ? 'Present' : 'Missing'}</strong> meta description</span><span><strong>{search.canonicalPresent ? 'Present' : 'Missing'}</strong> canonical</span><span><strong>{search.h1Count}</strong> H1 headings</span></div> : <p className="muted">Search visibility signals were not collected.</p>}</Card>
    <Card><span className="eyebrow">Social discovery</span><h2>How visitors can share it</h2>{socialSummary ? <div className="profile-list"><span><strong>{socialSummary.profileCount}</strong> social profiles detected</span><span><strong>{socialSummary.shareMetadataPages}</strong> pages with share metadata</span><span><strong>{socialSummary.socialScriptPages}</strong> pages with social scripts</span></div> : social ? <div className="profile-list"><span><strong>{social.profiles.length}</strong> social profiles detected</span><span><strong>{social.shareMetadata.length}</strong> share metadata signals</span><span><strong>{social.socialScripts.length}</strong> social scripts</span></div> : <p className="muted">Social signals were not collected.</p>}</Card>
  </div>
}

export function EvidenceCoveragePanel({ audit }: { audit: Audit }) {
  const issues = audit.issues
  const measured = issues.filter(issue => issue.evidence?.status === 'measured').length
  const inferred = issues.filter(issue => issue.evidence?.status === 'inferred').length
  const unavailable = issues.filter(issue => issue.evidence?.status === 'unavailable').length
  const pages = audit.healthModel?.pages.length ?? 0
  const coverage = audit.healthModel?.categoryCoverage
  return <Card className="audit-evidence-coverage">
    <div className="section-head"><div><span className="eyebrow">Evidence coverage</span><h2>Know what Ottimo actually observed</h2></div><span className="standard-tag">{measured} measured</span></div>
    <p className="performance-intro">Ottimo keeps measured observations separate from inference and unavailable data. This is the evidence boundary behind the audit.</p>
    <div className="audit-command-stats">
      <div><strong>{measured}</strong><span>Measured findings</span></div>
      <div><strong>{inferred}</strong><span>Inferred findings</span></div>
      <div><strong>{unavailable}</strong><span>Unavailable</span></div>
      <div><strong>{pages || '—'}</strong><span>Pages modelled</span></div>
    </div>
    {coverage && <div className="coverage-list" aria-label="Audit category evidence coverage">{Object.entries(coverage).map(([category, status]) => <span key={category}><strong>{categoryLabels[category as keyof typeof categoryLabels]}</strong><em className={`coverage-${status}`}>{status === 'measured' ? 'Measured' : status === 'partial' ? 'Partial' : 'Not measured'}</em></span>)}</div>}
    {coverage?.usability === 'unavailable' && <p className="muted">The audit does not check usability yet. It is planned, and its absence does not affect your score.</p>}
  </Card>
}

function ActionPreview({ audit, actions }: { audit: Audit; actions: OptimizationAction[] }) {
  // M7/M14: the audit page carries the full action list, not a top-four
  // preview. Recommendations remains the working queue; every row still
  // links there.
  const visible = actions.slice().sort((a, b) => b.priorityScore - a.priorityScore || a.title.localeCompare(b.title))
  const blocked = (action: OptimizationAction) => blockingDependencies(actions, action).some(item => item.lifecycleStatus !== 'resolved')
  const ready = actions.filter(action => action.lifecycleStatus === 'planned' && !blocked(action)).length
  const active = actions.filter(action => action.lifecycleStatus === 'in_progress' || action.lifecycleStatus === 'verification').length
  const verified = audit.verifications?.filter(item => item.status === 'verified').length ?? 0
  return <Card className="audit-action-centre" id="audit-action-queue">
    <div className="section-head"><div><span className="eyebrow">Act</span><h2>Your optimisation queue</h2></div><span className="muted">This audit’s actions</span></div>
    <div className="audit-command-stats">
      <div><strong>{ready}</strong><span>Ready to act</span></div>
      <div><strong>{active}</strong><span>In progress</span></div>
      <div><strong>{actions.filter(action => blocked(action)).length}</strong><span>Blocked</span></div>
      <div><strong>{verified}</strong><span>Verified</span></div>
    </div>
    <div className="audit-action-list">{visible.length ? visible.map(action => {
      const detail = resourceDetail(action.affectedResources)
      const pageCount = action.affectedPages.length
      return <Link className="audit-action-item" to="/app/recommendations" key={action.id}>
        <span><Badge tone={action.severity}>{action.severity}</Badge><strong>{action.title}</strong>{detail ? <small className="muted">{detail}</small> : null}<small>Priority {action.priorityScore}/100 · {action.effort} effort · {blocked(action) ? 'Blocked by prerequisite' : action.lifecycleStatus.replace('_', ' ')}{pageCount ? ` · ${pageCount} affected ${pluralise(pageCount, 'page')}` : ''}</small></span><span aria-hidden="true">→</span>
      </Link>
    }) : <p className="muted">No optimisation actions were generated for this audit.</p>}</div>
  </Card>
}

const severityRank: Record<AuditIssue['severity'], number> = { critical: 4, high: 3, medium: 2, low: 1 }

const summaryLenses: Array<{ key: Category; label: string }> = [
  { key: 'performance', label: 'Performance' },
  { key: 'accessibility', label: 'Accessibility' },
  { key: 'seo', label: 'Search' },
  { key: 'technical', label: 'Technical' },
  { key: 'ai', label: 'AI readiness' },
]

const joinLabels = (labels: string[]): string => {
  if (labels.length <= 1) return labels[0] ?? ''
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`
}

/**
 * One plain-words sentence for a top finding, taken only from the
 * finding's own summary and shortened at a word boundary. Nothing is
 * generated or invented; a missing or title-identical summary adds no
 * sentence rather than repeating the title.
 */
function plainWords(issue: AuditIssue): string {
  const summary = issue.summary.trim()
  if (!summary || summary === issue.title.trim()) return ''
  if (summary.length <= 160) return /[.!?]$/.test(summary) ? summary : `${summary}.`
  const cut = summary.slice(0, 160)
  const boundary = cut.lastIndexOf(' ')
  return `${boundary > 80 ? cut.slice(0, boundary) : cut}…`
}

/**
 * Longer executive summary (M5), using the Bard's decided template.
 * It mirrors executiveSummary in src/lib/audit-report.ts — same top-3
 * sort (priority desc, severity rank desc), measured-lens rule and
 * check counts — while adding the page-only sentence per finding and
 * the honest "What was not measured" line. The export module is out
 * of scope for this batch, so keep the shared rules in sync by hand.
 */
function ExecutiveSummary({ audit, websiteName, openIssues, topIssues }: {
  audit: Audit
  websiteName: string
  openIssues: AuditIssue[]
  topIssues: AuditIssue[]
}) {
  const { measuredPageCount, failedPageCount, coverageTotal } = auditCoverage(audit)
  const scoreLine = audit.health?.score === undefined
    ? 'The health score was Not measured.'
    : measuredPageCount === 0
      ? `${websiteName} scored ${audit.health.score} out of 100. No pages were measured.`
      : coverageTotal > measuredPageCount
        ? `${websiteName} scored ${audit.health.score} out of 100, based on ${measuredPageCount} of ${coverageTotal} pages measured.`
        : `${websiteName} scored ${audit.health.score} out of 100, based on ${measuredPageCount} ${pluralise(measuredPageCount, 'page')} measured.`

  const measuredLens = (key: Category) =>
    (audit.scores ?? []).some(score => score.category === key && score.measurement === 'measured')
  const openCategories = new Set(openIssues.map(issue => issue.category))
  const fineLabels = summaryLenses
    .filter(lens => measuredLens(lens.key) && !openCategories.has(lens.key))
    .map(lens => lens.label)
  const everyLensHasOpenFinding = summaryLenses.every(lens => openCategories.has(lens.key))
  const checksLine = audit.health && audit.health.checks > 0
    ? `${audit.health.passed} checks passed out of ${audit.health.checks} measured.`
    : ''
  const fineLine = fineLabels.length
    ? `${joinLabels(fineLabels)} had no open findings.`
    : everyLensHasOpenFinding
      ? 'Every lens has at least one open finding.'
      : ''

  const unmeasuredLabels = summaryLenses
    .filter(lens => !measuredLens(lens.key))
    .map(lens => lens.label)
  const usabilityMeasured = measuredLens('usability')
  const unmeasuredParts: string[] = []
  if (unmeasuredLabels.length) {
    unmeasuredParts.push(`${joinLabels(unmeasuredLabels)} ${unmeasuredLabels.length === 1 ? 'was' : 'were'} not measured in this audit.`)
  }
  if (!usabilityMeasured) unmeasuredParts.push('Usability is not measured by the engine yet.')
  if (failedPageCount > 0) {
    unmeasuredParts.push(`${failedPageCount} ${pluralise(failedPageCount, 'page')} could not be loaded${audit.partial ? ' — see the list above' : ''}.`)
  }

  return <section id="audit-summary" className="audit-interpretation" aria-labelledby="takeaway-heading">
    <div className="section-head">
      <div><span className="eyebrow">Start with the meaning</span><h2 id="takeaway-heading">What should you take away?</h2><p className="section-subtitle">A quick reading of this audit before you dive into the technical detail.</p></div>
      <span className="audit-open-count">{openIssues.length} open {pluralise(openIssues.length, 'issue')}</span>
    </div>
    <p><strong>{scoreLine}</strong></p>
    <h3>Fix first</h3>
    {topIssues.length ? <ol>
      {topIssues.map(issue => {
        const pageCount = issue.affectedPages?.length ?? 0
        const description = plainWords(issue)
        return <li key={issue.id}>
          <strong>{issue.title} — {issue.severity} severity.{pageCount ? ` Found on ${pageCount} ${pluralise(pageCount, 'page')}.` : ''}</strong>
          {description ? <> {description}</> : null}
        </li>
      })}
    </ol> : <p>No open findings were recorded.</p>}
    {(fineLine || checksLine) && <p><strong>What is fine:</strong> {[fineLine, checksLine].filter(Boolean).join(' ')}</p>}
    {unmeasuredParts.length > 0 && <p><strong>What was not measured:</strong> {unmeasuredParts.join(' ')}</p>}
  </section>
}

/**
 * Passed-checks inventory page half (M13 / queue item 8). This mirrors
 * checkSummarySection in src/lib/audit-report.ts exactly: the five
 * lenses first, any other stored category after them, the same labels,
 * count wording and old-audit fallbacks.
 */
function ChecksPassedSection({ audit }: { audit: Audit }) {
  const summary = audit.checkSummary
  const groups: Category[] = summaryLenses.map(lens => lens.key)
  for (const entry of summary ?? []) {
    if (!groups.includes(entry.category)) groups.push(entry.category)
  }

  return <section id="audit-checks" className="audit-detail-section" aria-labelledby="audit-checks-heading">
    <Card>
      <div className="section-head"><div><span className="eyebrow">Check inventory</span><h2 id="audit-checks-heading">Checks passed</h2></div></div>
      {summary === undefined
        ? <p className="muted">Check results were not recorded for this audit.</p>
        : summary.length === 0
          ? <p className="muted">No checks were recorded for this audit.</p>
          : <>
            <p className="muted">Every check the audit ran, grouped by lens — including checks that failed or passed on only some pages.</p>
            {groups.map(category => {
              const entries = summary.filter(entry => entry.category === category)
              if (!entries.length) return null
              return <div key={category}>
                <h3>{categoryLabels[category]}</h3>
                <ul>{entries.map(entry => <li key={`${entry.category}-${entry.criterion}`}><strong>{checkCriterionLabel(entry.criterion)}</strong> — {checkCountsLine(entry)}</li>)}</ul>
              </div>
            })}
          </>}
    </Card>
  </section>
}

function EngineerDiagnostics({ audit }: { audit: Audit }) {
  return <Card className="engineer-diagnostics"><div className="section-head"><div><span className="eyebrow">Engineer diagnostics</span><h2>Trace the audit</h2></div><span className="standard-tag">Technical detail</span></div>{audit.diagnostics ? <div className="diagnostic-grid"><span><small>Stage</small><strong>{audit.diagnostics.stage}</strong></span><span><small>Code</small><strong>{audit.diagnostics.code}</strong></span><span><small>Retryable</small><strong>{audit.diagnostics.retryable ? 'Yes' : 'No'}</strong></span><span><small>Target</small><strong>{audit.diagnostics.targetUrl ?? audit.url}</strong></span></div> : <p>No audit failure diagnostics were recorded for this completed audit.</p>}{audit.diagnostics?.technicalDetails && <details><summary>Technical trace</summary><pre>{audit.diagnostics.technicalDetails}</pre></details>}</Card>
}


export function HealthModelPanel({ audit }: { audit: Audit }) {
  const model = audit.healthModel
  if (!model) return null
  const archetypes = model.pages.reduce<Record<string, number>>((counts: Record<string, number>, page: { archetype: string }) => ({ ...counts, [page.archetype]: (counts[page.archetype] ?? 0) + 1 }), {})
  // Page types are labels, not measurements: 'unknown' is shown as
  // "unclassified" rather than the raw engine archetype, and counts are
  // pluralised ("1 home page", "7 unclassified").
  const archetypeLabel = (type: string, count: number) => {
    if (type === 'unknown') return pluralise(count, 'unclassified', 'unclassified')
    if (type === 'homepage') return pluralise(count, 'home page')
    if (type === 'page') return pluralise(count, 'page')
    return pluralise(count, `${type} page`)
  }
  return <Card className="health-model-panel">
    <div className="section-head"><div><span className="eyebrow">Website intelligence</span><h2>How Ottimo understands this site</h2></div><span className="standard-tag">{model.pages.length} pages modelled</span></div>
    <p className="performance-intro">How the pages in this audit link together, as the audit inferred them. These are page patterns, not real visitor journeys — Ottimo does not observe real visitors.</p>
    <div className="audit-summary-grid">
      <div><span className="muted">Page types</span><div className="profile-list">{Object.entries(archetypes).map(([type, count]: [string, number]) => <span key={type}><strong>{count}</strong> {archetypeLabel(type, count)}</span>)}</div>{archetypes.unknown ? <p className="muted">Ottimo does not assign a type to these pages. They were still measured — only the label is missing.</p> : null}</div>
      <div><span className="muted">Site structure</span><div className="profile-list">{model.journeys.map((journey: Audit['healthModel'] extends infer M ? M extends { journeys: (infer J)[] } ? J : never : never) => <span key={journey.id}><strong>{journey.name}</strong> · {journey.pageUrls.length} {pluralise(journey.pageUrls.length, 'page')} · {journey.issueIds.length} {pluralise(journey.issueIds.length, 'finding')}</span>)}</div></div>
    </div>
  </Card>
}


export function ChangePanel({ audit }: { audit: Audit }) {
  const comparison = audit.comparison
  if (!comparison) return null
  const changes = comparison.changes.filter(change => change.type !== 'unchanged').slice(0, 8)
  const labels = { resolved: 'Resolved', new: 'New', improved: 'Improved', regressed: 'Regressed' } as const
  return <Card className="change-panel">
    <div className="section-head"><div><span className="eyebrow">Since the previous audit</span><h2>What changed?</h2></div><span className="muted">Compared with {formatDate(comparison.previousCreatedAt)}</span></div>
    <div className="interpretation-grid"><div className="interpretation-item"><span className="interpretation-number">{comparison.resolved}</span><div><strong>Resolved</strong><p>Findings no longer present in the latest audit.</p></div></div><div className="interpretation-item"><span className="interpretation-number">{comparison.newFindings}</span><div><strong>New</strong><p>Findings that were not present in the previous audit.</p></div></div><div className="interpretation-item"><span className="interpretation-number">{comparison.improved}</span><div><strong>Improved</strong><p>Findings or measured category scores that moved in a positive direction.</p></div></div><div className="interpretation-item"><span className="interpretation-number">{comparison.regressed}</span><div><strong>Regressed</strong><p>Findings or measured category scores that moved in a negative direction.</p></div></div></div>
    {changes.length ? <div className="issue-list">{changes.map((change: NonNullable<Audit['comparison']>['changes'][number]) => <article className="issue issue-explained" key={change.fingerprint}><div className="issue-top"><div><Badge tone={change.type === 'regressed' ? 'high' : change.type === 'new' ? 'medium' : 'low'}>{labels[change.type as keyof typeof labels]}</Badge><span className="muted"> {categoryLabels[change.category]}</span><h3>{change.title}</h3></div></div><p>{change.previousSeverity && change.currentSeverity ? `Severity changed from ${change.previousSeverity} to ${change.currentSeverity}.` : change.previousScore !== undefined && change.currentScore !== undefined ? `Score changed from ${change.previousScore} to ${change.currentScore}.` : `This change affects ${change.affectedPages.length} page${change.affectedPages.length === 1 ? '' : 's'}.`}</p></article>)}</div> : <p className="muted">No material changes were detected between these audits.</p>}
    {audit.verifications?.length ? <div className="profile-list"><span><strong>{audit.verifications.filter((item: NonNullable<Audit['verifications']>[number]) => item.status === 'verified').length}</strong> actions verified</span><span><strong>{audit.verifications.filter(item => item.status === 'failed').length}</strong> actions still failing</span><span><strong>{audit.verifications.filter(item => item.status === 'inconclusive').length}</strong> inconclusive</span></div> : null}
  </Card>
}

type SharePanelStatus =
  | { state: 'loading' }
  | { state: 'active'; url: string; expiresAt: string }
  | { state: 'inactive' }
  | { state: 'error'; message: string }

/**
 * Shareable report link (S12): one active link per audit, 30-day expiry,
 * revocable. The status is loaded only when the panel opens, so the
 * workspace report makes no extra request for readers who never share.
 */
function SharePanel({ auditId }: { auditId: string }) {
  const provider = useMemo(() => new ServerAuditProvider(), [])
  const [status, setStatus] = useState<SharePanelStatus>({ state: 'loading' })
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const linkRef = useRef<HTMLInputElement>(null)

  const loadStatus = useCallback(async () => {
    setStatus({ state: 'loading' })
    try {
      const value = await provider.getShareStatus(auditId)
      setStatus(value.active && value.url && value.expiresAt
        ? { state: 'active', url: value.url, expiresAt: value.expiresAt }
        : { state: 'inactive' })
    } catch (cause) {
      setStatus({ state: 'error', message: cause instanceof Error ? cause.message : 'Sharing status could not be loaded.' })
    }
  }, [auditId, provider])

  useEffect(() => { void loadStatus() }, [loadStatus])

  async function create() {
    setBusy(true)
    setCopied(false)
    try {
      const created = await provider.createShare(auditId)
      setStatus({ state: 'active', url: created.url, expiresAt: created.expiresAt })
    } catch (cause) {
      setStatus({ state: 'error', message: cause instanceof Error ? cause.message : 'The share link could not be created.' })
    } finally {
      setBusy(false)
    }
  }

  async function revoke() {
    setBusy(true)
    try {
      await provider.revokeShare(auditId)
      setStatus({ state: 'inactive' })
    } catch (cause) {
      setStatus({ state: 'error', message: cause instanceof Error ? cause.message : 'The share link could not be revoked.' })
    } finally {
      setBusy(false)
    }
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      linkRef.current?.select()
    }
  }

  return <Card className="audit-share-panel">
    <div className="section-head"><div><span className="eyebrow">Share</span><h2>Share this report</h2></div></div>
    <p className="muted">Anyone with the link can read this report — no sign-in. The link expires 30 days after it is created, and you can revoke it at any time. Creating a new link revokes the old one.</p>
    {status.state === 'loading' && <p className="muted">Loading sharing status…</p>}
    {status.state === 'error' && <><p>{status.message}</p><Button variant="secondary" onClick={() => void loadStatus()}>Try again</Button></>}
    {status.state === 'inactive' && <Button onClick={() => void create()} disabled={busy}>{busy ? 'Creating…' : 'Create link'}</Button>}
    {status.state === 'active' && <>
      <div className="share-link-row">
        <label htmlFor="share-link">Share link</label>
        <input id="share-link" ref={linkRef} type="text" readOnly value={status.url} aria-label="Share link" />
        <Button variant="secondary" onClick={() => void copyLink(status.url)}>{copied ? 'Copied' : 'Copy link'}</Button>
      </div>
      <p className="muted">Expires {formatDate(status.expiresAt)}</p>
      <Button variant="ghost" onClick={() => void revoke()} disabled={busy}>{busy ? 'Revoking…' : 'Revoke link'}</Button>
    </>}
  </Card>
}

// The five lenses every audit is interpreted through (M11). A lens is
// shown with "Not measured" when this audit has no measured score for it
// — for example AI readiness on an audit that predates it — rather than
// being dropped silently. Shared with SharedAuditView so the two reports
// cannot drift.
const auditLenses = [
  { key: 'performance', label: 'Performance' },
  { key: 'seo', label: 'Search / SEO' },
  { key: 'accessibility', label: 'Accessibility' },
  { key: 'technical', label: 'Technical' },
  { key: 'ai', label: 'AI readiness' },
] as const

export function StandardsCard({ audit }: { audit: Audit }) {
  const lensMeasured = (key: string) => (audit.scores ?? []).some(score => score.category === key && score.score !== undefined && score.measurement !== 'unavailable')
  return <Card className="standards-card audit-standards">
    <div><span className="eyebrow">Audit basis</span><h2>What this audit checked</h2><p>These are the lenses used to interpret this audit.</p></div>
    <div className="standards-list">{auditLenses.map(lens => <span className="standard-tag" key={lens.key}>{lens.label}{lensMeasured(lens.key) ? '' : ' — Not measured'}</span>)}</div>
    <div><span className="eyebrow">Standards applied</span></div>
    <div className="standards-list">{(audit.standards ?? auditStandards.map(standard => standard.name)).map(standard => <span className="standard-tag" key={standard}>{standard}</span>)}</div>
  </Card>
}

// The full URL is kept as the link below the heading, breaking after
// slashes rather than mid-word (M8). Shared with SharedAuditView.
export function AuditUrlLink({ url }: { url: string }) {
  const parts = url.split('/')
  return <a className="audit-url" href={url} target="_blank" rel="noreferrer">{parts.map((part, index) => <Fragment key={index}>{part}{index < parts.length - 1 ? <Fragment>/<wbr /></Fragment> : null}</Fragment>)}<span aria-hidden="true"> ↗</span></a>
}

const hostOf = (url: string) => {
  try { return new URL(url).hostname } catch { return url }
}

export function AuditOverview() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [audit, setAudit] = useState<Audit | undefined>()
  const [websites, setWebsites] = useState<Array<{ id: string; name: string; url: string }>>([])
  const [loadError, setLoadError] = useState('')
  const [mode, setMode] = useState<'customer' | 'engineer'>('customer')
  const [shareOpen, setShareOpen] = useState(false)
  const demoMode = import.meta.env.MODE === 'e2e' || import.meta.env.MODE === 'test'

  useEffect(() => {
    let cancelled = false
    if (demoMode) {
      const localAudit = id ? localRepository.findAudit(id) : undefined
      if (!cancelled) {
        setAudit(localAudit)
        setWebsites(localRepository.websites())
      }
      return () => { cancelled = true }
    }

    if (!id) return () => { cancelled = true }
    // The heading needs the saved site name (M8), which comes from the
    // website list — but a list failure must never block the audit
    // itself, so the two reads settle independently.
    const provider = new ServerAuditProvider()
    void Promise.allSettled([provider.getAudit(id), provider.listAudits()]).then(([auditResult, listResult]) => {
      if (cancelled) return
      if (auditResult.status === 'rejected') {
        setLoadError(auditResult.reason instanceof Error ? auditResult.reason.message : 'The audit could not be loaded.')
        return
      }
      setAudit(auditResult.value)
      if (listResult.status === 'fulfilled') setWebsites(listResult.value.websites)
    })
    return () => { cancelled = true }
  }, [demoMode, id])

  // The one recoverable not-found: the audit id is not a stored audit
  // (for example a job/run id from a failed run). Say so plainly and
  // point back to the list instead of a bare error.
  if (loadError === 'The audit was not found.') return <Card><h1>We couldn’t find that audit.</h1><p>This audit may have been from a run that did not finish, or the link may be out of date. Your other audits are still listed on the Audits page.</p><Link to="/app/audits">Back to audits</Link> <Link to="/app/audits/new">Start a new audit</Link></Card>
  if (loadError) return <Card><h1>Audit unavailable</h1><p>{loadError}</p><Link to="/app/audits">Back to audits</Link></Card>
  if (!audit) return <Card><h1>Loading audit…</h1><p className="muted">Retrieving the released audit for this workspace.</p></Card>
  const website = websites.find(item => item.id === audit.websiteId) ?? { id: audit.websiteId, name: hostOf(audit.url), url: audit.url }

  // The headline score is calculated from the pages that measured only
  // (see toResult): when the audit is partial, both the banner and the
  // score below say so, so a half-measured report never presents as a
  // full one. The coverage figures come from the shared helper in
  // src/lib/audit-coverage.ts, so the shared public report states the
  // same caveat as this workspace report.
  const { measuredPageCount, failedPageCount, truncated, coverageTotal } = auditCoverage(audit)

  const stats = audit.stats; const openIssues = audit.issues.filter(issue => issue.status !== 'resolved')
  const severityCounts = audit.issues.reduce<Record<string, number>>((counts, issue) => ({ ...counts, [issue.severity]: (counts[issue.severity] ?? 0) + 1 }), {})
  const topIssues = openIssues.slice().sort((a, b) => b.priority - a.priority || severityRank[b.severity] - severityRank[a.severity]).slice(0, 3)
  const actions = audit.actions?.length ? audit.actions : buildOptimizationActions(audit.issues)
  const screenshotUrl = stats?.screenshotUrl ?? screenshotFor(audit.url)
  return <div className="stack audit-overview">
    <header className="audit-hero">
      <div className="audit-breadcrumb"><Link to="/app/audits">Audits</Link><span aria-hidden="true">/</span><span>Result</span></div>
      <div className="audit-hero-main">
        <div className="audit-title-block">
          <span className="eyebrow">Audit result · {stats?.source === 'live' ? 'Live page inspection' : 'Saved local audit'}</span>
          <h1>{website?.name ?? audit.url}</h1>
          <AuditUrlLink url={audit.url} />
          <div className="audit-meta" aria-label="Audit details"><span>{formatDate(audit.createdAt)}</span><span>{formatDuration(audit.durationMs)} analysis</span><span>{audit.issues.length} finding{audit.issues.length === 1 ? '' : 's'}</span></div>
        </div>
        <div className="audit-actions">
          <AuditModeSwitch mode={mode} setMode={setMode} />
          <Button onClick={() => navigate(`/app/audits/new/run?audit=${encodeURIComponent(audit.id)}`)}>Run again</Button>
          <Button variant="secondary" onClick={() => downloadAuditReport(audit, website?.name)}>Export report</Button>
          <Button variant="ghost" onClick={() => window.print()}>Print</Button>
          <Button variant="secondary" onClick={() => setShareOpen(open => !open)}>{shareOpen ? 'Close sharing' : 'Share'}</Button>
        </div>
      </div>
    </header>

    {shareOpen && <SharePanel auditId={audit.id} />}

    {audit.partial && failedPageCount > 0 && <Card className="partial-audit-banner">
      <div className="section-head"><div><span className="eyebrow">Partial audit</span><h2>{failedPageCount} page{failedPageCount === 1 ? '' : 's'} couldn’t be loaded.</h2></div><Badge tone="medium">{failedPageCount} failed page{failedPageCount === 1 ? '' : 's'}</Badge></div>
      <p>This report covers {measuredPageCount} of {coverageTotal} pages. The {failedPageCount} page{failedPageCount === 1 ? '' : 's'} that couldn’t be loaded {failedPageCount === 1 ? 'was' : 'were'} skipped and not scored.{truncated ? ' The crawl also stopped at the page limit, so pages beyond that weren’t measured.' : ''}</p>
      <ul className="partial-audit-pages">{audit.failedPages?.map((page, index) => <li key={`${page.url}-${index}`}><code>{page.url}</code><span>{plainPageFailureMessage(page)}</span></li>)}</ul>
      <div className="partial-audit-retry">
        <Button onClick={() => navigate(`/app/audits/new/run?audit=${encodeURIComponent(audit.id)}`)}>Retry the audit</Button>
        <span className="muted">Runs the audit again — the pages that failed will be measured again.</span>
      </div>
    </Card>}

    <AuditCommandCentre2 audit={audit} actions={actions} />
    <nav className="audit-detail-nav" aria-label="Audit sections">
      <a href="#evidence-explorer">Evidence</a>
      <a href="#audit-action-queue">Actions</a>
      <a href="#audit-performance">Performance</a>
      <a href="#audit-intelligence">Intelligence</a>
      {audit.comparison && <a href="#audit-changes">Changes</a>}
      <a href="#findings">Findings</a>
    </nav>
    <ExecutiveSummary audit={audit} websiteName={website.name} openIssues={openIssues} topIssues={topIssues} />
    <div className="audit-summary-grid audit-health-row">
      <Card className="audit-health">
        <div className="health-score-block"><span className="muted">Overall health</span>{audit.health?.score === undefined ? <div className="score"><strong>—</strong><span>Not measured</span></div> : <Score value={audit.health.score} label={audit.health.status === 'good' ? 'Good' : audit.health.status === 'needs-improvement' ? 'Needs improvement' : 'Needs attention'} />} {audit.health?.score !== undefined && <small className="muted">{audit.health.checks} measured checks · {audit.health.passed} passed · {audit.health.failed} failed</small>} <small className="muted">{coverageLine(audit)}</small> {audit.health?.excludedCategories.length ? <small className="muted">Not scored: {audit.health.excludedCategories.join(', ')}</small> : null}</div>
        <div className="health-explanation"><span className="eyebrow">How the score works</span><p>{audit.health?.methodology ?? 'Health is shown only when the audit has enough measured evidence.'}</p><span className="eyebrow">Priority focus</span><p>{openIssues.length ? `${openIssues.length} open issue${openIssues.length === 1 ? '' : 's'} need a decision.` : 'All recorded issues are resolved.'}</p><Link className="inline-action" to="/app/recommendations">Review action queue <span aria-hidden="true">→</span></Link></div>
      </Card>
      <Card className="open-issues-card"><span className="muted">Open issues</span><strong className="big-number">{openIssues.length}</strong><div className="severity-list">{Object.entries(severityCounts).map(([severity, count]) => <span key={severity}><Badge tone={severity}>{severity}</Badge> {count}</span>)}</div></Card>
    </div>
    <Card><div className="section-head"><div><span className="eyebrow">Health by domain</span><h2>Where the experience stands</h2></div><span className="muted">/100</span></div><div className="score-list">{audit.scores.map(score => <div className="score-row" key={score.category}><span>{categoryLabels[score.category]}</span>{score.score === undefined ? <span className="muted">Not measured</span> : <><Progress value={score.score} /><strong>{score.score}</strong></>}</div>)}</div></Card>
    <div className="audit-insight-grid"><EvidenceCoveragePanel audit={audit} /><ActionPreview audit={audit} actions={actions} /></div>
    <section id="audit-performance" className="audit-detail-section" aria-labelledby="audit-performance-heading">
      <div className="section-head"><div><span className="eyebrow">Performance evidence</span><h2 id="audit-performance-heading">How the page performed</h2><p className="section-subtitle">Start with the measured experience, then inspect resource-level attribution when useful.</p></div></div>
      <PerformancePanel metrics={stats?.performance} entryPageUrl={audit.healthModel?.pages[0]?.url ?? audit.url} />
      <ResourcePerformancePanel audit={audit} />
    </section>
    <EvidenceExplorer audit={audit} />
    <AIDecisionPanel audit={audit} />
    <section id="findings"><Card><div className="section-head"><div><span className="eyebrow">Full findings</span><h2>Evidence, meaning and recommendations</h2></div><span className="muted">Search, filter and sort the audit</span></div><IssueTable issues={audit.issues} /></Card></section>
    <ChecksPassedSection audit={audit} />
    <section id="audit-intelligence" className="audit-detail-section" aria-labelledby="audit-intelligence-heading">
      <div className="section-head"><div><span className="eyebrow">Website intelligence</span><h2 id="audit-intelligence-heading">What Ottimo learned about the site</h2><p className="section-subtitle">Search, technology, social discovery and page-model signals are grouped here instead of competing with the primary decision flow.</p></div></div>
      <IntelligencePanel stats={stats} />
      <HealthModelPanel audit={audit} />
    </section>
    {audit.comparison && <section id="audit-changes" className="audit-detail-section" aria-labelledby="audit-changes-heading">
      <div className="section-head"><div><span className="eyebrow">Verification & comparison</span><h2 id="audit-changes-heading">Did anything change?</h2><p className="section-subtitle">Use later audit evidence to distinguish improvement, regression and unresolved work.</p></div></div>
      <ChangePanel audit={audit} />
    </section>}
    {mode === 'engineer' && <EngineerDiagnostics audit={audit} />}
    <StandardsCard audit={audit} />
    <details className="audit-secondary-details">
      <summary>Technical page evidence and raw website statistics</summary>
      <div className="audit-secondary-details__content">
    <div className="audit-evidence-grid"><Card className="screenshot-card"><div className="section-head"><div><span className="eyebrow">Visual evidence</span><h2>Page snapshot</h2></div><a href={screenshotUrl} target="_blank" rel="noreferrer">Open full image ↗</a></div><div className="screenshot-frame"><img src={screenshotUrl} alt={`Screenshot preview of ${audit.url}`} loading="lazy" /></div><small>Generated through the optional screenshot adapter. It may take a moment to appear.</small></Card><Card><span className="eyebrow">Page profile</span><h2>What we found</h2><div className="profile-list"><span><strong>{stats?.language || '—'}</strong> document language</span><span><strong>{formatStat(stats?.wordCount)}</strong> visible words</span><span><strong>{stats?.title ? 'Present' : '—'}</strong> page title</span><span><strong>{stats?.source === 'live' ? 'Fetched' : 'Fixture'}</strong> evidence source</span></div></Card></div>
    <section className="audit-stat-grid" aria-label="Website statistics"><Card><span className="stat-icon">Aa</span><strong>{formatStat(stats?.htmlBytes, ' bytes')}</strong><small>Fetched HTML size</small></Card><Card><span className="stat-icon">◈</span><strong>{formatStat(stats?.imageCount)}</strong><small>Images detected</small></Card><Card><span className="stat-icon">↗</span><strong>{formatStat(stats?.linkCount)}</strong><small>Links detected</small></Card><Card><span className="stat-icon">↗</span><strong>{formatStat(stats?.externalLinkCount)}</strong><small>External links</small></Card><Card><span className="stat-icon">H</span><strong>{formatStat(stats?.headingCount)}</strong><small>Headings detected</small></Card><Card><span className="stat-icon">JS</span><strong>{formatStat(stats?.scriptCount)}</strong><small>Scripts detected</small></Card><Card><span className="stat-icon">▣</span><strong>{formatStat(stats?.formCount)}</strong><small>Forms detected</small></Card><Card><span className="stat-icon">✓</span><strong>{formatStat(stats?.buttonCount)}</strong><small>Buttons detected</small></Card></section>
    </div>
    </details>
  </div>
}