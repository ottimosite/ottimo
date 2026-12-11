import { useState } from 'react'
import { categoryLabels } from '../../data/mock'
import { Card, Badge } from '../../components/ui'
import type { Audit, AuditIssue } from '../../types/domain'
import { truncateEvidenceDetails } from '../../lib/audit-display'

/**
 * What a stored evidence value actually measures (M12). The stored
 * record keeps only {status, value, unit, source, details} — no kind —
 * so the label has to come from what the engine is known to store:
 * axe-core values are violation impacts, numbers with a unit are
 * measured values in that unit, and a bare 100–599 integer under an
 * HTTP-titled finding is the document status code. Anything that cannot
 * be named honestly is dropped rather than shown as a bare number.
 */
function observedValueLabel(issue: AuditIssue): { label: string; text: string } | null {
  const evidence = issue.evidence
  if (!evidence || evidence.status !== 'measured' || evidence.value === undefined) return null
  const value = evidence.value
  if (evidence.source === 'axe-core' && typeof value === 'string') return { label: 'Severity', text: value }
  if (typeof value === 'number') {
    if (evidence.unit === 'ms') return { label: 'Measured value', text: `${Math.round(value)} ms` }
    if (evidence.unit) return { label: 'Measured value', text: `${Number.isInteger(value) ? value : value.toFixed(3)} ${evidence.unit}` }
    if (Number.isInteger(value) && value >= 100 && value < 600 && /http/i.test(issue.title)) return { label: 'Status code', text: String(value) }
  }
  return null
}

// The eight observation kinds the health model records (M12), with the
// plain-language name each is shown under. Unknown kinds are dropped,
// not rendered as raw engine keys.
const observationLabels: Record<string, { name: string; format: (value: string | number | boolean | undefined) => string | null }> = {
  'performance.lcp': { name: 'Largest Contentful Paint', format: value => typeof value === 'number' ? `${Math.round(value)} ms` : null },
  'performance.fcp': { name: 'First Contentful Paint', format: value => typeof value === 'number' ? `${Math.round(value)} ms` : null },
  'performance.cls': { name: 'Layout shift (CLS)', format: value => typeof value === 'number' ? value.toFixed(3) : null },
  'performance.inp': { name: 'Interaction to Next Paint', format: value => typeof value === 'number' ? `${Math.round(value)} ms` : null },
  'performance.ttfb': { name: 'Time to First Byte', format: value => typeof value === 'number' ? `${Math.round(value)} ms` : null },
  'search.readiness': { name: 'Page title', format: value => typeof value === 'boolean' ? (value ? 'present' : 'missing') : null },
  'search.meta-description': { name: 'Meta description', format: value => typeof value === 'boolean' ? (value ? 'present' : 'missing') : null },
  'search.canonical': { name: 'Canonical', format: value => typeof value === 'boolean' ? (value ? 'present' : 'missing') : null },
}

function observationPageLabel(audit: Audit, pageUrl: string): string {
  const page = audit.healthModel?.pages.find(item => item.url === pageUrl)
  if (page?.title) return page.title
  try {
    const path = new URL(pageUrl).pathname
    return path === '/' ? 'home page' : path
  } catch {
    return pageUrl
  }
}

