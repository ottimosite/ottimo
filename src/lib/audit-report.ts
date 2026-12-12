import type { Audit, AuditIssue } from '@ottimo/contracts'
import { auditCoverage } from './audit-coverage'
import { formatDateTime, formatDuration } from './format'
import {
  AUDIT_CATEGORY_LABELS,
  buildCheckSummaryGroups,
  buildExecutiveSummaryText,
  checkCountsLine,
  checkCriterionLabel,
  joinLabels,
  resourceDetail,
  sortIssuesByPriority,
  truncateDisplayUrl,
  truncateEvidenceDetails,
} from './audit-display'

const escapeHtml = (value: string | number | undefined) =>
  String(value ?? '—')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')

const pluralSuffix = (count: number) => (count === 1 ? '' : 's')

/**
 * Executive summary: the audit page's longer summary, word for word,
 * from the shared builder in audit-display.ts. The export summarises
 * the same open-issue set as the page; only the lens label style
 * differs ("SEO" here, "Search" on the page).
 */
function executiveSummary(audit: Audit, websiteName: string): string {
  const openIssues = audit.issues.filter(issue => issue.status !== 'resolved')
  const { measuredPageCount, failedPageCount, coverageTotal } = auditCoverage(audit)
  const text = buildExecutiveSummaryText(audit, openIssues, {
    websiteName,
    labelStyle: 'export',
    measuredPageCount,
    failedPageCount,
    coverageTotal,
  })
  const topList = text.topItems.length
    ? `<h3>Fix first</h3><ol>${text.topItems.map(item => `<li><strong>${escapeHtml(item.title)} — ${escapeHtml(item.severity)} severity.${item.pageCount ? ` Found on ${item.pageCount} page${pluralSuffix(item.pageCount)}.` : ''}</strong>${item.description ? ` ${escapeHtml(item.description)}` : ''}</li>`).join('')}</ol>`
    : '<p>No open findings were recorded.</p>'
  const fineLine = text.fineLine || text.checksLine
    ? `<p><strong>What is fine:</strong> ${escapeHtml([text.fineLine, text.checksLine].filter(Boolean).join(' '))}</p>`
    : ''
  const unmeasuredLine = text.unmeasuredParts.length
    ? `<p><strong>What was not measured:</strong> ${escapeHtml(text.unmeasuredParts.join(' '))}</p>`
    : ''
  return `<p><strong>${escapeHtml(text.scoreLine)}</strong></p>${topList}${fineLine}${unmeasuredLine}`
}

/**
 * Coverage line for the report header. Unlike auditCoverage's coverageNote,
 * which is null for complete runs, this always says how much of the site the
 * audit actually measured — the discovered total when it is recorded, the
 * measured count alone for old audits without discovery stats, and a plain
 * statement when nothing was measured. The reason suffixes reuse
 * auditCoverage's wording so the export can never drift from the workspace
 * and shared reports.
 */
function coverageLine(audit: Audit): string {
  const { measuredPageCount, failedPageCount, discoveredPageCount, truncated } = auditCoverage(audit)
  if (measuredPageCount === 0) return 'No pages were measured.'
  if (typeof discoveredPageCount === 'number') {
    let line = `Based on ${measuredPageCount} of ${discoveredPageCount} pages`
    if (truncated && failedPageCount > 0) line += ` — ${failedPageCount} page${pluralSuffix(failedPageCount)} couldn’t be measured, and the crawl stopped at the page limit.`
    else if (truncated) line += ` — the crawl stopped at the page limit, so ${discoveredPageCount - measuredPageCount} page${pluralSuffix(discoveredPageCount - measuredPageCount)} weren’t measured.`
    else if (failedPageCount > 0) line += ` — ${failedPageCount} page${pluralSuffix(failedPageCount)} couldn’t be measured.`
    return line
  }
  if (failedPageCount > 0) return `Based on ${measuredPageCount} of ${measuredPageCount + failedPageCount} pages — ${failedPageCount} page${pluralSuffix(failedPageCount)} couldn’t be measured.`
  return `${measuredPageCount} pages measured`
}

