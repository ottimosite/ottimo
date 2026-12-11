import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ServerAuditProvider } from '../../services/server-audit'
import { localRepository } from '../../services/local-repository'
import { canonicaliseUrl, isValidUrl } from '../../lib/validation'
import { Button, Card, PageHeading } from '../../components/ui'
import type { Audit, Website } from '../../types/domain'

export function Websites() {
  const e2eMode = import.meta.env.MODE === 'e2e'
  const [sites, setSites] = useState<Website[]>(() => (e2eMode ? localRepository.websites() : []))
  const [audits, setAudits] = useState<Audit[]>(() => (e2eMode ? localRepository.audits() : []))
  const [loading, setLoading] = useState(!e2eMode)
  const [loadError, setLoadError] = useState('')
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [renamingId, setRenamingId] = useState('')
  const [renameName, setRenameName] = useState('')
  const [confirmingId, setConfirmingId] = useState('')
  const [actionError, setActionError] = useState('')
  const [busyId, setBusyId] = useState('')

  // Websites live in the workspace on the server. The previous version kept
  // them in browser localStorage only, so an added website never reached
  // the audit check and could not be audited.
  useEffect(() => {
    if (e2eMode) return
    let cancelled = false
    void new ServerAuditProvider().listAudits()
      .then(result => {
        if (cancelled) return
        setSites(result.websites)
        setAudits(result.audits)
        setLoading(false)
      })
      .catch(cause => {
        if (cancelled) return
        setLoadError(cause instanceof Error ? cause.message : 'The websites could not be loaded.')
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [e2eMode])

  const add = async () => {
    const canonicalUrl = canonicaliseUrl(url)
    if (!name.trim() || !isValidUrl(canonicalUrl)) {
      setError('Add a name and a valid http(s) URL.')
      return
    }
    setError('')
    if (e2eMode) {
      const next = [...sites, { id: `site-${Date.now()}`, name: name.trim(), url: canonicalUrl, createdAt: new Date().toISOString() }]
      setSites(next)
      localRepository.saveWebsites(next)
      setName('')
      setUrl('')
      return
    }
    setSaving(true)
    try {
      const { website } = await new ServerAuditProvider().addWebsite(name.trim(), canonicalUrl)
      setSites(current => [...current.filter(item => item.id !== website.id), website])
      setName('')
      setUrl('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The website could not be added.')
    } finally {
      setSaving(false)
    }
  }

  const startRename = (site: Website) => {
    setRenamingId(site.id)
    setRenameName(site.name)
    setConfirmingId('')
    setActionError('')
  }

  const saveRename = async (site: Website) => {
    const next = renameName.trim()
    if (!next) {
      setActionError('Give the website a name.')
      return
    }
    if (next === site.name) {
      setRenamingId('')
      return
    }
    if (e2eMode) {
      const updated = sites.map(item => item.id === site.id ? { ...item, name: next } : item)
      setSites(updated)
      localRepository.saveWebsites(updated)
      setRenamingId('')
      return
    }
    setBusyId(site.id)
    setActionError('')
    try {
      const { website } = await new ServerAuditProvider().renameWebsite(site.id, next)
      setSites(current => current.map(item => item.id === website.id ? website : item))
      setRenamingId('')
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'The website could not be renamed.')
    } finally {
      setBusyId('')
    }
  }

  // Removing a website keeps its audits: they live in the tenant's audit
  // envelope with their own URL, so they stay listed and readable in the
  // Audits list (shown under their URL) and any share links keep working.
  // The confirm step exists because removal cannot be undone — with the
  // free tier allowing one site, a mistyped URL is the reason this exists,
  // and an accidental tap must not strand the user without a website.
  const confirmRemove = async (site: Website) => {
    if (e2eMode) {
      const next = sites.filter(item => item.id !== site.id)
      setSites(next)
      localRepository.saveWebsites(next)
      setConfirmingId('')
      return
    }
    setBusyId(site.id)
    setActionError('')
    try {
      await new ServerAuditProvider().deleteWebsite(site.id)
      setSites(current => current.filter(item => item.id !== site.id))
      setConfirmingId('')
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'The website could not be removed.')
    } finally {
      setBusyId('')
    }
  }

  const auditedIds = new Set(audits.map(audit => audit.websiteId))

  return <div className="stack">
    <PageHeading eyebrow="Websites" title="Websites under care." description="Keep every property organised and ready for its next audit." />
    <div className="grid-2">
      <Card><h2>Add a website</h2><div className="form-grid">
        <label>Website name<input value={name} onChange={e => setName(e.target.value)} placeholder="My business" /></label>
        <label>URL<input value={url} onChange={e => setUrl(e.target.value)} placeholder="example.com" /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <Button onClick={add} disabled={saving}>{saving ? 'Adding…' : 'Add website'}</Button>
      </div></Card>
      <Card><span className="eyebrow">Coverage</span>{loading ? <p className="muted">Loading websites…</p> : <><strong className="big-number">{sites.length}</strong><p>{sites.length === 1 ? '1 property' : `${sites.length} properties`} in your workspace</p></>}</Card>
    </div>
    <Card>
      <div className="section-head"><h2>All websites</h2><span className="muted">Your workspace</span></div>
      {actionError && <p className="error" role="alert">{actionError}</p>}
      {loading
        ? <p className="muted">Loading websites…</p>
        : loadError
          ? <p className="error" role="alert">{loadError}</p>
          : <div className="table-wrap"><table><thead><tr><th>Name</th><th>URL</th><th>Last audit</th><th /></tr></thead><tbody>
            {sites.map(s => <tr key={s.id}>
              <td>{renamingId === s.id
                ? <input value={renameName} onChange={e => setRenameName(e.target.value)} aria-label={`New name for ${s.name}`} />
                : <strong>{s.name}</strong>}</td>
              <td>{s.url}</td>
              <td>{auditedIds.has(s.id) ? 'Available' : 'Not audited'}</td>
              <td>{renamingId === s.id
                ? <span>
                    <Button variant="primary" disabled={busyId === s.id} onClick={() => saveRename(s)}>{busyId === s.id ? 'Saving…' : 'Save'}</Button>{' '}
                    <Button variant="ghost" onClick={() => setRenamingId('')}>Cancel</Button>
                  </span>
                : confirmingId === s.id
                  ? <span>
                      <span className="muted">Remove {s.name}? Its audits will be kept.</span>{' '}
                      <Button variant="secondary" disabled={busyId === s.id} onClick={() => confirmRemove(s)}>{busyId === s.id ? 'Removing…' : 'Remove website'}</Button>{' '}
                      <Button variant="ghost" onClick={() => setConfirmingId('')}>Cancel</Button>
                    </span>
                  : <span>
                      <Link to={`/app/audits/new?website=${encodeURIComponent(s.id)}`}>Audit →</Link>{' '}
                      <Button variant="ghost" onClick={() => startRename(s)}>Rename</Button>{' '}
                      <Button variant="ghost" onClick={() => { setConfirmingId(s.id); setRenamingId(''); setActionError('') }}>Remove</Button>
                    </span>}</td>
            </tr>)}
          </tbody></table></div>}
    </Card>
  </div>
}
