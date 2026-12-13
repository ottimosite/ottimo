import { useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import type { Audit } from '@ottimo/contracts'
import { analyseWithSafeguards, buildAIContext, MockAIProvider, RemoteAIProvider, type AIAnalysis } from '../../services/ai'
import { resourceDetail } from '../../lib/audit-display'
import { Card } from '@ottimo/components'

/**
 * Distinct dropdown label: identical finding titles (e.g. one image-alt
 * finding per image) are told apart by their first affected resource,
 * like IssueTable rows since Batch C, or by affected-page count.
 */
function findingOptionLabel(issue: Audit['issues'][number]): string {
  const detail = resourceDetail(issue.affectedResources)
  if (detail) return `${issue.title} — ${detail}`
  const pageCount = issue.affectedPages?.length ?? 0
  return pageCount > 1 ? `${issue.title} — ${pageCount} pages` : issue.title
}

/**
 * Labels for every candidate, guaranteed distinct: findings that still
 * collide after resource/page-count detail (same title, same resource,
 * or no detail at all) get an occurrence suffix — "(2)", "(3)" — so no
 * two dropdown rows ever read identically.
 */
function findingOptionLabels(issues: Audit['issues']): Map<string, string> {
  const seen = new Map<string, number>()
  const labels = new Map<string, string>()
  for (const issue of issues) {
    const base = findingOptionLabel(issue)
    const count = (seen.get(base) ?? 0) + 1
    seen.set(base, count)
    labels.set(issue.id, count > 1 ? `${base} (${count})` : base)
  }
  return labels
}

export function AIDecisionPanel({ audit }: { audit: Audit }) {
  const candidates = useMemo(() => audit.issues.filter(issue => issue.status !== 'resolved'), [audit.issues])
  const location = useLocation()
  const requestedIssueId = new URLSearchParams(location.search).get('finding')
  const [issueId, setIssueId] = useState(() => requestedIssueId && candidates.some(issue => issue.id === requestedIssueId) ? requestedIssueId : (candidates[0]?.id ?? ''))
  const [analysis, setAnalysis] = useState<AIAnalysis>()
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle')
  const [source, setSource] = useState<'live-ai' | 'standard-guidance'>('standard-guidance')
  const optionLabels = useMemo(() => findingOptionLabels(candidates), [candidates])
  const selectedIssue = candidates.find(issue => issue.id === issueId)
  const analysisEvidence = useMemo(() => {
    if (!analysis || !selectedIssue) return []
    const context = buildAIContext({ ...audit, issues: [selectedIssue], actions: audit.actions?.filter(action => action.issueId === selectedIssue.id) ?? [] })
    const ids = new Set(analysis.explanation.evidenceIds)
    return context.evidence.filter(item => ids.has(item.id))
  }, [analysis, audit, selectedIssue])

  async function requestGuidance() {
    if (!selectedIssue) return
    setState('loading')
    setAnalysis(undefined)
    const focusedAudit = { ...audit, issues: [selectedIssue], actions: audit.actions?.filter(action => action.issueId === selectedIssue.id) ?? [] }
    const context = buildAIContext(focusedAudit)
    // Live guidance via the ai-explain function when configured; until the
    // OpenRouter key exists (or on any failure) this is exactly the
    // previous canned guidance.
    const live = await analyseWithSafeguards(new RemoteAIProvider(), context)
    const result = live ?? await analyseWithSafeguards(new MockAIProvider(), context)
    setSource(live ? 'live-ai' : 'standard-guidance')
    if (!result) { setState('unavailable'); return }
    setAnalysis(result)
    setState('ready')
  }

  return <Card className="ai-decision-panel" id="ai-decision" aria-labelledby="ai-decision-heading">
    <div className="section-head"><div>{source === 'live-ai' && state === 'ready' ? <span className="eyebrow">Evidence-grounded AI</span> : <span className="eyebrow">Evidence-based guidance</span>}<h2 id="ai-decision-heading">Understand the next step</h2></div><span className="standard-tag">Bounded guidance</span></div>
    <p className="performance-intro">Ottimo can explain an existing finding using supplied audit evidence. Guidance is a proposal, not a new measurement or acquisition claim.</p>
    {candidates.length ? <div className="ai-decision-controls">
      <label htmlFor="ai-finding">Finding to explain</label>
      <select id="ai-finding" value={issueId} onChange={event => { setIssueId(event.target.value); setAnalysis(undefined); setState('idle') }}>
        {candidates.map(issue => <option value={issue.id} key={issue.id}>{optionLabels.get(issue.id)}</option>)}
      </select>
      <button className="btn btn-primary" type="button" onClick={requestGuidance} disabled={state === 'loading'}>{state === 'loading' ? 'Preparing guidance…' : 'Explain with evidence'}</button>
    </div> : <p className="muted">There are no unresolved findings available for AI guidance.</p>}
    {selectedIssue && <p className="ai-decision-context"><strong>Selected finding:</strong> {selectedIssue.title}</p>}
    {state === 'unavailable' && <p className="ai-decision-status" role="status">AI guidance is unavailable for this evidence set. The audit itself remains fully usable.</p>}
    {analysis && state === 'ready' && <div className="ai-decision-result" aria-live="polite">
      {source === 'standard-guidance' && <p className="ai-decision-status" role="status">Live AI guidance is unavailable right now, so this is Ottimo's standard guidance from the supplied evidence — not AI-generated.</p>}
      <div className="ai-decision-block"><span className="ai-decision-label">{source === 'live-ai' ? 'Evidence-backed AI explanation' : 'Standard guidance (not AI-generated)'}</span><p>{analysis.explanation.text}</p><small>{analysis.explanation.evidenceIds.length} evidence reference{analysis.explanation.evidenceIds.length === 1 ? '' : 's'} supplied</small>
        {analysisEvidence.length > 0 && <details className="ai-evidence-details"><summary>Inspect supplied evidence</summary><div className="ai-evidence-list">{analysisEvidence.map(item => <div key={item.id}><strong>{item.sourceId}</strong><span>{item.status}{item.value !== undefined ? ` · ${item.value}${item.unit ? ` ${item.unit}` : ''}` : ''}</span><small>{item.source ?? 'Audit evidence'}{item.observedAt ? ` · ${item.observedAt}` : ''}</small></div>)}</div></details>}
      </div>
      <div className="ai-decision-block ai-decision-proposal"><span className="ai-decision-label">Proposal</span><p>{analysis.nextStep.text}</p><small>Proposal only · verify against the audit evidence before implementation.</small></div>
    </div>}
  </Card>
}
