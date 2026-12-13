import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { saveTestWorkspace } from './test-data'

describe('app', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('renders the product landing page around a clear improvement proposition', () => {
    render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: /prove the work worked\. for your clients, with evidence\./i })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /start with your website/i }).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: /five lenses, measured on every audit/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /a verification loop, not another audit score/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /a report you can hand to your client/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /useful answers before you start/i })).toBeInTheDocument()
    expect(screen.getByText(/unavailable evidence is a valid result/i)).toBeInTheDocument()
    expect(screen.getByText('Evidence-led')).toBeInTheDocument()
    expect(screen.getByText('AI readiness')).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument()
  })

  it('sends frontpage CTAs straight to signup with no lead form', () => {
    render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
    expect(screen.queryByPlaceholderText('yourbusiness.co.uk')).not.toBeInTheDocument()
    for (const link of screen.getAllByRole('link', { name: /start with your website/i })) {
      expect(link).toHaveAttribute('href', '/start')
    }
  })

  it.each([
    ['/how-it-works', /independent verification for your clients' sites/i, /evidence has a state/i],
    ['/local-setup', /audit your live site from your own machine/i, /why run it locally/i],
    ['/pricing', /start free\. bring a client site for a human-led audit/i, /free hosted experience/i],
    ['/terms', /the terms for using ottimo/i, /an audit is a measurement, not a guarantee/i],
    ['/privacy', /what we collect, and why/i, /no analytics, no tracking cookies/i],
    ['/contact', /get help/i, /send us a message/i],
  ])('gives %s distinct, useful public content', (path, heading, content) => {
    render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
    expect(screen.getByText(content)).toBeInTheDocument()
  })

  it('links the legal pages and support contact from the footer', () => {
    render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
    expect(screen.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/terms')
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy')
    // Contact is footer-only since the lean-nav refresh.
    const contactLinks = screen.getAllByRole('link', { name: 'Contact' })
    expect(contactLinks).toHaveLength(1)
    expect(contactLinks[0]).toHaveAttribute('href', '/contact')
    const primaryNav = screen.getByRole('navigation', { name: 'Primary' })
    expect(within(primaryNav).queryByRole('link', { name: 'Contact' })).not.toBeInTheDocument()
    expect(within(primaryNav).getByRole('link', { name: 'How it works' })).toHaveAttribute('href', '/how-it-works')
    expect(within(primaryNav).getByRole('link', { name: 'Local setup' })).toHaveAttribute('href', '/local-setup')
  })

  it('renders a useful 404 page that does not send signed-out visitors to the workspace', () => {
    render(<MemoryRouter initialEntries={['/no-such-page']}><App /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: /this page doesn't exist/i })).toBeInTheDocument()
    const main = screen.getByRole('main')
    expect(within(main).getByRole('link', { name: /back to the homepage/i })).toHaveAttribute('href', '/')
    expect(within(main).getByRole('link', { name: /contact us/i })).toHaveAttribute('href', '/contact')
    expect(within(main).getByRole('link', { name: /see pricing/i })).toHaveAttribute('href', '/pricing')
    expect(screen.queryByRole('link', { name: /go to your workspace/i })).not.toBeInTheDocument()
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
    saveTestWorkspace()
    render(<MemoryRouter initialEntries={['/app/websites/site-test-1']}><App /></MemoryRouter>)
    const runAudit = screen.getByRole('link', { name: /run audit/i })
    expect(runAudit.getAttribute('href')).toMatch(/\/app\/audits\/new\/run\?url=/)
  })

  it('provides website-context navigation for the primary workspace', () => {
    saveTestWorkspace()
    render(<MemoryRouter initialEntries={['/app/websites/site-test-1']}><App /></MemoryRouter>)
    const websiteNavigation = screen.getByRole('navigation', { name: /website navigation/i })
    expect(websiteNavigation).toBeInTheDocument()
    expect(within(websiteNavigation).getByRole('link', { name: 'Health' })).toHaveAttribute('href', '/app/websites/site-test-1')
    expect(within(websiteNavigation).getByRole('link', { name: 'Audits' })).toHaveAttribute('href', '/app/audits?website=site-test-1')
    expect(within(websiteNavigation).getByRole('link', { name: 'Actions' })).toHaveAttribute('href', '/app/recommendations?website=site-test-1')
    expect(within(websiteNavigation).getByRole('link', { name: 'Performance' })).toHaveAttribute('href', '/app/performance?website=site-test-1')
  })

  it('keeps the website context when entering a website-scoped insight', () => {
    saveTestWorkspace()
    render(<MemoryRouter initialEntries={['/app/performance?website=site-test-1']}><App /></MemoryRouter>)
    const websiteNavigation = screen.getByRole('navigation', { name: /website navigation/i })
    expect(screen.getByText('Example site')).toBeInTheDocument()
    expect(within(websiteNavigation).getByRole('link', { name: 'Health' })).toHaveAttribute('href', '/app/websites/site-test-1')
    expect(screen.getByRole('heading', { name: /performance you can feel/i })).toBeInTheDocument()
  })

  it('keeps website context alongside the audit workflow', () => {
    saveTestWorkspace()
    render(<MemoryRouter initialEntries={['/app/audits/audit-test-1']}><App /></MemoryRouter>)
    expect(screen.getByRole('navigation', { name: /website navigation/i })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: /audit workflow/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /know what matters\. know what to do next/i })).toBeInTheDocument()
  })

  it('renders dashboard route', () => {
    render(<MemoryRouter initialEntries={['/app/dashboard']}><App /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: /your digital presence at a glance/i })).toBeInTheDocument()
  })

  it('presents the audit as an evidence-to-verification workflow', () => {
    saveTestWorkspace()
    render(<MemoryRouter initialEntries={['/app/audits/audit-test-1']}><App /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: /know what matters\. know what to do next/i })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: /audit workflow/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /review action queue/i })).toBeInTheDocument()
    expect(screen.getAllByText(/measured findings/i).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: /know what ottimo actually observed/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /did anything change/i })).toBeInTheDocument()
  })

  it('exposes an evidence explorer with page and resource scope filters', () => {
    saveTestWorkspace()
    render(<MemoryRouter initialEntries={['/app/audits/audit-test-1']}><App /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /evidence view/i }))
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
    expect(screen.getByRole('link', { name: /contact us/i })).toHaveAttribute('href', '/contact')
  })
})
