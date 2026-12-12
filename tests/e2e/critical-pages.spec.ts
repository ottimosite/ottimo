import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { test, expect, type Page } from 'playwright/test'

const require = createRequire(import.meta.url)
const axeSourcePath = require.resolve('axe-core/axe.min.js')

async function assertNoPageErrors(page: Page) {
  const consoleErrors: string[] = []
  const requestFailures: string[] = []

  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  page.on('requestfailed', request => {
    requestFailures.push(`${request.method()} ${request.url()} — ${request.failure()?.errorText ?? 'request failed'}`)
  })

  return {
    assertClean: () => {
      expect(consoleErrors, 'browser console errors').toEqual([])
      expect(requestFailures, 'failed network requests').toEqual([])
    },
  }
}

async function runAccessibilityCheck(page: Page) {
  await page.addScriptTag({ content: await readFile(axeSourcePath, 'utf8') })
  return page.evaluate(async () => {
    const axe = (window as unknown as {
      axe: {
        run: () => Promise<{
          violations: Array<{
            id: string
            impact?: string | null
            help: string
            nodes: Array<{ target: string[] }>
          }>
        }>
      }
    }).axe
    return axe.run()
  })
}

function accessibilitySummary(
  violations: Array<{
    id: string
    impact?: string | null
    help: string
    nodes: Array<{ target: string[] }>
  }>,
) {
  return violations.map(violation => ({
    id: violation.id,
    impact: violation.impact,
    help: violation.help,
    targets: violation.nodes.map(node => node.target.join(' ')),
  }))
}

const publicRoutes = ['/', '/how-it-works', '/local-setup', '/pricing']

