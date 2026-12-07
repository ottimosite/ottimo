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
      <Card><span className="eyebrow">Coverage</span><strong className="big-number">{sites.length}</strong><p>{sites.length === 1 ? '1 property' : `${sites.length} properties`} in your workspace</p></Card>
    </div>
    <Card>
      <div className="section-head"><h2>All websites</h2><span className="muted">Your workspace</span></div>
      {loading
        ? <p className="muted">Loading websites…</p>
        : loadError
          ? <p className="error" role="alert">{loadError}</p>
          : <div className="table-wrap"><table><thead><tr><th>Name</th><th>URL</th><th>Last audit</th><th /></tr></thead><tbody>
            {sites.map(s => <tr key={s.id}><td><strong>{s.name}</strong></td><td>{s.url}</td><td>{auditedIds.has(s.id) ? 'Available' : 'Not audited'}</td><td><Link to={`/app/audits/new?website=${encodeURIComponent(s.id)}`}>Audit →</Link></td></tr>)}
          </tbody></table></div>}
    </Card>
  </div>
}
