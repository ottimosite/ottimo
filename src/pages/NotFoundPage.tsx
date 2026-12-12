import { Link } from 'react-router-dom'
import { Card, PageHeading } from '@ottimo/components'
import { publicContent } from './public-content.mjs'

// Copy shared with the generated dist/404.html shell via public-content.mjs
// so the two 404 pages cannot drift (S5).
const { notFound } = publicContent

export function NotFoundPage() {
  return <div className="stack">
    <PageHeading eyebrow={notFound.eyebrow} title={notFound.heading} description={notFound.description} />
    <Card className="empty-state">
      <span className="eyebrow">{notFound.cardEyebrow}</span>
      <h2>{notFound.cardHeading}</h2>
      <p>{notFound.cardBody}</p>
      <div className="hero-actions">
        {notFound.links.map((link, index) => index === 0
          ? <Link key={link.href} className="btn btn-primary" to={link.href}>{link.label}</Link>
          : <Link key={link.href} className="text-link" to={link.href}>{link.label} →</Link>)}
      </div>
    </Card>
  </div>
}
