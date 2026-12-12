import { FormEvent, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { Card } from '@ottimo/components'
import { isValidUrl, normaliseUrl } from '../lib/validation'
import { usePublicMetadata } from './use-public-metadata'

export function OnboardingPage() {
  usePublicMetadata('Start with your website', 'Enter a client website and your email to create your Ottimo workspace. No profile forms or unnecessary setup — we send a verification email, and your audit data stays locked until you confirm it.')
  const location = useLocation()
  const initialUrl = new URLSearchParams(location.search).get('url') ?? ''
  const [websiteUrl, setWebsiteUrl] = useState(normaliseUrl(initialUrl))
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [submittedEmail, setSubmittedEmail] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const url = normaliseUrl(websiteUrl)
    const normalisedEmail = email.trim().toLowerCase()
    if (!isValidUrl(url)) {
      setError('Enter a valid website address, such as https://example.com.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalisedEmail)) {
      setError('Enter a valid email address.')
      return
    }

    setLoading(true)
    setError('')
    try {
      const response = await fetch('/.netlify/functions/onboarding-start', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ websiteUrl: url, email: normalisedEmail }),
      })
      const body = await response.json().catch(() => ({})) as { error?: string }
      if (!response.ok) throw new Error(body.error ?? 'We could not start onboarding.')
      setSubmittedEmail(normalisedEmail)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'We could not start onboarding.')
    } finally {
      setLoading(false)
    }
  }

  const resend = async () => {
    if (!submittedEmail) return
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/.netlify/functions/auth-resend', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ email: submittedEmail }),
      })
      if (!response.ok) throw new Error('We could not resend the email. Please try again shortly.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'We could not resend the email.')
    } finally {
      setLoading(false)
    }
  }

  if (submittedEmail) {
    return <main className="onboarding-page" aria-labelledby="onboarding-success-title">
      <div className="onboarding-page-intro">
        <span className="eyebrow">Check your email</span>
        <h1 id="onboarding-success-title">Your audit starts with one confirmation.</h1>
        <p>We sent a verification email to <strong>{submittedEmail}</strong>. Confirm the address to establish your secure Ottimo session and continue to your website audit.</p>
      </div>
      <Card className="onboarding-card">
        <div className="onboarding-success" role="status" aria-live="polite">
          <strong>Waiting for confirmation</strong>
          <span>The audit stays unavailable until your email is confirmed.</span>
          <div className="hero-actions">
            <button className="btn btn-secondary" type="button" onClick={() => void resend()} disabled={loading}>{loading ? 'Sending…' : 'Resend verification'}</button>
            <Link className="btn btn-ghost" to="/start">Use another email</Link>
          </div>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </Card>
    </main>
  }

  return <main className="onboarding-page" aria-labelledby="onboarding-title">
    <div className="onboarding-page-intro">
      <span className="eyebrow">Start with your website</span>
      <h1 id="onboarding-title">Give Ottimo a client site. We’ll take it from there.</h1>
      <p>No profile forms or unnecessary setup. Enter the client website you want to baseline and the email address you want to use for your secure workspace. Only audit sites you have the right to audit.</p>
    </div>
    <Card className="onboarding-card">
      <form onSubmit={submit} noValidate>
        <div className="onboarding-section">
          <label htmlFor="onboarding-url">Website URL</label>
          <input id="onboarding-url" autoFocus inputMode="url" autoComplete="url" value={websiteUrl} onChange={event => { setWebsiteUrl(event.target.value); setError('') }} placeholder="https://example.com" aria-describedby="onboarding-url-help" />
          <p id="onboarding-url-help" className="muted">Ottimo analyses publicly accessible website evidence. You can review the audit before sharing anything with your client.</p>
        </div>
        <div className="onboarding-section">
          <label htmlFor="onboarding-email">Email address</label>
          <input id="onboarding-email" type="email" autoComplete="email" value={email} onChange={event => { setEmail(event.target.value); setError('') }} placeholder="you@example.com" />
          <p className="muted">We’ll use this address for verification and future workspace access.</p>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="onboarding-reassurance" role="note"><strong>What happens next</strong><span>We create your secure workspace and website record, send a verification email, and keep audit data locked until confirmation.</span></div>
        <button className="btn btn-primary" type="submit" disabled={loading}>{loading ? 'Starting…' : 'Create my workspace'} <span aria-hidden="true">→</span></button>
      </form>
    </Card>
  </main>
}

