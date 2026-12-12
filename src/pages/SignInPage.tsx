import { FormEvent, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Card } from '@ottimo/components'
import { clearReturnTo } from '../features/auth/return-to'
import { usePublicMetadata } from './use-public-metadata'

export function SignInPage() {
  usePublicMetadata('Sign in', 'Sign in to your Ottimo workspace with a verification email — no password needed. Links last one hour and can only be used once.')
  const location = useLocation()
  const sessionExpired = new URLSearchParams(location.search).get('expired') === '1'
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [submittedEmail, setSubmittedEmail] = useState('')
  const [loading, setLoading] = useState(false)

  // A fresh sign-in (no expired flag) is not a resume: a return-to stored
  // by an abandoned expiry must not hijack this sign-in later.
  useEffect(() => {
    if (!sessionExpired) clearReturnTo()
  }, [sessionExpired])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const normalisedEmail = email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalisedEmail)) {
      setError('Enter a valid email address.')
      return
    }

    setLoading(true)
    setError('')
    try {
      const response = await fetch('/.netlify/functions/auth-start', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ email: normalisedEmail }),
      })
      const body = await response.json().catch(() => ({})) as { error?: string }
      if (!response.ok) throw new Error(body.error ?? 'We could not start sign-in.')
      setSubmittedEmail(normalisedEmail)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'We could not start sign-in.')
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
    return <main className="onboarding-page" aria-labelledby="signin-success-title">
      <div className="onboarding-page-intro">
        <span className="eyebrow">Check your email</span>
        <h1 id="signin-success-title">Your sign-in link is on its way.</h1>
        <p>We sent a verification email to <strong>{submittedEmail}</strong>. Confirm the address to establish your secure Ottimo session and continue to your workspace.</p>
      </div>
      <Card className="onboarding-card">
        <div className="onboarding-success" role="status" aria-live="polite">
          <strong>Waiting for confirmation</strong>
          <span>Your workspace stays unavailable until your email is confirmed.</span>
          <div className="hero-actions">
            <button className="btn btn-secondary" type="button" onClick={() => void resend()} disabled={loading}>{loading ? 'Sending…' : 'Resend verification'}</button>
            <Link className="btn btn-ghost" to="/signin">Use another email</Link>
          </div>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </Card>
    </main>
  }

  return <main className="onboarding-page" aria-labelledby="signin-title">
    <div className="onboarding-page-intro">
      <span className="eyebrow">Welcome back</span>
      <h1 id="signin-title">Sign in to your Ottimo workspace.</h1>
      {sessionExpired
        ? <p role="status">Your session expired — sign in to resume. You’ll return to where you were.</p>
        : <p>Enter the email address you used for your workspace. We’ll send you a verification email — no password needed.</p>}
    </div>
    <Card className="onboarding-card">
      <form onSubmit={submit} noValidate>
        <div className="onboarding-section">
          <label htmlFor="signin-email">Email address</label>
          <input id="signin-email" type="email" autoComplete="email" autoFocus value={email} onChange={event => { setEmail(event.target.value); setError('') }} placeholder="you@example.com" />
          <p className="muted">We’ll use this address for verification and workspace access.</p>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="onboarding-reassurance" role="note"><strong>What happens next</strong><span>We send a verification email. Confirm it to establish your secure session and continue to your workspace.</span></div>
        <button className="btn btn-primary" type="submit" disabled={loading}>{loading ? 'Sending…' : 'Email me a sign-in link'} <span aria-hidden="true">→</span></button>
      </form>
      <p className="muted">Don’t have a workspace yet? <Link to="/start">Create one</Link>.</p>
    </Card>
  </main>
}
