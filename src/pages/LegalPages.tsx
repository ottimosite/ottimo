import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { publicContent } from './public-content.mjs'
import type { PublicLegalPage, PublicSection, PublicSegment } from './public-content.mjs'

/**
 * Terms, Privacy and Contact pages.
 *
 * Keep every claim on these pages true of the product as it is now: paid
 * plans are monthly subscriptions (Improve $199/month, Partner $299/month,
 * US dollars, UK pays the equivalent in pounds), cancellation takes effect
 * at the end of the paid period, no teams, no analytics. The copy itself
 * lives in public-content.mjs, shared with the static shell generator
 * (scripts/generate-public-pages.mjs), so the pre-rendered HTML and the
 * mounted app carry the same text by construction (S5).
 */
const { contact, lastUpdated, privacy, terms } = publicContent.legal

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

function renderSegment(segment: PublicSegment, index: number): ReactNode {
  if (typeof segment === 'string') return segment
  if ('href' in segment) return <Link key={index} to={segment.href}>{segment.text}</Link>
  if ('strong' in segment) return <strong key={index}>{segment.strong}</strong>
  return <code key={index}>{segment.code}</code>
}

function renderParagraph(segments: PublicSegment[], index: number) {
  return <p key={index}>{segments.map(renderSegment)}</p>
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

function LegalSections({ sections }: { sections: PublicSection[] }) {
  return <>{sections.map(section => <LegalSection key={section.title} title={section.title}>
    {section.paragraphs.map(renderParagraph)}
  </LegalSection>)}</>
}

function LegalPage({ page }: { page: PublicLegalPage }) {
  useLegalMetadata(page.metaTitle, page.description)

  return <div className="public-focused-page legal-page">
    <LegalHero eyebrow={page.eyebrow} title={page.heading} intro={page.intro} />
    <p className="muted">Last updated: {lastUpdated}</p>
    <LegalSections sections={page.sections} />
  </div>
}

export function TermsPage() {
  return <LegalPage page={terms} />
}

export function PrivacyPage() {
  return <LegalPage page={privacy} />
}

export function ContactPage() {
  useLegalMetadata(contact.metaTitle, contact.description)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [company, setCompany] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(
    () => new URLSearchParams(window.location.search).get('sent') === '1',
  )
  const [error, setError] = useState('')
  const form = contact.form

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
    <LegalHero eyebrow={contact.eyebrow} title={contact.heading} intro={contact.intro} />
    <p className="muted">Last updated: {lastUpdated}</p>

    <LegalSection title={form.sectionTitle}>
      {sent ? <div role="status">
        <p>{form.sent}</p>
        <p className="muted">{form.sentNote.map(renderSegment)}</p>
      </div> : <form action="/.netlify/functions/contact-message" method="post" onSubmit={sendMessage} noValidate>
        <p>
          <label htmlFor="contact-name">{form.nameLabel}</label>
          <input id="contact-name" name="name" type="text" autoComplete="name" value={name} onChange={event => setName(event.target.value)} placeholder={form.namePlaceholder} maxLength={100} />
        </p>
        <p>
          <label htmlFor="contact-email">{form.emailLabel}</label>
          <input id="contact-email" name="email" type="email" autoComplete="email" value={email} onChange={event => { setEmail(event.target.value); setError('') }} placeholder={form.emailPlaceholder} maxLength={254} required />
        </p>
        <p>
          <label htmlFor="contact-message">{form.messageLabel}</label>
          <textarea id="contact-message" name="message" value={message} onChange={event => { setMessage(event.target.value); setError('') }} placeholder={form.messagePlaceholder} minLength={10} maxLength={2000} rows={6} required />
        </p>
        <p aria-hidden="true" style={{ position: 'absolute', left: '-9999px' }}>
          <label htmlFor="contact-company">Company</label>
          <input id="contact-company" name="company" type="text" autoComplete="off" tabIndex={-1} value={company} onChange={event => setCompany(event.target.value)} />
        </p>
        {error && <p className="error" role="alert">{error}</p>}
        <p><button className="btn btn-primary" type="submit" disabled={sending}>{sending ? form.sending : form.button}</button></p>
      </form>}
    </LegalSection>

    <LegalSections sections={contact.sections} />
  </div>
}
