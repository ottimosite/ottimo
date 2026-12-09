import { expect, test } from '@playwright/test'
import { installPageObservers, readVitalEntries } from '../../src/audit-engine/collector'
import { runInteractionPass } from '../../src/audit-engine/interaction-pass'
import { computeInp } from '../../src/audit-engine/web-vitals'

// Regression test for the live finding of 2026-12-08: a fresh audit of
// https://adrian-portfolio-2026.netlify.app/ (96/100, 115 checks) still
// reported INP "Not measured". The synthetic interaction pass only
// drove buttons/toggles/inputs, and the portfolio's pages have zero
// buttons and zero inputs — only links (27 on the homepage). The pass
// found 0 candidates on every page, completed 0 interactions, and
// computeInp returned undefined. The fake-page unit tests in
// interaction-pass.test.ts cannot catch this — their evaluate stub
// returns canned candidates — so this spec drives the real pass
// against a real link-only page in a real browser.
//
// The fixture mirrors the portfolio homepage: nav links, project
// links and footer links, no buttons, no inputs. It is served over
// HTTP via route.fulfill so links resolve, like a real site. The
// route handler also mirrors the collector: any document navigation
// attempted while the pass runs is aborted and recorded — a click
// that reaches the network means the link guard failed.
const LINK_ONLY_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Link-only fixture</title></head>
<body>
<header><nav>
<a href="/">Home</a>
<a href="/work">Work</a>
<a href="/about">About</a>
<a href="/contact">Contact</a>
<a href="https://github.com/abadiu">GitHub</a>
</nav></header>
<main id="main">
<h1>Selected work</h1>
<a href="/work/ottimo">Ottimo</a>
<a href="/work/personal-dashboard">Personal dashboard</a>
<a href="/work/warpdrive">Warpdrive</a>
<a href="/work/local-ai-environment">Local AI environment</a>
<a href="#main">Skip to content</a>
<a href="https://example.com/external">External</a>
</main>
<footer>
<a href="/">Home</a>
<a href="/work">Work</a>
<a href="/about">About</a>
<a href="/contact">Contact</a>
<a href="https://github.com/abadiu">GitHub</a>
<a href="/work/ottimo">Ottimo</a>
<a href="/work/personal-dashboard">Personal dashboard</a>
<a href="/work/warpdrive">Warpdrive</a>
</footer>
</body></html>`

const FIXTURE_URL = 'http://fixture.test/fixture.html'

// A page with buttons and inputs, like a real store page (modelled
// on bleame.com, whose live audit still reported INP "Not measured"
// even though its pages have buttons): the old pass drove these fine,
// but the entries were never read — getEntriesByType('event') never
// returns them. This test pins the observer path for button pages.
const BUTTON_PAGE_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Button fixture</title></head>
<body>
<header><button id="menu" type="button">Menu</button></header>
<main>
<button id="toggle" type="button">Show details</button>
<input type="checkbox" id="agree">
<input type="text" id="search" aria-label="Search">
<button id="plain">Plain button</button>
</main>
</body></html>`

test.describe('interaction pass on a link-only page', () => {
  test('measures INP from link clicks without navigating', async ({ page }) => {
    const navigationAttempts: string[] = []
    await page.route('**/*', async route => {
      const url = route.request().url()
      if (url === FIXTURE_URL) {
        await route.fulfill({ status: 200, contentType: 'text/html', body: LINK_ONLY_HTML })
        return
      }
      if (route.request().isNavigationRequest()) {
        navigationAttempts.push(url)
        await route.abort()
        return
      }
      await route.continue()
    })
    // Same setup as the collector: the vital-entry observers are
    // installed before navigation, so they capture the whole page
    // lifetime (load + interaction pass).
    await page.addInitScript(installPageObservers)
    await page.goto(FIXTURE_URL)

    const result = await runInteractionPass(page)

    // The pass must drive real interactions: 20 link candidates, cap
    // 16. A result of 1 would mean it broke early on a URL change.
    expect(result.completed).toBeGreaterThanOrEqual(10)
    expect(page.url()).toBe(FIXTURE_URL)
    expect(navigationAttempts).toEqual([])

    const entries = await page.evaluate(readVitalEntries)
    const inpMs = computeInp(entries.eventEntries)
    expect(inpMs).toBeDefined()
    expect(inpMs).toBeGreaterThanOrEqual(0)

    // The guard is installed only for the pass and removed afterwards.
    const guardLeft = await page.evaluate(
      () => (window as unknown as Record<string, unknown>).__ottimoLinkClickGuard,
    )
    expect(guardLeft).toBeUndefined()
  })

  test('measures INP on a button-and-input page', async ({ page }) => {
    await page.route('**/*', async route => {
      if (route.request().url() === FIXTURE_URL) {
        await route.fulfill({ status: 200, contentType: 'text/html', body: BUTTON_PAGE_HTML })
        return
      }
      await route.continue()
    })
    await page.addInitScript(installPageObservers)
    await page.goto(FIXTURE_URL)

    const result = await runInteractionPass(page)

    expect(result.completed).toBeGreaterThan(0)
    const entries = await page.evaluate(readVitalEntries)
    const inpMs = computeInp(entries.eventEntries)
    expect(inpMs).toBeDefined()
    expect(inpMs).toBeGreaterThanOrEqual(0)
  })
})