/**
 * Technology fingerprint section. Reads the same source as the app's
 * "What powers this site" card (IntelligencePanel in AuditOverview.tsx):
 * stats.discovery.technologySignals for the list and
 * stats.discovery.technologySummary.signals.length for the unique-signal
 * count, so the export can never disagree with the workspace view. The
 * other copies of the signals — stats.technologySignals (first page only)
 * and healthModel.siteIntelligence.technology.signals (a parallel copy
 * built from the same per-page signals) — are deliberately not used here.
 * Old audits without stats fall back to the app's empty state.
 */
function technologySection(audit: Audit): string {
  const technologies = audit.stats?.discovery?.technologySignals ?? []
  if (!technologies.length) return '<h2>Technology fingerprint</h2><p class="muted">No technology could be identified confidently from the rendered pages.</p>'
  const uniqueCount = audit.stats?.discovery?.technologySummary?.signals.length ?? technologies.length
  const signalRows = technologies.map(signal => `
    <li><strong>${escapeHtml(signal.name)}</strong> <span class="muted">${escapeHtml(signal.category)} · ${escapeHtml(signal.confidence)} confidence · ${escapeHtml(signal.evidence)}</span></li>`).join('')
  return `<h2>Technology fingerprint</h2><ul>${signalRows}</ul><p class="muted">${uniqueCount} unique signals across the audited pages.</p>`
}


const formatVitalsMs = (value: number) => `${Math.round(value)} ms`

/** CLS is a plain number, shown with up to 3 decimals (matching the audit page) and no unit. */
const formatCls = (value: number) => `${Number(value.toFixed(3))}`

type VitalsMetricKey = 'lcpMs' | 'fcpMs' | 'ttfbMs' | 'cls' | 'inpMs'

const VITALS_METRICS: Array<{ key: VitalsMetricKey; label: string; format: (value: number) => string }> = [
  { key: 'lcpMs', label: 'LCP', format: formatVitalsMs },
  { key: 'cls', label: 'CLS', format: formatCls },
  { key: 'inpMs', label: 'INP', format: formatVitalsMs },
  { key: 'ttfbMs', label: 'TTFB', format: formatVitalsMs },
  { key: 'fcpMs', label: 'FCP', format: formatVitalsMs },
]

const VITALS_OBSERVATION_KINDS: Record<string, VitalsMetricKey> = {
  'performance.lcp': 'lcpMs',
  'performance.fcp': 'fcpMs',
  'performance.cls': 'cls',
  'performance.inp': 'inpMs',
  'performance.ttfb': 'ttfbMs',
}

/**
 * Web vitals section. Reads the site aggregates from
 * healthModel.siteIntelligence.performance (PerformanceSiteSummary, built
 * by summarisePerformance in src/audit-engine/site-intelligence.ts) — the
 * median and worst across the measured pages, with the worst page. It
 * deliberately does NOT use audit.stats.performance, which is the first
 * page only. summarisePerformance skips undefined values, so an absent
 * metric means it was not measured, and it renders "Not measured" rather
 * than staying silent. No thresholds or pass/fail verdicts are added here;
 * the findings already carry the judgement — this section shows values
 * only. All values are lab measurements from the audit's browser pass;
 * INP comes from the synthetic lab interaction pass, not from real users.
 * Per-page values come from healthModel.pages[].observations
 * (performance.lcp/fcp/cls/inp/ttfb, numeric and measured only); no
 * per-page number is ever derived from the site aggregate.
 */
