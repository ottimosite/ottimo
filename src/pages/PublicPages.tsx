import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { SESSION_CACHE_KEY } from '../features/auth/AuthBoundary'
import { PLANS, type PlanId } from '../services/billing-plans'
import { CodeBlock, OttimoScope } from '@ottimo/components'
import { publicContent } from './public-content.mjs'
import { usePublicMetadata } from './use-public-metadata'

// All public copy comes from public-content.mjs, the single source shared
// with the static shell generator (scripts/generate-public-pages.mjs), so
// the mounted app and the pre-rendered shell cannot drift (S5). Plan
// names/prices/inclusions stay canonical in billing-plans.ts; the
// public-rendering e2e spec asserts the shell carries them.
const { coverage, evidenceModel, home, howItWorks, localSetup, pageCta, plannedCoverage, pricing } = publicContent

type PublicPath = '/how-it-works' | '/local-setup' | '/pricing'

function TrustRow() {
  return <section className="public-trust-row" aria-label="Ottimo product principles">
    {home.trust.map(({ title, body }) => <div key={title}><strong>{title}</strong><span>{body}</span></div>)}
  </section>
}

export function Home() {
  usePublicMetadata(home.metaTitle, home.description)
  const preview = home.preview

  return <div className="public-home lead-home">
    <section className="hero lead-hero">
      <div className="hero-kicker">{home.heroKicker}</div>
      <div className="lead-hero-grid">
        <div>
          <span className="eyebrow">{home.eyebrow}</span>
          <h1>{home.headingLead}<br /><em>{home.headingEmphasis}</em></h1>
          <p className="hero-copy">{home.heroCopy}</p>
          <div className="hero-actions">
            <a className="btn btn-primary" href={publicContent.chrome.cta.href}>{publicContent.chrome.cta.label} <span aria-hidden="true">↗</span></a>
            <a className="text-link" href={home.secondaryCta.href}>{home.secondaryCta.label}</a>
          </div>
          <div className="ethos">{home.ethos.map(line => <strong key={line}>{line}</strong>)}</div>
        </div>
        <div className="audit-preview audit-preview-product" aria-label="Illustrative Ottimo audit finding">
          <div className="audit-preview-top"><span className="eyebrow">{preview.eyebrow}</span><span className="preview-status">{preview.status}</span></div>
          <div className="preview-finding">
            <span className="preview-domain">{preview.domain}</span>
            <strong>{preview.title}</strong>
            <p>{preview.body}</p>
          </div>
          <div className="preview-evidence"><span>{preview.evidenceLabel}</span><b>{preview.evidenceValue}</b><small>{preview.evidenceSupport}</small></div>
          <div className="preview-action"><span>{preview.actionLabel}</span><strong>{preview.action}</strong></div>
          <p className="preview-note">{preview.note}</p>
          <Link className="preview-link" to={preview.linkHref}>{preview.linkLabel}</Link>
        </div>
      </div>
    </section>

    <TrustRow />

    <section className="education-strip">
      <div><span className="eyebrow">{home.education.eyebrow}</span><h2>{home.education.heading}</h2><p>{home.education.body}</p></div>
      <div className="education-steps">
        {home.education.steps.map(({ title, body }, index) => <article key={title}><b>0{index + 1}</b><h3>{title}</h3><p>{body}</p></article>)}
      </div>
    </section>

    <section className="method-section" id="method">
      <div className="method-lead"><span className="eyebrow">{home.method.eyebrow}</span><h2>{home.method.heading}</h2><p>{home.method.body}</p></div>
      <ol className="method-steps">
        {home.method.steps.map(({ title, body }, index) => <li key={title}><span>0{index + 1}</span><div><h3>{title}</h3><p>{body}</p></div></li>)}
      </ol>
    </section>

    <section className="coverage-section" id="coverage">
      <div className="section-intro"><span className="eyebrow">{home.coverageSection.eyebrow}</span><h2>{home.coverageSection.heading}</h2><p>{home.coverageSection.body}</p></div>
      <div className="coverage-grid">{coverage.map(({ title, body, status }, index) => <article className="coverage-item" key={title}><span>0{index + 1}</span><span className="eyebrow">{status}</span><h3>{title}</h3><p>{body}</p></article>)}</div>
      <div className="coverage-planned"><span className="eyebrow">{plannedCoverage.label}</span><p>{plannedCoverage.body}</p></div>
    </section>

    <section className="audit-output-section" aria-labelledby="audit-output-title">
      <div className="landing-section-inner">
        <div className="section-intro">
        <span className="eyebrow">{home.output.eyebrow}</span>
        <h2 id="audit-output-title">{home.output.heading}</h2>
        <p>{home.output.body}</p>
        </div>
        <div className="audit-output-grid">
        {home.output.items.map(({ title, body }, index) => <article key={title}><span>0{index + 1}</span><h3>{title}</h3><p>{body}</p></article>)}
        </div>
      </div>
    </section>

    <section className="principles-section">
      <div><span className="eyebrow">{home.principles.eyebrow}</span><h2>{home.principles.heading}</h2></div>
      <div className="principles-grid">
        {home.principles.items.map(({ title, body }) => <article key={title}><strong>{title}</strong><p>{body}</p></article>)}
      </div>
    </section>

    <section className="faq-section" aria-labelledby="faq-title">
      <div className="landing-section-inner">
        <div className="section-intro">
        <span className="eyebrow">{home.faq.eyebrow}</span>
        <h2 id="faq-title">{home.faq.heading}</h2>
        </div>
        <div className="faq-list">
        {home.faq.items.map(({ question, answer }) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
        </div>
      </div>
    </section>
  </div>
}

function PublicPageHero({ eyebrow, title, intro, children }: { eyebrow: string; title: string; intro: string; children?: ReactNode }) {
  return <div className="public-page-hero">
    <span className="eyebrow">{eyebrow}</span>
    <h1>{title}</h1>
    <p>{intro}</p>
    {children}
  </div>
}

function PublicPageCta({ label = publicContent.chrome.cta.label }: { label?: string }) {
  return <section className="public-page-cta">
    <div>
      <span className="eyebrow">{pageCta.eyebrow}</span>
      <h2>{pageCta.heading}</h2>
      <p>{pageCta.body}</p>
    </div>
    <Link className="btn btn-primary" to={publicContent.chrome.cta.href}>{label} <span aria-hidden="true">↗</span></Link>
  </section>
}

function HowItWorksPage() {
  usePublicMetadata(howItWorks.metaTitle, howItWorks.intro)

  return <div className="public-focused-page how-it-works-page">
    <PublicPageHero eyebrow={howItWorks.eyebrow} title={howItWorks.heading} intro={howItWorks.intro}>
      <div className="hero-actions">
        <Link className="btn btn-primary" to="/start">{publicContent.chrome.cta.label} <span aria-hidden="true">↗</span></Link>
        <Link className="text-link" to="/local-setup">Run it locally →</Link>
      </div>
    </PublicPageHero>

    <section className="focused-section services-flow">
      <div className="focused-section-heading">
        <span className="eyebrow">{howItWorks.flow.eyebrow}</span>
        <h2>{howItWorks.flow.heading}</h2>
      </div>
      <ol className="flow-grid">
        {howItWorks.flow.steps.map(({ title, body }, index) => <li key={title}><span>0{index + 1}</span><div><h3>{title}</h3><p>{body}</p></div></li>)}
      </ol>
    </section>

    <section className="focused-section">
      <div className="focused-section-heading">
        <span className="eyebrow">{howItWorks.coverageSection.eyebrow}</span>
        <h2>{howItWorks.coverageSection.heading}</h2>
        <p>{howItWorks.coverageSection.body}</p>
      </div>
      <div className="lens-grid">
        {coverage.map(({ title, body, status }, index) => <article key={title}>
          <span className="lens-number">0{index + 1}</span>
          <span className="eyebrow">{status}</span>
          <h3>{title}</h3>
          <p>{body}</p>
        </article>)}
      </div>
      <div className="lens-planned"><span className="eyebrow">{plannedCoverage.label}</span><p>{plannedCoverage.body}</p></div>
    </section>

    <section className="services-evidence-band">
      <div>
        <span className="eyebrow">{howItWorks.output.eyebrow}</span>
        <h2>{howItWorks.output.heading}</h2>
        <p>{howItWorks.output.body}</p>
      </div>
      <div className="evidence-output-list">
        {howItWorks.output.items.map(item => <span key={item}>{item}</span>)}
      </div>
    </section>

    <section className="focused-section" id="evidence">
      <div className="focused-section-heading">
        <span className="eyebrow">{evidenceModel.evidence.eyebrow}</span>
        <h2>{evidenceModel.evidence.heading}</h2>
        <p>{evidenceModel.evidence.body}</p>
      </div>
      <div className="evidence-state-grid">
        {evidenceModel.evidence.items.map(({ label, title, body }) => <article key={label}><span>{label}</span><h3>{title}</h3><p>{body}</p></article>)}
      </div>
    </section>

    <section className="focused-section finding-contract">
      <div className="focused-section-heading">
        <span className="eyebrow">{evidenceModel.finding.eyebrow}</span>
        <h2>{evidenceModel.finding.heading}</h2>
      </div>
      <div className="finding-contract-grid">
        {evidenceModel.finding.items.map(({ title, body }, index) => <article key={title}><span>0{index + 1}</span><strong>{title}</strong><p>{body}</p></article>)}
      </div>
    </section>

    <section className="methodology-trust">
      <div>
        <span className="eyebrow">{evidenceModel.trust.eyebrow}</span>
        <h2>{evidenceModel.trust.heading}</h2>
      </div>
      <p>{evidenceModel.trust.body}</p>
    </section>

    <PublicPageCta />
  </div>
}

function LocalSetupPage() {
  usePublicMetadata(localSetup.metaTitle, localSetup.description)

  return <div className="public-focused-page local-setup-page">
    <PublicPageHero eyebrow={localSetup.eyebrow} title={localSetup.heading} intro={localSetup.intro}>
      <div className="hero-actions">
        <Link className="btn btn-primary" to="/start">{publicContent.chrome.cta.label} <span aria-hidden="true">↗</span></Link>
        <Link className="text-link" to="/how-it-works">How it works →</Link>
      </div>
    </PublicPageHero>
    <OttimoScope>
      {localSetup.sections.map(section => <section className="focused-section local-setup-section" key={section.heading}>
        <h2>{section.heading}</h2>
        {section.paragraphs?.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
        {section.list && <ul>{section.list.map(item => <li key={item}>{item}</li>)}</ul>}
        {section.code && <div className="local-code" tabIndex={0} aria-label={section.heading + ' commands'}><CodeBlock>{section.code}</CodeBlock></div>}
      </section>)}
    </OttimoScope>
    <PublicPageCta />
  </div>
}

function PlansPage() {
  usePublicMetadata(pricing.metaTitle, pricing.intro)
  const [searchParams] = useSearchParams()
  const [currentPlan, setCurrentPlan] = useState<PlanId | null>(null)
  const [billingConfigured, setBillingConfigured] = useState(true)
  const [pilotAvailable, setPilotAvailable] = useState(false)
  const [checkoutPlan, setCheckoutPlan] = useState<PlanId | null>(null)
  const [checkoutError, setCheckoutError] = useState('')
  const [pilotWebsiteUrl, setPilotWebsiteUrl] = useState('')

  useEffect(() => {
    // Only a workspace with a known session can have a plan: a visitor
    // with no cached session sees the visitor view without a wasted
    // request (and without a 401 on every pricing load).
    let knownSession = false
    try { knownSession = localStorage.getItem(SESSION_CACHE_KEY) !== null } catch { knownSession = false }
    if (!knownSession) return
    let cancelled = false
    void fetch('/.netlify/functions/billing-status', { credentials: 'include', headers: { accept: 'application/json' } })
      .then(async response => {
        if (!response.ok) return
        const result = await response.json() as { plan: PlanId; configured: boolean; pilotAvailable?: boolean }
        if (cancelled) return
        setCurrentPlan(result.plan)
        setBillingConfigured(result.configured)
        setPilotAvailable(result.pilotAvailable === true)
      })
      .catch(() => { /* Signed out or unreachable: stay on the visitor view. */ })
    return () => { cancelled = true }
  }, [])

  const startCheckout = async (plan: PlanId) => {
    // The plan grid only offers checkout for Improve and Partner, but the
    // parameter is PlanId: TypeScript does not narrow plan.id to
    // 'improve' | 'partner' through the nested ternaries in the grid
    // below (Quality Gate #1753: "Argument of type 'PlanId' is not
    // assignable to parameter of type 'improve' | 'partner'"), so the
    // free plan is guarded out here instead of at the call site.
    if (plan === 'free') return
    setCheckoutError('')
    setCheckoutPlan(plan)
    try {
      const response = await fetch('/.netlify/functions/billing-checkout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          offer: plan === 'improve' ? 'pilot' : 'ongoing',
          ...(plan === 'improve' ? { websiteUrl: pilotWebsiteUrl } : {}),
        }),
      })
      const body = await response.json().catch(() => ({})) as { url?: string; error?: { code?: string; message?: string } }
      if (!response.ok) {
        if (response.status === 401) throw new Error('Your session expired — sign in and try again.')
        if (response.status === 409) throw new Error(body.error?.message ?? 'This workspace already has a subscription.')
        if (response.status === 503) throw new Error(body.error?.message ?? 'Billing is not set up yet. Please try again later.')
        throw new Error(body.error?.message ?? 'Checkout could not be started.')
      }
      if (!body.url) throw new Error('Checkout could not be started.')
      window.location.href = body.url
    } catch (cause) {
      setCheckoutError(cause instanceof Error ? cause.message : 'Checkout could not be started.')
    } finally {
      setCheckoutPlan(null)
    }
  }

  const checkoutCancelled = searchParams.get('billing') === 'cancelled'

  return <div className="public-focused-page plans-page">
    <PublicPageHero eyebrow={pricing.eyebrow} title={pricing.heading} intro={pricing.intro}>
      <div className="hero-actions">
        <Link className="btn btn-primary" to="/start">{publicContent.chrome.cta.label} <span aria-hidden="true">↗</span></Link>
        <Link className="text-link" to="/how-it-works#evidence">How the evidence works →</Link>
      </div>
    </PublicPageHero>

    {checkoutCancelled && <p className="muted" role="status">Checkout was cancelled — nothing was charged.</p>}

    <section className="focused-section">
      <div className="focused-section-heading">
        <span className="eyebrow">{pricing.section.eyebrow}</span>
        <h2>{pricing.section.heading}</h2>
        <p>{pricing.section.body}</p>
      </div>
      {checkoutError && <p className="error" role="alert">{checkoutError}</p>}
      <div className="plan-grid">
        {PLANS.map((plan, index) => <article key={plan.id}>
          <span>{`0${index + 1} · ${plan.name}`}</span>
          <h3>{plan.tagline}</h3>
          <p>{plan.billingLabel}</p>
          <ul>{plan.inclusions.map(inclusion => <li key={inclusion}>{inclusion}</li>)}</ul>
          {plan.id === 'improve' && currentPlan !== null && pilotAvailable && <label className="pilot-site-field">
            Website URL for the one-time audit pilot
            <input type="url" inputMode="url" autoComplete="url" placeholder="https://example.com" value={pilotWebsiteUrl} onChange={event => setPilotWebsiteUrl(event.target.value)} />
          </label>}
          {plan.id === 'free'
            ? currentPlan === 'free'
              ? <strong>Current plan</strong>
              : <Link className="btn btn-secondary" to="/start">Start free</Link>
            : plan.id === 'improve' && currentPlan !== null && !pilotAvailable
              ? <p className="muted">The paid audit pilot is not accepting orders yet.</p>
            : currentPlan === plan.id && plan.id === 'partner'
              ? <strong>Current plan</strong>
              : currentPlan !== null && !billingConfigured
                ? <p className="muted">Billing is being set up — check back soon.</p>
                : currentPlan !== null
                  ? <button className="btn btn-primary" type="button" disabled={checkoutPlan !== null} onClick={() => void startCheckout(plan.id)}>Choose {plan.name}</button>
                  : <Link className="btn btn-primary" to="/start">Choose {plan.name}</Link>}
        </article>)}
      </div>
    </section>

    <section className="plans-expectations">
      <div>
        <span className="eyebrow">{pricing.expectations.eyebrow}</span>
        <h2>{pricing.expectations.heading}</h2>
      </div>
      <div className="expectation-list">
        {pricing.expectations.items.map(item => <span key={item}>{item}</span>)}
      </div>
    </section>

    <section className="plans-status">
      <span className="eyebrow">{pricing.status.eyebrow}</span>
      <h2>{pricing.status.heading}</h2>
      <p>{pricing.status.body}</p>
    </section>

    <PublicPageCta />
  </div>
}

export function InfoPage({ path }: { path: PublicPath }) {
  if (path === '/how-it-works') return <HowItWorksPage />
  if (path === '/local-setup') return <LocalSetupPage />
  return <PlansPage />
}
