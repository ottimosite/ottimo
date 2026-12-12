import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { publicContent } from '../../src/pages/public-content.mjs'

const routes = [
  { path: '/', title: 'Prove the work worked. Performance verification for agencies. — Ottimo', heading: 'Prove the work worked. For your clients, with evidence.' },
  { path: '/services/', title: 'Verification — Ottimo', heading: 'Independent verification for your clients\' sites.' },
  { path: '/methodology/', title: 'Methodology — Ottimo', heading: 'Measure first. Explain clearly. Improve progressively.' },
  { path: '/pricing/', title: 'Pricing — Ottimo', heading: 'Verification for one client site, or across your client list.' },
  { path: '/contact/', title: 'Contact — Ottimo', heading: 'Get help.' },
]

test.describe('generated public rendering', () => {
  for (const route of routes) {
    test('serves meaningful generated HTML for ' + route.path, async ({ request }) => {
      const response = await request.get(route.path)
      expect(response.ok()).toBeTruthy()
      const html = await response.text()
      expect(html).toContain('<h1>')
      expect(html).toContain(route.heading)
      expect(html).toContain('<title>' + route.title + '</title>')
      expect(html).toContain('<link rel="canonical"')
      expect(html).toMatch(/<meta name="robots" content="index,follow"\/?>/)
      expect(html).toContain('Start with your website')
      expect(html).toContain('Methodology')
      expect(html).toContain('Pricing')
      expect(html).not.toContain('Concept lab')
      expect(html).not.toContain('href="/performance"')
      // /contact is a real generated page since M7 (#342): the footer links it.
      expect(html).toContain('href="/contact"')
      expect(html).toContain('<meta property="og:image" content="https://ottimo-site.netlify.app/og-image.svg">')
    })
  }

  test('generated home and services pages distinguish live and planned audit domains', async ({ request }) => {
    for (const path of ['/', '/services/']) {
      const response = await request.get(path)
      const html = await response.text()

      // Shell and app share public-content.mjs (S5): the generated pages
      // carry the app's coverage heading and live/planned distinction,
      // not the shell's old paraphrases.
      expect(html).toContain(publicContent.home.coverageSection.heading)
      expect(html).toContain('Experience')
      expect(html).toContain('Planned — not measured yet')
      expect(html).not.toContain('Live audits today. Product direction next.')
      expect(html).not.toContain('Five live audit areas.')
    }
  })

  test('public content remains available with JavaScript disabled', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    for (const route of routes) {
      await page.goto(route.path)
      await expect(page.locator('h1')).toHaveText(route.heading)
      await expect(page.getByRole('link', { name: 'Start with your website' }).first()).toHaveAttribute('href', '/start')
      const primaryNav = page.getByRole('navigation', { name: 'Primary' })
      await expect(primaryNav.getByRole('link', { name: 'Verification' })).toHaveAttribute('href', '/services')
      await expect(primaryNav.getByRole('link', { name: 'Methodology' })).toHaveAttribute('href', '/methodology')
      await expect(primaryNav.getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/pricing')
      await expect(primaryNav.getByRole('link', { name: 'Contact' })).toHaveAttribute('href', '/contact')
      await expect(primaryNav.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/signin')
    }
    await context.close()
  })

  test('generated contact page carries the form and no email address', async ({ request }) => {
    const response = await request.get('/contact/')
    expect(response.ok()).toBeTruthy()
    const html = await response.text()
    expect(html).toContain('<form action="/.netlify/functions/contact-message" method="post">')
    expect(html).toContain('name="email"')
    expect(html).toContain('name="message"')
    expect(html).not.toContain('mailto:')
    expect(html).not.toContain(['bad', 'zerr'].join(''))
  })

  test('generated files exist in the production build', async () => {
    for (const route of routes) {
      const file = route.path === '/' ? 'dist/index.html' : 'dist' + route.path + 'index.html'
      await expect(readFile(file, 'utf8')).resolves.toContain(route.heading)
    }
  })

  test('unknown public paths get a generated 404 page, not the homepage shell', async () => {
    const html = await readFile('dist/404.html', 'utf8')
    expect(html).toContain('<title>Page not found — Ottimo</title>')
    expect(html).toContain("This page doesn't exist.")
    expect(html).toMatch(/<meta name="robots" content="noindex,follow"\/?>/)
    expect(html).toContain('href="/"')
    expect(html).toContain('href="/contact"')
    expect(html).toContain('href="/pricing"')
    expect(html).not.toContain('Go to your workspace')
    expect(html).not.toContain('Prove the work worked. For your clients, with evidence.</h1>')
  })

  test('netlify redirects scope the SPA fallback and send /support to /contact', async () => {
    const toml = await readFile('netlify.toml', 'utf8')
    // No catch-all rewrite: unknown paths must reach dist/404.html with a
    // real 404 status instead of the homepage shell with HTTP 200.
    expect(toml).not.toContain('from = "/*"')
    expect(toml).toContain('from = "/support"')
    expect(toml).toContain('to = "/contact"')
    for (const path of ['/app', '/app/*', '/start', '/signin', '/s/*', '/auth/*']) {
      expect(toml).toContain('from = "' + path + '"')
    }
  })

  test('shell chrome and copy match the shared public content (S5 drift guard)', async ({ request }) => {
    // Every generated route carries the same nav (incl. Sign in), CTA and
    // footer as the mounted app, because both render from
    // public-content.mjs. These assertions fail if the generator ever
    // hardcodes its own copy again.
    for (const path of ['/', '/services/', '/methodology/', '/pricing/', '/terms/', '/privacy/', '/contact/']) {
      const response = await request.get(path)
      const html = await response.text()
      for (const [href, label] of publicContent.chrome.primaryNav) {
        expect(html).toContain('href="' + href + '">' + label + '</a>')
      }
      expect(html).toContain('href="' + publicContent.chrome.cta.href + '">' + publicContent.chrome.cta.label + '</a>')
      expect(html).not.toContain('href="/app/audits/new"')
      for (const line of publicContent.chrome.footerLines) {
        expect(html).toContain(line)
      }
      expect(html).not.toContain('Digital presence, made measurable.</p>')
    }
  })

  test('generated pricing shell carries every shared plan detail', async ({ request }) => {
    const response = await request.get('/pricing/')
    const html = await response.text()
    for (const plan of publicContent.plans) {
      expect(html).toContain(plan.name)
      expect(html).toContain(plan.tagline)
      expect(html).toContain(plan.priceUsdMonthly === 0 ? 'Free' : '$' + plan.priceUsdMonthly + ' per month')
      for (const inclusion of plan.inclusions) {
        expect(html).toContain(inclusion)
      }
    }
    expect(html).toContain(publicContent.pricing.expectations.items[2])
  })

  test('generated legal shells carry the shared text and last-updated date', async ({ request }) => {
    for (const [path, page] of [['/terms/', publicContent.legal.terms], ['/privacy/', publicContent.legal.privacy]] as const) {
      const response = await request.get(path)
      const html = await response.text()
      expect(html).toContain('<title>' + page.metaTitle + ' — Ottimo</title>')
      expect(html).toContain(page.heading)
      expect(html).toContain('Last updated: ' + publicContent.legal.lastUpdated)
      for (const section of page.sections) {
        expect(html).toContain(section.title)
      }
    }
  })

  test('generated home shell has no lead form and CTAs go to signup', async ({ request }) => {
    const response = await request.get('/')
    const html = await response.text()
    expect(html).not.toContain('id="start"')
    expect(html).not.toContain('<form action="/start" method="get">')
    expect(html).toContain('href="/start">Start with your website</a>')
    expect(html).toContain(publicContent.home.education.eyebrow)
  })
})