function webVitalsSection(audit: Audit): string {
  const performance = audit.healthModel?.siteIntelligence?.performance
  const metricRows = VITALS_METRICS.map(({ key, label, format }) => {
    const summary = performance?.[key]
    if (!summary) return `<tr><td><strong>${label}</strong></td><td>Not measured</td><td>Not measured</td></tr>`
    const worst = summary.worstPage
      ? `${format(summary.worst)} · ${escapeHtml(truncateDisplayUrl(summary.worstPage))}`
      : format(summary.worst)
    return `<tr><td><strong>${label}</strong></td><td>${format(summary.median)}</td><td>${worst}</td></tr>`
  }).join('')
  const perPage = new Map<string, Partial<Record<VitalsMetricKey, number>>>()
  // Seed every measured page first: a page whose vitals observations are
  // all absent still belongs in the table with "Not measured" cells,
  // not silently omitted (9 rows for 10 measured pages).
  for (const page of audit.healthModel?.pages ?? []) {
    if (!perPage.has(page.url)) perPage.set(page.url, {})
  }
  for (const page of audit.healthModel?.pages ?? []) {
    for (const observation of page.observations ?? []) {
      const key = VITALS_OBSERVATION_KINDS[observation.kind]
      if (!key || observation.status !== 'measured' || typeof observation.value !== 'number') continue
      const row = perPage.get(page.url) ?? {}
      if (row[key] === undefined) row[key] = observation.value
      perPage.set(page.url, row)
    }
  }
  const perPageRows = [...perPage.entries()].map(([url, values]) => {
    const cells = VITALS_METRICS.map(({ key, format }) =>
      `<td>${values[key] === undefined ? 'Not measured' : format(values[key])}</td>`).join('')
    return `<tr><td>${escapeHtml(truncateDisplayUrl(url))}</td>${cells}</tr>`
  }).join('')
  return `<h2>Web vitals</h2><p class="muted">Lab measurements from the audit’s browser pass. Interaction to Next Paint (INP) is measured from the synthetic lab interaction pass, not from real users.</p><table><thead><tr><th>Metric</th><th>Median across measured pages</th><th>Worst page</th></tr></thead><tbody>${metricRows}</tbody></table>${perPageRows ? `<table><thead><tr><th>Page</th><th>LCP</th><th>CLS</th><th>INP</th><th>TTFB</th><th>FCP</th></tr></thead><tbody>${perPageRows}</tbody></table>` : ''}`
}

/**
 * Passed-checks inventory (item 8). Lists every check the audit ran,
 * grouped by lens, with honest per-page counts — including checks that
 * failed or were mixed, which are never presented as passed. The counts
 * come from audit.checkSummary, aggregated by toResult; an audit saved
 * before that field existed renders one honest line instead of an
 * invented list, and never crashes.
 */
function checkSummarySection(audit: Audit): string {
  const summary = audit.checkSummary
  if (summary === undefined) return '<h2>Checks passed</h2><p class="muted">Check results were not recorded for this audit.</p>'
  if (summary.length === 0) return '<h2>Checks passed</h2><p class="muted">No checks were recorded for this audit.</p>'
  const groupSections = buildCheckSummaryGroups(summary).map(({ category, entries }) => {
    const rows = entries.map(entry => `<li><strong>${escapeHtml(checkCriterionLabel(entry.criterion))}</strong> — ${escapeHtml(checkCountsLine(entry))}</li>`).join('')
    return `<h3>${escapeHtml(AUDIT_CATEGORY_LABELS[category])}</h3><ul>${rows}</ul>`
  }).join('')
  return `<h2>Checks passed</h2><p class="muted">Every check the audit ran, grouped by lens — including checks that failed or passed on only some pages.</p>${groupSections}`
}

