import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'

describe('app', () => {
  it('renders the product landing page around a clear improvement proposition', () => {
    render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: /make your website work better\. know what to fix next\./i })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /analyse your website/i }).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: /four live audit lenses\. two planned domains/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /turn website evidence into verified improvement/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /a report you can understand/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /see how ottimo turns evidence into the next action/i })).toBeInTheDocument()
    expect(screen.getByText(/This working example uses a deterministic fixture/i)).toBeInTheDocument()
    expect(screen.getByText(/snapshot coverage is limited to the public portal/i)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /useful answers before you start/i })).toBeInTheDocument()
    expect(screen.getByText(/unavailable evidence is a valid result/i)).toBeInTheDocument()
    expect(screen.getByText('Evidence-led')).toBeInTheDocument()
    expect(screen.getByText('AI readiness')).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument()
  })

  it('shows a useful error when the audit form has an invalid URL', () => {
    render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
    fireEvent.change(screen.getByPlaceholderText('yourbusiness.co.uk'), { target: { value: '%%%' } })
    fireEvent.click(screen.getAllByRole('button', { name: /analyse your website/i })[0])
    expect(screen.getByRole('alert')).toHaveTextContent(/invalid url/i)
  })

  it.each([
    ['/services', /one website\. one improvement system/i, /four live audit lenses\. two planned domains/i],
    ['/example-audit', /see the evidence before you analyse your own website/i, /finding → evidence → action/i],
    ['/methodology', /measure first\. explain clearly\. improve progressively/i, /evidence has a state/i],
    ['/pricing', /start with evidence\. scale when the work demands it/i, /explore/i],
    ['/terms', /the terms for using ottimo/i, /an audit is a measurement, not a guarantee/i],
    ['/privacy', /what we collect, and why/i, /no analytics, no tracking cookies/i],
    ['/contact', /get help/i, /send us a message/i],
  ])('gives %s distinct, useful public content', (path, heading, content) => {
    render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
    expect(screen.getByText(content)).toBeInTheDocument()
  })

  it('does not send public sample-audit visitors into the signed-in audit workspace', () => {
    render(<MemoryRouter initialEntries={['/example-audit']}><App /></MemoryRouter>)
    expect(screen.queryByRole('link', { name: /open the working audit/i })).not.toBeInTheDocument()
    const workspaceLinks = screen
      .getAllByRole('link')
      .filter(link => (link.getAttribute('href') ?? '').startsWith('/app/audits'))
    expect(workspaceLinks).toHaveLength(0)
    const analyseLinks = screen.getAllByRole('link', { name: /analyse your website/i })
    expect(analyseLinks.length).toBeGreaterThan(0)
    expect(analyseLinks.every(link => link.getAttribute('href') === '/#start')).toBe(true)
  })

  it('links the legal pages and support contact from the footer', () => {
    render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
    expect(screen.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/terms')
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy')
    expect(screen.getByRole('link', { name: 'Contact' })).toHaveAttribute('href', '/contact')
  })

  it('links the account page from the application navigation', () => {
    render(<MemoryRouter initialEntries={['/app/dashboard']}><App /></MemoryRouter>)
    const applicationNavigation = screen.getByRole('navigation', { name: /application/i })
    expect(within(applicationNavigation).getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/app/account')
  })

  it('uses grouped application navigation and a streamlined audit start surface', () => {
    render(<MemoryRouter initialEntries={['/app/audits/new']}><App /></MemoryRouter>)
    const applicationNavigation = screen.getByRole('navigation', { name: /application/i })
    expect(within(applicationNavigation).getByText('Workspace')).toBeInTheDocument()
    expect(within(applicationNavigation).getByRole('link', { name: 'Insights' })).toBeInTheDocument()
    expect(within(applicationNavigation).getByText('Reporting')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /start with your website/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /continue to audit/i })).toBeInTheDocument()
    expect(screen.getByText(/1 of 2/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /run audit/i })).not.toBeInTheDocument()
  })

  it('prepares a saved website for a direct audit action', () => {
    render(<MemoryRouter initialEntries={['/app/websites/site-wikipedia']}><App /></MemoryRouter>)
    const runAudit = screen.getByRole('link', { name: /run audit/i })
    expect(runAudit.getAttribute('href')).toMatch(/\/app\/audits\/new\/run\?url=/)
  })

  it('provides website-context navigation for the primary workspace', () => {
    render(<MemoryRouter initialEntries={['/app/websites/site-wikipedia']}><App /></MemoryRouter>)
    const websiteNavigation = screen.getByRole('navigation', { name: /website navigation/i })
    expect(websiteNavigation).toBeInTheDocument()
    expect(within(websiteNavigation).getByRole('link', { name: 'Health' })).toHaveAttribute('href', '/app/websites/site-wikipedia')
    expect(within(websiteNavigation).getByRole('link', { name: 'Audits' })).toHaveAttribute('href', '/app/audits?website=site-wikipedia')
    expect(within(websiteNavigation).getByRole('link', { name: 'Actions' })).toHaveAttribute('href', '/app/recommendations?website=site-wikipedia')
    expect(within(websiteNavigation).getByRole('link', { name: 'Performance' })).toHaveAttribute('href', '/app/performance?website=site-wikipedia')
  })

  it('keeps the website context when entering a website-scoped insight', () => {
    render(<MemoryRouter initialEntries={['/app/performance?website=site-wikipedia']}><App /></MemoryRouter>)
    const websiteNavigation = screen.getByRole('navigation', { name: /website navigation/i })
    expect(screen.getByText('site-wikipedia')).toBeInTheDocument()
    expect(within(websiteNavigation).getByRole('link', { name: 'Health' })).toHaveAttribute('href', '/app/websites/site-wikipedia')
    expect(screen.getByRole('heading', { name: /performance you can feel/i })).toBeInTheDocument()
  })

  it('keeps website context alongside the audit workflow', () => {
    render(<MemoryRouter initialEntries={['/app/audits/audit-wikipedia']}><App /></MemoryRouter>)
    expect(screen.getByRole('navigation', { name: /website navigation/i })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: /audit workflow/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /know what matters\. know what to do next/i })).toBeInTheDocument()
  })

  it('renders dashboard route', () => {
    render(<MemoryRouter initialEntries={['/app/dashboard']}><App /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: /your digital presence at a glance/i })).toBeInTheDocument()
  })

  it('presents the audit as an evidence-to-verification workflow', () => {
    render(<MemoryRouter initialEntries={['/app/audits/audit-wikipedia']}><App /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: /know what matters\. know what to do next/i })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: /audit workflow/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /review action queue/i })).toBeInTheDocument()
    expect(screen.getAllByText(/measured findings/i).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: /know what ottimo actually observed/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /did anything change/i })).toBeInTheDocument()
  })

  it('exposes an evidence explorer with page and resource scope filters', () => {
    render(<MemoryRouter initialEntries={['/app/audits/audit-wikipedia']}><App /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: /why was this finding reported/i })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: /evidence scope/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /resource-scoped/i })).toBeInTheDocument()
    expect(screen.getAllByText(/measured findings/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/inspect supporting evidence/i).length).toBeGreaterThan(0)
  })

  it.each([
    ['/app/search'],
    ['/app/ai-readiness'],
    ['/no-such-page'],
  ])('shows a helpful page for unknown routes (%s) instead of a blank shell', (path) => {
    render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: /this page doesn't exist/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /back to the homepage/i })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: /go to your workspace/i })).toHaveAttribute('href', '/app/dashboard')
  })
})