const validAuthTypes = ['email', 'signup', 'magiclink']

export function AuthConfirmPage() {
  const location = useLocation()
  const params = new URLSearchParams(location.search)
  const tokenHash = params.get('token_hash') ?? ''
  const type = params.get('type') ?? ''

  if (!tokenHash || tokenHash.length > 2048 || !validAuthTypes.includes(type)) {
    return <Navigate to="/auth/error?code=invalid-or-expired" replace />
  }

  // A plain HTML form post (not fetch) so the endpoint's 303 redirect and
  // Set-Cookie header work natively. Nothing is verified by rendering this
  // page: the token is only spent when the user submits the form, so a link
  // preview, prefetcher or scanner that fetched the emailed URL cannot
  // consume it first.
  return <main className="auth-state">
    <span className="eyebrow">Email verification</span>
    <h1>Confirm sign-in</h1>
    <p>This link signs you into your Ottimo workspace. Confirm below to finish signing in — the link stays valid until you do, and it can only be used once.</p>
    <form method="post" action="/.netlify/functions/auth-verify">
      <input type="hidden" name="token_hash" defaultValue={tokenHash} />
      <input type="hidden" name="type" defaultValue={type} />
      <div className="hero-actions">
        <button className="btn btn-primary" type="submit">Sign me in</button>
        <Link className="btn btn-ghost" to="/start">Return to onboarding</Link>
      </div>
    </form>
  </main>
}

export function AuthErrorPage() {
  const location = useLocation()
  const code = new URLSearchParams(location.search).get('code') ?? ''
  const expired = code === 'expired'
  // The lifecycle step failed after the token was verified: the workspace
  // could not be set up, so the user was not signed in. workspace-failed
  // and storage-failed are the finer-grained codes auth-verify now returns
  // for the same failure; lifecycle-error is kept for the earlier form.
  const lifecycleError = code === 'lifecycle-error' || code === 'workspace-failed' || code === 'storage-failed'
  const [email, setEmail] = useState('')
  const [sentEmail, setSentEmail] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const requestLink = async (address: string) => {
    const normalisedEmail = address.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalisedEmail)) {
      setError('Enter a valid email address.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/.netlify/functions/auth-resend', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ email: normalisedEmail }),
      })
      if (!response.ok) throw new Error('We could not send a new link. Please try again shortly.')
      setSentEmail(normalisedEmail)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'We could not send a new link.')
    } finally {
      setLoading(false)
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void requestLink(email)
  }

  return <main className="auth-state">
    <span className="eyebrow">Email verification</span>
    <h1>{expired ? 'That sign-in link has expired.' : lifecycleError ? 'Your email was verified, but sign-in could not be finished.' : 'That verification link could not be completed.'}</h1>
    <p>{expired
      ? 'Sign-in links last one hour and can only be used once — and every new email replaces the one before it, so an older link stops working even inside the hour. Use the most recent email we sent, or request a new link below.'
      : lifecycleError
        ? 'Your sign-in link was valid. Something went wrong while setting up your workspace after verification, so you were not signed in. Please try again.'
        : 'The link may be invalid, expired, or already used. Start again or request another verification email from the onboarding screen.'}</p>
    {lifecycleError && <p>If it keeps happening, <Link to="/contact">contact support</Link> and tell us what happened.</p>}
    {sentEmail ? <div role="status" aria-live="polite">
      <p>We sent a new sign-in link to <strong>{sentEmail}</strong>. It lasts one hour and can only be used once — open the newest email to sign in.</p>
      <div className="hero-actions">
        <button className="btn btn-secondary" type="button" onClick={() => void requestLink(sentEmail)} disabled={loading}>{loading ? 'Sending…' : 'Resend link'}</button>
        <Link className="btn btn-ghost" to="/start">Return to onboarding</Link>
      </div>
    </div> : <form onSubmit={submit} noValidate>
      <div className="onboarding-section">
        <label htmlFor="auth-error-email">Email address</label>
        <input id="auth-error-email" type="email" autoComplete="email" value={email} onChange={event => { setEmail(event.target.value); setError('') }} placeholder="you@example.com" />
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="hero-actions">
        <button className="btn btn-primary" type="submit" disabled={loading}>{loading ? 'Sending…' : 'Send a new sign-in link'}</button>
        <Link className="btn btn-ghost" to="/start">Return to onboarding</Link>
      </div>
    </form>}
  </main>
}