test.describe('public landing page', () => {
  test('keeps the hero responsive without overflow or cramped columns', async ({ browser }) => {
    const viewports = [
      { width: 1440, height: 1000, columns: 2 },
      { width: 899, height: 1000, columns: 1 },
      { width: 389, height: 844, columns: 1 },
    ]

    const baseURL = test.info().project.use.baseURL as string

    for (const viewport of viewports) {
      const context = await browser.newContext({ baseURL, viewport: { width: viewport.width, height: viewport.height } })
      const page = await context.newPage()

      try {
        await page.goto('/')

        const grid = page.locator('.lead-hero-grid')
        const heading = page.getByRole('heading', { level: 1 })

        await expect(grid).toBeVisible()
        await expect(heading).toBeVisible()

        const layout = await page.evaluate(() => {
          const grid = document.querySelector('.lead-hero-grid')
          if (!grid) return null
          return {
            viewportWidth: window.innerWidth,
            columns: getComputedStyle(grid).gridTemplateColumns,
            overflow: document.documentElement.scrollWidth > window.innerWidth,
          }
        })

        expect(layout).not.toBeNull()
        expect(layout?.viewportWidth).toBe(viewport.width)
        expect(layout?.columns.split(' ').length).toBe(viewport.columns)
        expect(layout?.overflow).toBe(false)
      } finally {
        await context.close()
      }
    }
  })

  test('keeps the homepage readable without clipped text at desktop and phone widths', async ({ browser }) => {
    const baseURL = test.info().project.use.baseURL as string

    for (const viewport of [{ width: 1440, height: 1000 }, { width: 389, height: 844 }]) {
      const context = await browser.newContext({ baseURL, viewport })
      const page = await context.newPage()

      try {
        await page.goto('/')
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

        const layout = await page.evaluate(() => {
          const main = document.querySelector('#main')
          const leadHome = document.querySelector('.lead-home')
          const heading = document.querySelector('.lead-hero h1')
          const pill = document.querySelector('.preview-status')
          const card = document.querySelector('.audit-preview')
          const headingRect = heading?.getBoundingClientRect()
          const leadHomeRect = leadHome?.getBoundingClientRect()
          const pillRect = pill?.getBoundingClientRect()
          const cardRect = card?.getBoundingClientRect()
          return {
            mainWidth: main?.getBoundingClientRect().width,
            viewportWidth: window.innerWidth,
            headingLeft: headingRect?.left,
            leadHomeLeft: leadHomeRect?.left,
            pillRight: pillRect?.right,
            cardRight: cardRect?.right,
            overflow: document.documentElement.scrollWidth > window.innerWidth,
          }
        })

        expect(layout.overflow).toBe(false)
        // The public shell main spans the viewport instead of squeezing the
        // homepage into a centred column.
        expect(layout.mainWidth).toBeCloseTo(layout.viewportWidth ?? 0, 0)
        // The hero heading starts at or after the landing container edge, so
        // its first letters are never clipped.
        expect(layout.headingLeft).toBeGreaterThanOrEqual(layout.leadHomeLeft ?? 0)
        // The MEASURED pill stays inside the rotated preview card.
        expect(layout.pillRight).toBeLessThanOrEqual((layout.cardRight ?? 0) + 1)
      } finally {
        await context.close()
      }
    }
  })

  test('keeps the auth error headline and return action visible without scrolling', async ({ page }) => {
    await page.goto('/auth/error?code=invalid-or-expired')
    const heading = page.getByRole('heading', { level: 1 })
    await expect(heading).toBeVisible()
    const action = page.getByRole('link', { name: 'Return to onboarding' })
    await expect(action).toBeVisible()

    const layout = await page.evaluate(() => {
      const heading = document.querySelector('.auth-state h1')
      const button = document.querySelector('.auth-state .btn')
      return {
        headingSize: heading ? Number.parseFloat(getComputedStyle(heading).fontSize) : 0,
        buttonBottom: button?.getBoundingClientRect().bottom ?? 0,
        viewportHeight: window.innerHeight,
      }
    })

    expect(layout.headingSize).toBeLessThanOrEqual(64)
    expect(layout.buttonBottom).toBeLessThanOrEqual(layout.viewportHeight)
  })

  test('shows the sign-in confirmation step before spending an emailed link', async ({ page }) => {
    await page.goto('/auth/confirm?token_hash=test-token&type=magiclink')
    const heading = page.getByRole('heading', { level: 1 })
    await expect(heading).toBeVisible()
    await expect(heading).toHaveText('Confirm sign-in')
    const button = page.getByRole('button', { name: 'Sign me in' })
    await expect(button).toBeVisible()

    const layout = await page.evaluate(() => {
      const heading = document.querySelector('.auth-state h1')
      const button = document.querySelector('.auth-state .btn')
      return {
        headingSize: heading ? Number.parseFloat(getComputedStyle(heading).fontSize) : 0,
        buttonBottom: button?.getBoundingClientRect().bottom ?? 0,
        viewportHeight: window.innerHeight,
      }
    })

    expect(layout.headingSize).toBeLessThanOrEqual(64)
    expect(layout.buttonBottom).toBeLessThanOrEqual(layout.viewportHeight)
  })

  test('uses the authoritative sans-serif family on public and application routes', async ({ page }) => {
    for (const route of ['/', '/app/audits']) {
      await page.goto(route)

      const typography = await page.evaluate(() => {
        const bodyFamily = getComputedStyle(document.body).fontFamily
        const textElements = Array.from(document.querySelectorAll('body *')).filter(element => {
          const style = getComputedStyle(element)
          return style.display !== 'none' && style.visibility !== 'hidden' && element.getClientRects().length > 0 && element.textContent?.trim()
        })

        return {
          bodyFamily,
          families: [...new Set(textElements.map(element => getComputedStyle(element).fontFamily))],
        }
      })

      expect(typography.bodyFamily).toContain('sans-serif')
      const genericFamilies = typography.families.flatMap(family => family.split(',').map(token => token.trim().replace(/^["']|["']$/g, '').toLowerCase()))
      expect(genericFamilies).not.toContain('serif')
      expect(genericFamilies).not.toContain('monospace')
      expect(genericFamilies).not.toContain('cursive')
      expect(genericFamilies).not.toContain('fantasy')

    }
  })

  test('keeps all active public pages free of accessibility violations and browser errors', async ({ page }) => {
    const errors = await assertNoPageErrors(page)

    for (const route of publicRoutes) {
      await page.goto(route)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      const results = await runAccessibilityCheck(page)
      expect(accessibilitySummary(results.violations), `accessibility violations on ${route}`).toEqual([])
    }

    errors.assertClean()
  })

  test('renders the core product narrative and has no accessibility violations', async ({ page }) => {
    const errors = await assertNoPageErrors(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    // The homepage's entry-point CTA is "Start with your website" — the
    // sample-audit links the old regex matched are gone (PR #427).
    await expect(page.getByRole('link', { name: /start|analyse|audit|get started/i }).first()).toBeVisible()

    const results = await runAccessibilityCheck(page)
    const violations = accessibilitySummary(results.violations)
    expect(violations, 'accessibility violations').toEqual([])
    errors.assertClean()

    await page.screenshot({
      path: `test-results/landing-${test.info().project.name}.png`,
      fullPage: true,
    })
  })
})

test.describe('onboarding and audit workspace', () => {
  test('opens onboarding and preserves the audit entry point', async ({ page }) => {
      const errors = await assertNoPageErrors(page)
      await page.goto('/app/audits/new')
      await expect(page.getByRole('heading', { level: 1 })).toContainText(/website/i)
      await expect(page.getByRole('button', { name: /continue to audit/i })).toBeVisible()
      errors.assertClean()
    })

    test('previews a website supplied by the onboarding link', async ({ page }) => {
      const errors = await assertNoPageErrors(page)
      await page.goto('/app/audits/new?url=example.com')
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Review this website.')
      await expect(page.getByLabel('Website URL')).toHaveValue('https://example.com')
      // A bare URL is not claimed to be in the workspace: the record is
      // created automatically when the audit runs.
      await expect(page.getByText('A website record will be created automatically when you run the audit.')).toBeVisible()
      errors.assertClean()
    })

  test('renders the audit list empty state without runtime errors', async ({ page }) => {
    const errors = await assertNoPageErrors(page)
    await page.goto('/app/audits')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    // No seed data any more: an empty workspace shows the genuine empty
    // state instead of a seeded audit (Batch A copy).
    await expect(page.getByText('No audits yet')).toBeVisible()
    await expect(page.getByText('You have not run an audit yet. Run your first audit and it will appear here.')).toBeVisible()
    errors.assertClean()
  })
})


test.describe('application rendered acceptance', () => {
  const applicationRoutes = ['/app/audits/new', '/app/audits']
  const viewports = [
    { width: 1440, height: 1000 },
    { width: 389, height: 844 },
  ]

  test('keeps representative application routes usable without horizontal overflow', async ({ browser }) => {
    const baseURL = test.info().project.use.baseURL as string

    for (const viewport of viewports) {
      const context = await browser.newContext({
        baseURL,
        viewport,
        reducedMotion: 'no-preference',
      })
      const page = await context.newPage()

      try {
        for (const route of applicationRoutes) {
          await page.goto(route)
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

          const layout = await page.evaluate(() => ({
            viewportWidth: window.innerWidth,
            scrollWidth: document.documentElement.scrollWidth,
            overflow: document.documentElement.scrollWidth > window.innerWidth,
          }))

          expect(layout.viewportWidth).toBe(viewport.width)
          expect(layout.overflow, `horizontal overflow on ${route} at ${viewport.width}px`).toBe(false)
        }
      } finally {
        await context.close()
      }
    }
  })

  test('keeps keyboard focus visible on representative application controls', async ({ page }) => {
    for (const route of applicationRoutes) {
      await page.goto(route)

      const control = page.getByRole('button').first()
      await expect(control).toBeVisible()
      await control.focus()

      const focus = await control.evaluate(element => {
        const style = getComputedStyle(element)
        const rect = element.getBoundingClientRect()
        return {
          outlineStyle: style.outlineStyle,
          outlineWidth: style.outlineWidth,
          outlineOffset: style.outlineOffset,
          visible: rect.width > 0 && rect.height > 0,
        }
      })

      expect(focus.visible).toBe(true)
      expect(focus.outlineStyle).not.toBe('none')
      expect(parseFloat(focus.outlineWidth)).toBeGreaterThan(0)
    }
  })

  test('honours reduced-motion preferences on representative application routes', async ({ browser }) => {
    const baseURL = test.info().project.use.baseURL as string
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 1440, height: 1000 },
      reducedMotion: 'reduce',
    })
    const page = await context.newPage()

    try {
      for (const route of applicationRoutes) {
        await page.goto(route)

        const motion = await page.evaluate(() => {
          const elements = Array.from(document.querySelectorAll('button, a, input, select, textarea, [role="button"]'))
          const animated = elements
            .map(element => {
              const style = getComputedStyle(element)
              return {
                transitionDuration: style.transitionDuration,
                animationDuration: style.animationDuration,
              }
            })
            .filter(({ transitionDuration, animationDuration }) => transitionDuration !== '0s' || animationDuration !== '0s')

          return animated
        })

        const parseDuration = (value: string) => value.endsWith('ms') ? Number.parseFloat(value) : Number.parseFloat(value) * 1000
        expect(motion.every(({ transitionDuration, animationDuration }) => parseDuration(transitionDuration) <= 0.01 && parseDuration(animationDuration) <= 0.01), `animated controls remain on ${route} with reduced motion`).toBe(true)
      }
    } finally {
      await context.close()
    }
  })
})