function EvidenceItem({ issue, audit }: { issue: AuditIssue; audit: Audit }) {
  const pages = issue.affectedPages ?? []
  const resources = issue.affectedResources ?? []
  const evidence = issue.evidence
  const observedValue = observedValueLabel(issue)
  const observations = (audit.healthModel?.observations.filter(observation => typeof observation.pageUrl === 'string' && pages.includes(observation.pageUrl)).slice(0, 6) ?? [])
    .map(observation => {
      const entry = observationLabels[observation.kind]
      const text = entry?.format(observation.value)
      return entry && text !== null && observation.pageUrl ? { id: observation.id, name: entry.name, text, page: observationPageLabel(audit, observation.pageUrl) } : null
    })
    .filter((item): item is { id: string; name: string; text: string; page: string } => item !== null)
  return <article className="evidence-explorer__item">
    <div className="evidence-explorer__item-head">
      <div>
        <Badge tone={issue.severity}>{issue.severity}</Badge>
        <span className="muted"> {categoryLabels[issue.category]}</span>
        <h3>{issue.title}</h3>
      </div>
      <span className={`evidence-status evidence-status--${evidence?.status ?? 'unavailable'}`}>{evidence?.status ?? 'unavailable'}</span>
    </div>
    <p>{issue.summary}</p>
    <div className="evidence-explorer__facts">
      <span><strong>{pages.length}</strong> affected page{pages.length === 1 ? '' : 's'}</span>
      <span><strong>{resources.length}</strong> affected resource{resources.length === 1 ? '' : 's'}</span>
      <span><strong>{issue.evidenceCount ?? 0}</strong> evidence item{issue.evidenceCount === 1 ? '' : 's'}</span>
    </div>
    <details>
      <summary>Inspect supporting evidence</summary>
      <div className="evidence-explorer__detail">
        {observedValue && <div><strong>{observedValue.label}</strong><span>{observedValue.text}</span></div>}
        <div><strong>Source</strong><span>{evidence?.source ?? 'Unavailable'}</span></div>
        {evidence?.observedAt && <div><strong>Observed</strong><span>{evidence.observedAt}</span></div>}
        <div><strong>Detail</strong>{evidence?.details && evidence.details.length > 600
          ? <details><summary>{truncateEvidenceDetails(evidence.details)} Show full detail</summary><p>{evidence.details}</p></details>
          : <span>{evidence?.details ?? 'Supporting evidence details were not retained in this audit record.'}</span>}</div>
        {pages.length > 0 && <div><strong>Affected pages</strong><ul>{pages.slice(0, 8).map(page => <li key={page}><code>{page}</code></li>)}</ul>{pages.length > 8 && <small>+ {pages.length - 8} more pages</small>}</div>}
        {resources.length > 0 && <div><strong>Affected resources</strong><ul>{resources.slice(0, 8).map(resource => <li key={resource}><code>{resource}</code></li>)}</ul>{resources.length > 8 && <small>+ {resources.length - 8} more resources</small>}</div>}
        {observations.length > 0 && <div><strong>Related measurements</strong><ul>{observations.map(observation => <li key={observation.id}>{observation.name} — {observation.text} — {observation.page}</li>)}</ul></div>}
      </div>
    </details>
  </article>
}

export function EvidenceExplorer({ audit }: { audit: Audit }) {
  const [scope, setScope] = useState<'all' | 'resource' | 'page'>('all')
  const issues = audit.issues.filter(issue => scope === 'all' || (scope === 'resource' ? (issue.affectedResources?.length ?? 0) > 0 : (issue.affectedPages?.length ?? 0) > 0))
  const measured = issues.filter(issue => issue.evidence?.status === 'measured').length
  const inferred = issues.filter(issue => issue.evidence?.status === 'inferred').length
  const unavailable = issues.filter(issue => !issue.evidence || issue.evidence.status === 'unavailable').length
  return <section className="card evidence-explorer" id="evidence-explorer">
    <div className="section-head">
      <div><span className="eyebrow">Evidence explorer</span><h2>Why was this finding reported?</h2><p className="section-subtitle">Trace a finding to its recorded evidence, affected pages and resources. Ottimo only shows what the audit actually retained.</p></div>
      <span className="standard-tag">{measured} measured</span>
    </div>
    <div className="evidence-explorer__toolbar" role="group" aria-label="Evidence scope">
      {(['all', 'page', 'resource'] as const).map(value => <button key={value} className={scope === value ? 'active' : ''} onClick={() => setScope(value)}>{value === 'all' ? 'All findings' : `${value}-scoped`}</button>)}
    </div>
    <div className="evidence-explorer__summary"><span><strong>{measured}</strong> measured</span><span><strong>{inferred}</strong> inferred</span><span><strong>{unavailable}</strong> unavailable</span></div>
    <div className="evidence-explorer__list">
      {issues.length ? issues.slice(0, 10).map(issue => <EvidenceItem key={issue.id} issue={issue} audit={audit} />) : <p className="muted">No findings match this evidence scope.</p>}
    </div>
    {issues.length > 10 && <small className="muted">Showing the first 10 findings. Use Full findings below for the complete audit list.</small>}
  </section>
}
