import { FormEvent, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, PageHeading } from '../../components/ui'
import { SESSION_CACHE_KEY } from '../auth/AuthBoundary'
import { planDetailsFor, type PlanId } from '../../services/billing-plans'

interface AccountDetails {
  userId: string
  email: string
  emailConfirmedAt: string | null
  createdAt: string
  lastSignInAt: string | null
  role: 'admin' | 'client'
  workspace: { id: string; name: string } | null
  websiteCount: number
  auditCount: number
}

async function readError(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => ({})) as { error?: string }
  return body.error ?? fallback
}

interface BillingStatus {
  plan: PlanId
  configured: boolean
  limits: { auditsPerMonth: number; maxWebsitesPerWorkspace: number; maxPagesPerAudit: number }
  subscription: { status: string; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean } | null
  auditsUsedThisMonth: number
}

async function readBillingError(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => ({})) as { error?: string | { message?: string } }
  if (typeof body.error === 'string') return body.error
  return body.error?.message ?? fallback
}

export function AccountPage() {
  const e2eMode = import.meta.env.MODE === 'e2e'
  const [account, setAccount] = useState<AccountDetails | null>(null)
  const [loading, setLoading] = useState(!e2eMode)
  const [loadError, setLoadError] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [emailSentTo, setEmailSentTo] = useState('')
  const [emailError, setEmailError] = useState('')
  const [emailSaving, setEmailSaving] = useState(false)
  const [exportError, setExportError] = useState('')
  const [exporting, setExporting] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleted, setDeleted] = useState(false)
  const [billing, setBilling] = useState<BillingStatus | null>(null)
  const [billingError, setBillingError] = useState('')
  const [portalError, setPortalError] = useState('')
  const [portalBusy, setPortalBusy] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelError, setCancelError] = useState('')
  const [cancelBusy, setCancelBusy] = useState(false)
  const [cancelDone, setCancelDone] = useState('')
  const [billingSuccess] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('billing') === 'success' } catch { return false }
  })

  useEffect(() => {
    if (e2eMode) return
    let cancelled = false
    void fetch('/.netlify/functions/account-get', { credentials: 'include', headers: { accept: 'application/json' } })
      .then(async response => {
        if (!response.ok) throw new Error(await readError(response, 'Your account could not be loaded.'))
        return response.json() as Promise<{ account: AccountDetails }>
      })
      .then(result => {
        if (cancelled) return
        setAccount(result.account)
        setLoading(false)
      })
      .catch(cause => {
        if (cancelled) return
        setLoadError(cause instanceof Error ? cause.message : 'Your account could not be loaded.')
        setLoading(false)
      })
    void fetch('/.netlify/functions/billing-status', { credentials: 'include', headers: { accept: 'application/json' } })
      .then(async response => {
        if (!response.ok) throw new Error(await readBillingError(response, 'Your plan could not be loaded.'))
        return response.json() as Promise<BillingStatus>
      })
      .then(result => {
        if (cancelled) return
        setBilling(result)
      })
      .catch(cause => {
        if (cancelled) return
        setBillingError(cause instanceof Error ? cause.message : 'Your plan could not be loaded.')
      })
    return () => { cancelled = true }
  }, [e2eMode])

  const changeEmail = async (event: FormEvent) => {
    event.preventDefault()
    setEmailError('')
    setEmailSaving(true)
    try {
      const response = await fetch('/.netlify/functions/account-change-email', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ email: newEmail.trim() }),
      })
      if (!response.ok) throw new Error(await readError(response, 'The email change could not be started.'))
      setEmailSentTo(newEmail.trim().toLowerCase())
      setNewEmail('')
    } catch (cause) {
      setEmailError(cause instanceof Error ? cause.message : 'The email change could not be started.')
    } finally {
      setEmailSaving(false)
    }
  }

  const openBillingPortal = async () => {
    setPortalError('')
    setPortalBusy(true)
    try {
      const response = await fetch('/.netlify/functions/billing-portal', {
        method: 'POST',
        credentials: 'include',
        headers: { accept: 'application/json' },
      })
      const body = await response.json().catch(() => ({})) as { url?: string; error?: { message?: string } }
      if (!response.ok) throw new Error(body.error?.message ?? 'Billing could not be opened.')
      if (!body.url) throw new Error('Billing could not be opened.')
      window.location.href = body.url
    } catch (cause) {
      setPortalError(cause instanceof Error ? cause.message : 'Billing could not be opened.')
    } finally {
      setPortalBusy(false)
    }
  }

  const cancelSubscription = async () => {
    setCancelError('')
    setCancelBusy(true)
    try {
      const response = await fetch('/.netlify/functions/billing-cancel', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({}),
      })
      const body = await response.json().catch(() => ({})) as { cancelAtPeriodEnd?: boolean; currentPeriodEnd?: string | null; error?: { message?: string } }
      if (!response.ok) throw new Error(body.error?.message ?? 'The subscription could not be cancelled.')
      setCancelDone(body.currentPeriodEnd
        ? `Your subscription ends on ${new Date(body.currentPeriodEnd).toLocaleDateString('en-GB')}. Your plan stays active until then.`
        : 'Your subscription will end at the end of the current billing period.')
      setCancelOpen(false)
      const status = await fetch('/.netlify/functions/billing-status', { credentials: 'include', headers: { accept: 'application/json' } })
      if (status.ok) setBilling(await status.json() as BillingStatus)
    } catch (cause) {
      setCancelError(cause instanceof Error ? cause.message : 'The subscription could not be cancelled.')
    } finally {
      setCancelBusy(false)
    }
  }

  const exportData = async () => {
    setExportError('')
    setExporting(true)
    try {
      const response = await fetch('/.netlify/functions/account-export', { credentials: 'include' })
      if (!response.ok) throw new Error(await readError(response, 'Your data export could not be prepared.'))
      const blob = await response.blob()
      const filename = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'ottimo-data-export.json'
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (cause) {
      setExportError(cause instanceof Error ? cause.message : 'Your data export could not be prepared.')
    } finally {
      setExporting(false)
    }
  }

  const deleteAccount = async (event: FormEvent) => {
    event.preventDefault()
    if (!account) return
    setDeleteError('')
    setDeleting(true)
    try {
      const response = await fetch('/.netlify/functions/account-delete', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ confirmation: deleteConfirmation.trim() }),
      })
      if (!response.ok) throw new Error(await readError(response, 'Your account could not be deleted.'))
      // The account is gone: drop the cached session so a reload does not
      // flash the workspace shell for a user who no longer exists.
      try { localStorage.removeItem(SESSION_CACHE_KEY) } catch { /* storage may be unavailable */ }
      setDeleted(true)
    } catch (cause) {
      setDeleteError(cause instanceof Error ? cause.message : 'Your account could not be deleted.')
    } finally {
      setDeleting(false)
    }
  }

  if (deleted) {
    return <div>
      <PageHeading eyebrow="Account" title="Your account was deleted." description="Your workspace, websites, audits and sign-in account have been removed. This cannot be undone." />
      <Card>
        <p>If you need Ottimo again, you can start over from the homepage with the same or a different email address.</p>
        <div className="hero-actions"><Link className="btn btn-primary" to="/">Return to the homepage</Link></div>
      </Card>
    </div>
  }

  if (e2eMode) {
    return <div>
      <PageHeading eyebrow="Account" title="Your account." description="Manage the email address on your account, export your data, or delete your account." />
      <Card><p>Account management uses your signed-in session and is not available in the demo.</p></Card>
    </div>
  }

  if (loading) {
    return <div>
      <PageHeading eyebrow="Account" title="Your account." description="Manage the email address on your account, export your data, or delete your account." />
      <p className="muted">Loading your account…</p>
    </div>
  }

  if (loadError || !account) {
    return <div>
      <PageHeading eyebrow="Account" title="Your account." description="Manage the email address on your account, export your data, or delete your account." />
      <Card>
        <p role="alert">{loadError || 'Your account could not be loaded.'}</p>
        <p className="muted">If you signed out in another tab, <Link to="/signin">sign in</Link> and try again. If the problem continues, <Link to="/contact">contact support</Link>.</p>
      </Card>
    </div>
  }

  const confirmationMatches = deleteConfirmation.trim().toLowerCase() === account.email.toLowerCase()

  return <div>
    <PageHeading eyebrow="Account" title="Your account." description="Manage the email address on your account, export your data, or delete your account." />

    <Card>
      <h2>Account details</h2>
      <dl>
        <div><dt>Email address</dt><dd>{account.email}</dd></div>
        <div><dt>Role</dt><dd>{account.role === 'admin' ? 'Administrator' : 'Client'}</dd></div>
        <div><dt>Workspace</dt><dd>{account.workspace?.name ?? 'No workspace yet'}</dd></div>
        <div><dt>Websites</dt><dd>{account.websiteCount}</dd></div>
        <div><dt>Audits</dt><dd>{account.auditCount}</dd></div>
        <div><dt>Member since</dt><dd>{account.createdAt ? new Date(account.createdAt).toLocaleDateString('en-GB') : '—'}</dd></div>
      </dl>
    </Card>

    <Card>
      <h2>Plan and billing</h2>
      {billingSuccess && <p role="status">Thanks — your subscription is being set up. It can take a moment for the plan to show here; refresh the page if it still shows the free plan.</p>}
      {billingError ? <p role="alert">{billingError}</p> : !billing ? <p className="muted">Loading your plan…</p> : <>
        <dl>
          <div><dt>Plan</dt><dd>{planDetailsFor(billing.plan).name}{billing.plan === 'free' ? ' (free)' : ` — $${planDetailsFor(billing.plan).priceUsdMonthly} per month`}</dd></div>
          <div><dt>Websites</dt><dd>Up to {billing.limits.maxWebsitesPerWorkspace} {billing.limits.maxWebsitesPerWorkspace === 1 ? 'website' : 'websites'}</dd></div>
          <div><dt>Audits this month</dt><dd>{billing.auditsUsedThisMonth} of {billing.limits.auditsPerMonth} used</dd></div>
          {billing.subscription && <div><dt>Subscription</dt><dd>{billing.subscription.status === 'past_due'
            ? 'Payment failed — update your payment method in Manage billing.'
            : billing.subscription.cancelAtPeriodEnd
              ? `Cancels on ${billing.subscription.currentPeriodEnd ? new Date(billing.subscription.currentPeriodEnd).toLocaleDateString('en-GB') : 'the end of the current period'}`
              : billing.subscription.currentPeriodEnd
                ? `Renews on ${new Date(billing.subscription.currentPeriodEnd).toLocaleDateString('en-GB')}`
                : billing.subscription.status}</dd></div>}
        </dl>
        {billing.plan === 'free'
          ? <p><Link className="btn btn-primary" to="/pricing">See plans</Link></p>
          : <>
            {portalError && <p className="error" role="alert">{portalError}</p>}
            <div className="hero-actions">
              <Button variant="secondary" onClick={() => void openBillingPortal()} disabled={portalBusy}>{portalBusy ? 'Opening…' : 'Manage billing'}</Button>
              {!cancelDone && !billing.subscription?.cancelAtPeriodEnd && <Button variant="secondary" onClick={() => setCancelOpen(true)}>Cancel subscription</Button>}
            </div>
            {cancelDone && <p role="status">{cancelDone}</p>}
            {cancelOpen && <div>
              <p><strong>Cancel your subscription?</strong> Your plan stays active until the end of the current billing period, then returns to the free plan.</p>
              {cancelError && <p className="error" role="alert">{cancelError}</p>}
              <div className="hero-actions">
                <Button variant="secondary" onClick={() => void cancelSubscription()} disabled={cancelBusy}>{cancelBusy ? 'Cancelling…' : 'Cancel at the end of the period'}</Button>
                <Button variant="ghost" onClick={() => { setCancelOpen(false); setCancelError('') }}>Keep my subscription</Button>
              </div>
            </div>}
          </>}
      </>}
    </Card>

    <Card>
      <h2>Change your email address</h2>
      {emailSentTo ? <div role="status" aria-live="polite">
        <p>We sent a confirmation email to <strong>{emailSentTo}</strong>. Click the link in it to confirm the change — your current address stays in place until then.</p>
        <p className="muted">If your current address also receives a confirmation email, click that link too: both confirmations may be needed before the change completes.</p>
        <Button variant="secondary" onClick={() => setEmailSentTo('')}>Change a different address</Button>
      </div> : <form onSubmit={changeEmail} noValidate>
        <label>New email address<input type="email" autoComplete="email" value={newEmail} onChange={event => { setNewEmail(event.target.value); setEmailError('') }} placeholder="you@example.com" /></label>
        {emailError && <p className="error" role="alert">{emailError}</p>}
        <Button type="submit" disabled={emailSaving}>{emailSaving ? 'Sending…' : 'Send confirmation email'}</Button>
      </form>}
    </Card>

    <Card>
      <h2>Export your data</h2>
      <p>Download everything Ottimo holds for your account as one JSON file: your account details, workspaces, websites and stored audit data.</p>
      {exportError && <p className="error" role="alert">{exportError}</p>}
      <Button variant="secondary" onClick={() => void exportData()} disabled={exporting}>{exporting ? 'Preparing…' : 'Download my data (JSON)'}</Button>
    </Card>

    <Card>
      <h2>Delete your account</h2>
      <p>Permanently deletes your account, your workspace, its websites and its audits. This cannot be undone — export your data first if you want to keep it.</p>
      {!deleteOpen ? <Button variant="secondary" onClick={() => setDeleteOpen(true)}>Delete my account</Button> : <form onSubmit={deleteAccount} noValidate>
        <p><strong>This is permanent.</strong> Your workspace, websites, audits and sign-in account will be removed.</p>
        <label>Type your email address to confirm<input type="email" autoComplete="email" value={deleteConfirmation} onChange={event => { setDeleteConfirmation(event.target.value); setDeleteError('') }} placeholder={account.email} /></label>
        {deleteError && <p className="error" role="alert">{deleteError}</p>}
        <div className="hero-actions">
          <Button type="submit" disabled={deleting || !confirmationMatches}>{deleting ? 'Deleting…' : 'Permanently delete my account'}</Button>
          <Button variant="ghost" onClick={() => { setDeleteOpen(false); setDeleteConfirmation(''); setDeleteError('') }}>Keep my account</Button>
        </div>
      </form>}
    </Card>

    <Card>
      <h2>Need help?</h2>
      <p>Questions about your account, an audit, or something that went wrong? See the <Link to="/contact">contact page</Link>.</p>
    </Card>
  </div>
}