export function buildAuditReportHtml(audit: Audit, websiteName?: string): string {
  const issues = sortIssuesByPriority(audit.issues)
  const actions = [...(audit.actions ?? [])].sort((a, b) => b.priorityScore - a.priorityScore)
  const comparison = audit.comparison
  const title = websiteName ?? audit.url
  const health = audit.health?.score === undefined ? 'Not measured' : `${audit.health.score}/100`
  const issueRows = issues.map(issue => `
    <article class="finding">
      <div><span class="pill ${escapeHtml(issue.severity)}">${escapeHtml(issue.severity)}</span> <span class="muted">${escapeHtml(AUDIT_CATEGORY_LABELS[issue.category])}</span></div>
      <h3>${escapeHtml(issue.title)}</h3>
      <p>${escapeHtml(issue.summary)}</p>
      <p><strong>Why it matters:</strong> ${escapeHtml(issue.impact)}</p>
      <p><strong>Recommended action:</strong> ${escapeHtml(issue.solution)}</p>
      <p class="evidence"><strong>Evidence:</strong> ${escapeHtml(issue.evidence?.status ?? 'unavailable')}${issue.evidence?.details ? ` · ${escapeHtml(truncateEvidenceDetails(issue.evidence.details))}` : ''}</p>
    </article>`).join('')
  const actionRows = actions.map(action => {
    const detail = resourceDetail(action.affectedResources)
    return `
    <tr><td><strong>${escapeHtml(action.title)}</strong>${detail ? `<br><span class="muted">${escapeHtml(detail)}</span>` : ''}<br><span class="muted">${escapeHtml(AUDIT_CATEGORY_LABELS[action.category])}</span></td><td>${escapeHtml(action.priorityScore)}</td><td>${escapeHtml(action.impact)}</td><td>${escapeHtml(action.effort)}</td><td>${escapeHtml(action.lifecycleStatus)}</td></tr>`
  }).join('')
  // Category-score changes carry scores, not severities; rendering them
  // in the severity column produced "— → —". They get the score delta
  // in a Detail column instead, mirroring the audit page Changes panel.
  const changeRows = comparison?.changes.filter(change => change.type !== 'unchanged').map(change => {
    const detail = change.previousSeverity && change.currentSeverity
      ? `Severity ${change.previousSeverity} → ${change.currentSeverity}`
      : change.previousScore !== undefined && change.currentScore !== undefined
        ? `Score ${change.previousScore} → ${change.currentScore}`
        : `Affects ${change.affectedPages.length} page${pluralSuffix(change.affectedPages.length)}`
    return `
    <tr><td>${escapeHtml(change.type)}</td><td>${escapeHtml(change.title)}</td><td>${escapeHtml(AUDIT_CATEGORY_LABELS[change.category])}</td><td>${escapeHtml(detail)}</td></tr>`
  }).join('') ?? ''
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ottimo audit report — ${escapeHtml(title)}</title>
<style>:root{font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#18221d;background:#f5f7ef}body{margin:0;padding:40px;background:#f5f7ef;line-height:1.55}main{max-width:980px;margin:auto;background:#fff;padding:48px;border:1px solid rgba(18,61,46,.16);border-radius:20px}h1,h2,h3{line-height:1.1;color:#123d2e}h1{font:normal 46px Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;margin:8px 0 12px}h2{font:normal 28px Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;margin-top:42px}.eyebrow{text-transform:uppercase;letter-spacing:.1em;font-size:11px;font-weight:900;color:#f05a3c}.meta,.muted{color:#6c776f}.coverage{margin:4px 0 0;font-weight:700;color:#123d2e}.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:30px 0}.metric{padding:18px;background:#f5f7ef;border-radius:12px}.metric strong{display:block;font-size:24px;color:#123d2e}.finding{padding:22px 0;border-top:1px solid #dfe5df}.pill{display:inline-block;padding:4px 8px;border-radius:999px;background:#e4f1df;font-size:12px;font-weight:800}.pill.critical,.pill.high{background:#fbe1db}.evidence{font-size:13px;color:#526158}table{width:100%;border-collapse:collapse;margin-top:18px}th,td{text-align:left;padding:11px;border-bottom:1px solid #dfe5df;vertical-align:top}th{color:#526158;font-size:12px;text-transform:uppercase;letter-spacing:.05em}.note{padding:16px;background:#e4f1df;border-radius:12px;margin-top:20px}footer{margin-top:48px;padding-top:20px;border-top:1px solid #dfe5df;font-size:12px;color:#6c776f}@media(max-width:700px){body{padding:12px}main{padding:26px}.summary{grid-template-columns:repeat(2,1fr)}h1{font-size:36px}}@media print{body{padding:0;background:#fff}main{border:0;padding:24px;max-width:none}.finding{break-inside:avoid}}</style></head>
<body><main><span class="eyebrow">Ottimo audit report</span><h1>${escapeHtml(title)}</h1><p class="meta">${escapeHtml(audit.url)} · Audited ${escapeHtml(formatDateTime(audit.createdAt))}</p><p class="coverage">${escapeHtml(coverageLine(audit))}</p>
<div class="summary"><div class="metric"><span class="muted">Health</span><strong>${escapeHtml(health)}</strong></div><div class="metric"><span class="muted">Findings</span><strong>${audit.issues.length}</strong></div><div class="metric"><span class="muted">Open findings</span><strong>${audit.issues.filter(issue => issue.status !== 'resolved').length}</strong></div><div class="metric"><span class="muted">Analysis</span><strong>${formatDuration(audit.durationMs)}</strong></div></div>
<h2>Executive summary</h2>${executiveSummary(audit, title)}
<div class="note"><strong>Audit basis:</strong> ${escapeHtml((audit.standards ?? []).join(' · ') || 'Standards not recorded')}</div>
${technologySection(audit)}
${webVitalsSection(audit)}
${checkSummarySection(audit)}
<h2>Priority actions</h2>${actions.length ? `<p>Overall severity combines how serious an issue is with how widely it occurs. A high-severity issue found on two or more pages counts as critical overall, and a medium-severity issue on five or more pages counts as high. Severity in the findings below describes a single occurrence; overall severity describes the site as a whole.</p><table><thead><tr><th>Action</th><th>Priority</th><th>Overall severity</th><th>Effort</th><th>Lifecycle</th></tr></thead><tbody>${actionRows}</tbody></table>` : '<p class="muted">No optimisation actions were recorded for this audit.</p>'}
<h2>Key findings</h2>${issueRows || '<p class="muted">No findings were recorded.</p>'}
${comparison ? `<h2>What changed since the previous audit?</h2><div class="summary"><div class="metric"><span class="muted">Resolved</span><strong>${comparison.resolved}</strong></div><div class="metric"><span class="muted">New</span><strong>${comparison.newFindings}</strong></div><div class="metric"><span class="muted">Improved</span><strong>${comparison.improved}</strong></div><div class="metric"><span class="muted">Regressed</span><strong>${comparison.regressed}</strong></div></div>${changeRows ? `<table><thead><tr><th>Change</th><th>Finding</th><th>Category</th><th>Detail</th></tr></thead><tbody>${changeRows}</tbody></table>` : '<p class="muted">No material changes were detected.</p>'}` : ''}
${audit.verifications?.length ? `<h2>Verification</h2><p>${audit.verifications.filter(item => item.status === 'verified').length} verified · ${audit.verifications.filter(item => item.status === 'failed').length} failed · ${audit.verifications.filter(item => item.status === 'inconclusive').length} inconclusive.</p>` : ''}
<footer>Generated by Ottimo from the saved audit evidence. Measurements are not supplemented with traffic, conversion or other external data unless those data are explicitly present in the audit.</footer></main></body></html>`
}

export function downloadAuditReport(audit: Audit, websiteName?: string): void {
  const html = buildAuditReportHtml(audit, websiteName)
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  const safeName = (websiteName ?? audit.url).replace(/^https?:\/\//, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'ottimo-audit'
  anchor.href = url
  anchor.download = `${safeName}-ottimo-audit.html`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
