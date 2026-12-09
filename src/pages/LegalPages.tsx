import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link } from 'react-router-dom'

/**
 * Terms, Privacy and Contact pages.
 *
 * Keep every claim on these pages true of the product as it is now: paid
 * plans are monthly subscriptions (Improve $199/month, Partner $299/month,
 * US dollars, UK pays the equivalent in pounds), cancellation takes effect
 * at the end of the paid period, no teams, no analytics. The same text is
 * mirrored in the static shell
 * (scripts/generate-public-pages.mjs) so the pages exist as real HTML
 * before JavaScript loads — update both places together.
 */
const LAST_UPDATED = '8 December 2026'

function useLegalMetadata(title: string, description: string) {
  useEffect(() => {
    document.title = `${title} — Ottimo`
    const upsertMeta = (attribute: 'name' | 'property', key: string, content: string) => {
      let meta = document.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`)
      if (!meta) {
        meta = document.createElement('meta')
        meta.setAttribute(attribute, key)
        document.head.appendChild(meta)
      }
      meta.content = content
    }
    upsertMeta('name', 'description', description)
    upsertMeta('property', 'og:title', `${title} — Ottimo`)
    upsertMeta('property', 'og:description', description)
    upsertMeta('property', 'og:type', 'website')
    const canonicalUrl = new URL(window.location.pathname || '/', window.location.origin).toString()
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (!canonical) {
      canonical = document.createElement('link')
      canonical.rel = 'canonical'
      document.head.appendChild(canonical)
    }
    canonical.href = canonicalUrl
  }, [title, description])
}

function LegalHero({ eyebrow, title, intro }: { eyebrow: string; title: string; intro: string }) {
  return <div className="public-page-hero">
    <span className="eyebrow">{eyebrow}</span>
    <h1>{title}</h1>
    <p>{intro}</p>
  </div>
}

function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return <section className="focused-section">
    <div className="focused-section-heading">
      <h2>{title}</h2>
    </div>
    <div className="legal-body">{children}</div>
  </section>
}

export function TermsPage() {
  useLegalMetadata('Terms of service', 'The terms for using Ottimo: accounts, acceptable use, what audits do and do not promise, and how to end your account.')

  return <div className="public-focused-page legal-page">
    <LegalHero eyebrow="Terms of service" title="The terms for using Ottimo." intro="Plain-language terms for the audit service. If anything here conflicts with what the product actually does, the product is right and these terms need fixing — tell us." />
    <p className="muted">Last updated: {LAST_UPDATED}</p>

    <LegalSection title="1. What Ottimo is">
      <p>Ottimo is a website audit service. You give it a publicly accessible website, it measures performance, search visibility, accessibility and technical quality in a live audit, and it explains what it found, with the evidence underneath.</p>
      <p>Experience and AI readiness are part of the product direction but are not included in live audit results yet.</p>
    </LegalSection>

    <LegalSection title="2. Your account">
      <p>You sign in with your email address. There is no password: we send a sign-in link to your address, and that link signs you in. Keep access to that address — anyone who can read its email can sign in as you.</p>
      <p>You are responsible for what happens on your account. If you think someone else has access to it, change your email address from your <Link to="/app/account">account page</Link> or <Link to="/contact">contact support</Link>.</p>
    </LegalSection>

    <LegalSection title="3. Using Ottimo">
      <p>Only audit websites you have the right to audit. Do not use Ottimo to attack, probe or harm other systems, or to collect information about people without a lawful reason.</p>
      <p>Ottimo analyses publicly accessible website evidence. Do not submit credentials, private URLs or anything you do not have the right to share.</p>
    </LegalSection>

    <LegalSection title="4. What audits do and do not promise">
      <p>An audit is a measurement, not a guarantee. It can identify conditions worth addressing, but it does not promise that rankings, traffic, conversions or revenue will improve.</p>
      <p>Findings are evidence and explanation, not professional, legal or accessibility-compliance advice. Where a measurement cannot be made, Ottimo says so instead of inventing a number.</p>
    </LegalSection>

    <LegalSection title="5. Availability and changes">
      <p>Ottimo is in active development. Features may change, and the service may be unavailable at times without notice. Paid plans are monthly subscriptions: Improve at $199 per month and Partner at $299 per month, listed on the <Link to="/pricing">Plans page</Link>. Prices are in US dollars; if you are in the UK, you pay the equivalent in pounds. You can cancel from your <Link to="/app/account">account page</Link>, and your plan stays active until the end of the current billing period, then returns to the free plan.</p>
      <p>These terms may change. When they do, this page is updated with a new date, and continued use of Ottimo after a change means you accept the updated terms.</p>
    </LegalSection>

    <LegalSection title="6. Your data">
      <p>What we collect and why is described in the <Link to="/privacy">Privacy notice</Link>. You can export your data and delete your account at any time from your <Link to="/app/account">account page</Link>.</p>
    </LegalSection>

    <LegalSection title="7. Ending your account">
      <p>You can delete your account from your <Link to="/app/account">account page</Link>. Deletion removes your account, your workspace, its websites and its audits, and it cannot be undone — export your data first if you want to keep it.</p>
    </LegalSection>

    <LegalSection title="8. Contact">
      <p>Questions about these terms: see the <Link to="/contact">contact page</Link>.</p>
    </LegalSection>
  </div>
}

export function PrivacyPage() {
  useLegalMetadata('Privacy notice', 'What Ottimo collects, why, where it is stored, how long it is kept, and how to export or delete it.')

  return <div className="public-focused-page legal-page">
    <LegalHero eyebrow="Privacy notice" title="What we collect, and why." intro="Ottimo collects the minimum it needs to sign you in and audit your websites. It does not track you, sell your data, or show advertising." />
    <p className="muted">Last updated: {LAST_UPDATED}</p>

    <LegalSection title="What we collect">
      <p><strong>Your email address</strong> — to create your account, send sign-in links, and confirm an email change.</p>
      <p><strong>Contact messages</strong> — if you write to us through the contact form: your name if you give one, your email address, and your message.</p>
      <p><strong>Website addresses you submit</strong> — the sites you ask Ottimo to audit.</p>
      <p><strong>Audit results</strong> — the pages, resources, timings and findings the audit observes, and the actions you plan from them.</p>
      <p><strong>Workspace and account records</strong> — the workspace your websites and audits belong to, and your account role.</p>
      <p><strong>What we do not collect:</strong> no analytics, no tracking cookies, no advertising identifiers, and no information about how you use other websites.</p>
    </LegalSection>

    <LegalSection title="Why we collect it">
      <p>Only to run the service: to sign you in, to audit the websites you submit, and to keep your workspace and its history available to you. We do not use your data for advertising, and we do not sell it.</p>
    </LegalSection>

    <LegalSection title="Where it is stored">
      <p>Your account and audit data is stored with Supabase in the EU (eu-west-1). The site itself is hosted on Netlify. Those providers process your data only to run Ottimo; they do not receive it for any other purpose.</p>
    </LegalSection>

    <LegalSection title="Cookies">
      <p>Ottimo uses one cookie: <code>ottimo_auth</code>, an HttpOnly session cookie that keeps you signed in. It is not used for tracking, and there are no marketing cookies.</p>
    </LegalSection>

    <LegalSection title="How long we keep it">
      <p>Until you delete your account. Deleting your account removes your workspace, its websites, its audits and the account itself. There is no separate retention period after deletion.</p>
      <p>Contact messages are kept only as long as needed to answer them, and deleted on request — write to us through the contact form to ask.</p>
    </LegalSection>

    <LegalSection title="Your choices">
      <p>Export your data or delete your account at any time from your <Link to="/app/account">account page</Link>. For anything else — a question about your data, or a correction — <Link to="/contact">contact support</Link>.</p>
    </LegalSection>
  </div>
}

export function ContactPage() {
  useLegalMetadata('Contact', 'How to get help with Ottimo: send us a message, or use the self-service account page.')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [company, setCompany] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(
    () => new URLSearchParams(window.location.search).get('sent') === '1',
  )
  const [error, setError] = useState('')

  async function sendMessage(event: FormEvent) {
    event.preventDefault()
    if (sending) return
    setSending(true)
    setError('')
    try {
      const response = await fetch('/.netlify/functions/contact-message', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, email, message, company }),
      })
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null
        setError(body?.error ?? 'Your message could not be sent. Please try again later.')
        setSending(false)
        return
      }
      setSent(true)
    } catch {
      setError('Your message could not be sent. Please try again later.')
      setSending(false)
    }
  }

  return <div className="public-focused-page legal-page">
    <LegalHero eyebrow="Contact" title="Get help." intro="Tell us what happened and we will get back to you at the address you give." />
    <p className="muted">Last updated: {LAST_UPDATED}</p>

    <LegalSection title="Send us a message">
      {sent ? <div role="status">
        <p>Thanks — your message is with us. We will get back to you at the address you gave.</p>
        <p className="muted">Most account tasks are self-service on your <Link to="/app/account">account page</Link> — change your email address, export your data, or delete your account there.</p>
      </div> : <form action="/.netlify/functions/contact-message" method="post" onSubmit={sendMessage} noValidate>
        <p>
          <label htmlFor="contact-name">Your name</label>
          <input id="contact-name" name="name" type="text" autoComplete="name" value={name} onChange={event => setName(event.target.value)} placeholder="Ada Lovelace" maxLength={100} />
        </p>
        <p>
          <label htmlFor="contact-email">Your email address</label>
          <input id="contact-email" name="email" type="email" autoComplete="email" value={email} onChange={event => { setEmail(event.target.value); setError('') }} placeholder="you@example.com" maxLength={254} required />
        </p>
        <p>
          <label htmlFor="contact-message">What happened</label>
          <textarea id="contact-message" name="message" value={message} onChange={event => { setMessage(event.target.value); setError('') }} placeholder="Tell us what happened, and — if it is about an audit — the website address involved." minLength={10} maxLength={2000} rows={6} required />
        </p>
        <p aria-hidden="true" style={{ position: 'absolute', left: '-9999px' }}>
          <label htmlFor="contact-company">Company</label>
          <input id="contact-company" name="company" type="text" autoComplete="off" tabIndex={-1} value={company} onChange={event => setCompany(event.target.value)} />
        </p>
        {error && <p className="error" role="alert">{error}</p>}
        <p><button className="btn btn-primary" type="submit" disabled={sending}>{sending ? 'Sending…' : 'Send message'}</button></p>
      </form>}
    </LegalSection>

    <LegalSection title="Before you write">
      <p><strong>Account, data or deletion:</strong> most of it is self-service on your <Link to="/app/account">account page</Link> — change your email address, export your data, or delete your account there.</p>
      <p><strong>Sign-in problems:</strong> sign-in links last one hour and can only be used once; request a new link from the <Link to="/signin">sign-in page</Link>.</p>
    </LegalSection>

    <LegalSection title="What Ottimo does">
      <p>The <Link to="/methodology">methodology</Link> explains how audits work, and the <Link to="/terms">terms</Link> and <Link to="/privacy">privacy notice</Link> cover accounts and data.</p>
    </LegalSection>
  </div>
}
