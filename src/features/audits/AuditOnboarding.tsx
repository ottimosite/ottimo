import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Button, Card } from '../../components/ui'
import { isValidUrl, normaliseUrl } from '../../lib/validation'
import { localRepository } from '../../services/local-repository'
import { ServerAuditProvider } from '../../services/server-audit'
import type { Audit, Website } from '../../types/domain'
import type { AuditCategory } from '../../audit-engine'

type Goal = AuditCategory | 'everything'
const goalOptions: { id: Goal; label: string; description: string }[] = [
  { id: 'performance', label: 'Website speed', description: 'Loading, responsiveness and Core Web Vitals.' },
  { id: 'seo', label: 'Search visibility', description: 'Crawlability, metadata, structure and indexability.' },
  { id: 'accessibility', label: 'Accessibility', description: 'Inclusive structure, navigation and content.' },
  { id: 'technical', label: 'Technical health', description: 'Links, resources, redirects and site integrity.' },
  { id: 'ai', label: 'AI readiness', description: 'Structured data, machine-readable content and AI crawler access.' },
  { id: 'everything', label: 'Full live audit', description: 'Measure every audit area currently supported by the live engine.' },
]

export function AuditOnboarding() {
  const location = useLocation()
  const navigate = useNavigate()
  const params = useMemo(() => new URLSearchParams(location.search), [location.search])
  const requestedUrl = params.get('url') ?? ''
  const requestedWebsiteId = params.get('website') ?? ''
  const requestedAuditId = params.get('audit') ?? ''
  const e2eMode = import.meta.env.MODE === 'e2e'

  // The website list comes from the server: pre-filling from the local demo
  // repository sent users to audit URLs the server had never heard of, and
  // the audit then failed with "not part of your workspace".
  const [serverData, setServerData] = useState<{ audits: Audit[]; websites: Website[] } | null>(null)

  useEffect(() => {
    if (e2eMode) return
    let cancelled = false
    void new ServerAuditProvider().listAudits()
      .then(result => { if (!cancelled) setServerData(result) })
      .catch(() => { if (!cancelled) setServerData({ audits: [], websites: [] }) })
    return () => { cancelled = true }
  }, [e2eMode])

  const resolvedWebsite = useMemo(() => {
    if (e2eMode) {
      if (requestedWebsiteId) return localRepository.findWebsite(requestedWebsiteId)
      if (requestedAuditId) {
        const audit = localRepository.findAudit(requestedAuditId)
        return audit ? localRepository.websiteForAudit(audit) : undefined
      }
      return undefined
    }
    if (!serverData) return undefined
    if (requestedWebsiteId) return serverData.websites.find(item => item.id === requestedWebsiteId)
    if (requestedAuditId) {
      const audit = serverData.audits.find(item => item.id === requestedAuditId)
      return audit ? serverData.websites.find(item => item.id === audit.websiteId) : undefined
    }
    return undefined
  }, [e2eMode, requestedAuditId, requestedWebsiteId, serverData])

  // A re-audit link carries the audit id: prefill its URL even when the
  // website record itself is not in the list (the run step creates it).
  const resolvedAuditUrl = useMemo(() => {
    if (!requestedAuditId || resolvedWebsite) return ''
    const audit = e2eMode
      ? localRepository.findAudit(requestedAuditId)
      : serverData?.audits.find(item => item.id === requestedAuditId)
    return audit ? normaliseUrl(audit.url) : ''
  }, [e2eMode, requestedAuditId, resolvedWebsite, serverData])

  const [url, setUrl] = useState(() => normaliseUrl(requestedUrl))
  const initialUrlRef = useRef(normaliseUrl(requestedUrl))
  const prefillUrl = resolvedWebsite ? normaliseUrl(resolvedWebsite.url) : resolvedAuditUrl
  useEffect(() => {
    // Adopt the resolved website once the server list arrives, unless the
    // user has already typed a different URL.
    if (prefillUrl && url === initialUrlRef.current) setUrl(prefillUrl)
  }, [prefillUrl, url])
  const [goals, setGoals] = useState<Goal[]>(['everything'])
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [error, setError] = useState('')

  const selectedCategories = useMemo<AuditCategory[] | undefined>(
    () => goals.includes('everything') ? undefined : goals.filter((goal): goal is AuditCategory => goal !== 'everything'),
    [goals],
  )

  const toggleGoal = (goal: Goal) => {
    if (goal === 'everything') return setGoals(['everything'])
    setGoals(current => {
      const withoutEverything = current.filter(item => item !== 'everything')
      const next = withoutEverything.includes(goal) ? withoutEverything.filter(item => item !== goal) : [...withoutEverything, goal]
      return next.length ? next : ['everything']
    })
  }

  const startAudit = () => {
    const normalised = normaliseUrl(url)
    if (!isValidUrl(normalised)) {
      setError('Enter a valid website address, such as https://example.com.')
      return
    }
    setError('')
    const query = new URLSearchParams({ url: normalised })
    if (selectedCategories) query.set('categories', selectedCategories.join(','))
    navigate('/app/audits/new/run?' + query.toString())
  }

  const isSavedWebsite = Boolean(resolvedWebsite)
  const hasRequestedWebsite = Boolean(requestedUrl || requestedWebsiteId || requestedAuditId)
  const websiteHeading = isSavedWebsite ? 'Check this website again.' : hasRequestedWebsite ? 'Review this website.' : 'Start with your website.'
  const websiteCopy = isSavedWebsite || hasRequestedWebsite
    ? 'Confirm the website and choose what you want to investigate.'
    : 'Give Ottimo a public URL. You can run the full live audit or focus on one area currently measured.'

  return <div className="onboarding">
    <div className="onboarding-intro">
      <span className="eyebrow">{isSavedWebsite ? 'Website audit' : hasRequestedWebsite ? 'Audit setup' : 'New audit'} · 1 of 2</span>
      <h1>{websiteHeading}</h1>
      <p>{websiteCopy}</p>
      <div className="onboarding-progress" aria-label="Audit setup progress"><span className="active">1 <b>Website</b></span><i aria-hidden="true" /><span>2 <b>Focus</b></span></div>
    </div>

    <Card className="onboarding-card onboarding-card-single">
      <div className="onboarding-section">
        <div className="onboarding-section-heading">
          <div><span className="eyebrow">Step 1</span><h2>Which website should we inspect?</h2></div>
          {isSavedWebsite ? <span className="optional-tag">Saved website</span> : null}
        </div>
        <label htmlFor="website-url" className="sr-only">Website URL</label>
        <input id="website-url" autoFocus={!resolvedWebsite} inputMode="url" autoComplete="url" placeholder="https://example.com" value={url} onChange={event => { setUrl(event.target.value); setError('') }} onKeyDown={event => { if (event.key === 'Enter') startAudit() }} aria-invalid={Boolean(error)} aria-describedby={error ? 'url-error' : 'url-help'} />
        {error ? <p id="url-error" className="error" role="alert">{error}</p> : <p id="url-help" className="muted">Use a public website address. You can enter a domain without https:// and Ottimo will normalise it.</p>}
      </div>

      <div className="onboarding-divider" />

      <div className="onboarding-section">
        <div className="onboarding-section-heading">
          <div><span className="eyebrow">Step 2 · optional</span><h2>What do you want to investigate?</h2></div>
          <button type="button" className="btn btn-ghost" aria-expanded={showAdvanced} onClick={() => setShowAdvanced(value => !value)}>{showAdvanced ? 'Hide options' : 'Advanced options'}</button>
        </div>
        <p className="muted onboarding-future">The full live audit covers all four areas currently supported. Choose a focus only when you already know what you want to investigate.</p>
        <p className="muted onboarding-future">Live audits currently measure performance, search visibility, accessibility, AI readiness and technical quality. Usability is planned for future live measurement.</p>
        {showAdvanced && <fieldset className="goal-grid">
          <legend className="sr-only">Audit priorities</legend>
          {goalOptions.map(goal => {
            const selected = goals.includes(goal.id)
            return <button type="button" key={goal.id} className={selected ? 'goal-card selected' : 'goal-card'} aria-pressed={selected} onClick={() => toggleGoal(goal.id)}>
              <span className="goal-check" aria-hidden="true">{selected ? '✓' : ''}</span><strong>{goal.label}</strong><span>{goal.description}</span>
            </button>
          })}
        </fieldset>}
      </div>

      <div className="onboarding-summary">
        <strong>{goals.includes('everything') ? 'Full live website audit' : goals.length + ' focus ' + (goals.length === 1 ? 'area' : 'areas')}</strong>
        <span>{isSavedWebsite ? 'The result will be added to this website’s history.' : 'A website record will be created automatically when you run the audit.'}</span>
      </div>
      <div className="onboarding-reassurance" role="note"><strong>What happens next</strong><span>Ottimo validates the URL, discovers what it can access, analyses the available evidence and shows you the findings and recommended next actions.</span></div>

      <div className="onboarding-actions onboarding-actions-primary">
        <Button onClick={startAudit}>Continue to audit <span aria-hidden="true">→</span></Button>
      </div>
    </Card>
  </div>
}
