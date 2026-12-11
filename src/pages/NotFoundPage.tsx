import { Link } from 'react-router-dom'
import { Card, PageHeading } from '../components/ui'

export function NotFoundPage() {
  return <div className="stack">
    <PageHeading eyebrow="Page not found" title="This page doesn't exist." description="The address may have changed, or the link may be mistyped." />
    <Card className="empty-state">
      <span className="eyebrow">Nothing here</span>
      <h2>We couldn't find that page.</h2>
      <p>Try the homepage, look at the plans, or contact us if you need help finding something.</p>
      <div className="hero-actions">
        <Link className="btn btn-primary" to="/">Back to the homepage</Link>
        <Link className="text-link" to="/contact">Contact us →</Link>
        <Link className="text-link" to="/pricing">See plans →</Link>
      </div>
    </Card>
  </div>
}
