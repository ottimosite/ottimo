import type { Audit, OptimizationAction } from '../../types/domain'
import { blockingDependencies } from '../../audit-engine/action-dependencies'
import { pluralise } from '../../lib/format'

interface Props {
  audit: Audit
  actions: OptimizationAction[]
}

const phaseLabels = ['Understand', 'Decide', 'Act', 'Verify', 'Compare'] as const

export function AuditCommandCentre2({ audit, actions }: Props) {
  const health = audit.health?.score
  const coverage = audit.healthModel?.categoryCoverage
  const coverageValues = coverage ? Object.values(coverage) : []
  const measuredCategories = coverageValues.filter(value => value === 'measured').length
  const evidenceMeasured = audit.issues.filter(issue => issue.evidence?.status === 'measured').length
  const ready = actions.filter(action => action.lifecycleStatus === 'planned' && !blockingDependencies(actions, action).some(item => item.lifecycleStatus !== 'resolved')).length
  const active = actions.filter(action => action.lifecycleStatus === 'in_progress' || action.lifecycleStatus === 'verification').length
  const blocked = actions.filter(action => blockingDependencies(actions, action).some(item => item.lifecycleStatus !== 'resolved')).length
  const verified = audit.verifications?.filter(item => item.status === 'verified').length ?? 0
  const verificationFailed = audit.verifications?.filter(item => item.status === 'failed').length ?? 0
  const changed = audit.comparison ? audit.comparison.newFindings + audit.comparison.regressed : undefined

  // One target per step (M8): Understand points at the evidence
  // explorer, Decide and Act at the action queue, Verify and Compare at
  // the changes section — but that section is hidden when there is no
  // comparison (M11), so those two steps are plain text, not links.
  const changesTarget = audit.comparison ? 'audit-changes' : null
  const phaseTargets: Array<string | null> = ['evidence-explorer', 'audit-action-queue', 'audit-action-queue', changesTarget, changesTarget]

  return <section className="audit-centre-v2" aria-labelledby="audit-centre-heading">
    <header className="audit-centre-v2__hero">
      <div>
        <span className="eyebrow">Command centre</span>
        <h2 id="audit-centre-heading">Know what matters. Know what to do next.</h2>
        <p>Use this cockpit to orient yourself in the audit. Summary values come only from recorded evidence, actions, verification results and audit comparison data.</p>
      </div>
      <div className="audit-centre-v2__health" aria-label="Current audit health">
        <span>Health</span>
        <strong>{health === undefined ? '—' : health + '/100'}</strong>
        <small>{audit.health?.status === 'not-measured' ? 'Not measured' : audit.health?.status ?? 'Evidence available'}</small>
      </div>
    </header>

    <nav className="audit-centre-v2__steps" aria-label="Audit stages">
      {phaseLabels.map((phase, index) => {
        const target = phaseTargets[index]
        const inner = <><span>{index + 1}</span><strong>{phase}</strong></>
        return target
          ? <a href={`#${target}`} key={phase}>{inner}</a>
          : <span className="audit-centre-v2__step--plain" key={phase}>{inner}</span>
      })}
    </nav>

    <div className="audit-centre-v2__summary" aria-label="Audit decision summary">
      <a href="#evidence-explorer"><span>Evidence</span><strong>{evidenceMeasured} {pluralise(evidenceMeasured, 'finding')}</strong><small>with evidence attached</small></a>
      <a href="#evidence-explorer"><span>Coverage</span><strong>{coverage ? `${measuredCategories} of ${coverageValues.length}` : '—'}</strong><small>{coverage ? 'categories measured' : 'Category coverage unavailable'}</small></a>
      <a href="#audit-action-queue"><span>Priority actions</span><strong>{actions.length} {pluralise(actions.length, 'priority action')}</strong><small>ranked by priority score</small></a>
      <a href="#audit-action-queue"><span>Ready</span><strong>{ready} of {actions.length} ready</strong><small>{blocked} blocked · {active} in progress</small></a>
      {changesTarget
        ? <a href={`#${changesTarget}`}><span>Verified</span><strong>{verified}</strong><small>{verificationFailed} failed · {audit.verifications?.length ?? 0} results</small></a>
        : <span><span>Verified</span><strong>{verified}</strong><small>{verificationFailed} failed · {audit.verifications?.length ?? 0} results</small></span>}
      {changesTarget
        ? <a href={`#${changesTarget}`}><span>Change</span><strong>{changed === undefined ? '—' : changed}</strong><small>New or regressed</small></a>
        : <span><span>Change</span><strong>—</strong><small>No previous audit to compare with</small></span>}
    </div>

    <div className="audit-centre-v2__guidance">
      <div>
        <span className="eyebrow">Decision path</span>
        <h3>Start with evidence, then move the highest-value work forward.</h3>
      </div>
      <div className="audit-centre-v2__guidance-links">
        <a className="audit-centre-v2__link" href="#evidence-explorer">Inspect evidence →</a>
        <a className="audit-centre-v2__link" href="#audit-action-queue">Review actions →</a>
        {changesTarget && <a className="audit-centre-v2__link" href={`#${changesTarget}`}>Check verification →</a>}
      </div>
    </div>
  </section>
}
