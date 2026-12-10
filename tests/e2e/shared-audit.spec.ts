import { expect, test } from '@playwright/test'

/**
 * Shared audit reports (S12). The function layer does not exist in the
 * e2e build (vite preview serves the static build only), so the specs
 * stub `/.netlify/functions/audit-share-*` with page.route — the real
 * React components and real fetch paths are exercised, the network layer
 * is stubbed. Same reason existing e2e specs only test generated
 * HTML/demo-mode pages.
 */

// Enough shape for the shared view's panels: hero, health, performance,
// intelligence, evidence coverage and findings.
const sharedAudit = {
  id: 'audit-shared-1',
  websiteId: 'website-1',
  url: 'https://example.com/',
  createdAt: '2026-12-09T10:00:00.000Z',
  durationMs: 45000,
  scores: [
    { category: 'performance', measurement: 'measured', score: 82 },
    { category: 'accessibility', measurement: 'measured', score: 95 },
    { category: 'seo', measurement: 'measured', score: 90 },
    { category: 'usability', measurement: 'unavailable' },
    { category: 'technical', measurement: 'measured', score: 88 },
    { category: 'ai', measurement: 'measured', score: 80 },
  ],
  issues: [
    {
      id: 'issue-1',
      category: 'performance',
      severity: 'high',
      title: 'Large image slows the homepage',
      summary: 'The hero image is 1.2 MB and uncompressed.',
      impact: 'Slower first paint on mobile.',
      solution: 'Compress and resize the hero image.',
      effort: 'low',
      priority: 1,
      status: 'open',
      evidence: { status: 'measured', source: 'browser', observedAt: '2026-12-09T10:00:00.000Z', description: 'Measured 1.2 MB transfer.' },
    },
  ],
  health: {
    score: 88,
    status: 'needs-improvement',
    checks: 20,
    passed: 16,
    failed: 4,
    methodology: 'Health is measured from 20 checks across the audited pages.',
    excludedCategories: [],
  },
  stats: {
    source: 'live',
    performance: { ttfbMs: 320, fcpMs: 900, lcpMs: 2100, cls: 0.02, inpMs: 88, inpSynthetic: false, inpInteractions: 12, domContentLoadedMs: 1200 },
    discovery: { discoveredPageCount: 3, pagesAudited: 3, totalPages: 3, technologySignals: ['React'] },
  },
  standards: ['WCAG 2.2 AA', 'Core Web Vitals', 'Technical SEO'],
}

// The workspace view in e2e mode reads the browser-storage repository, so
// the owner flow seeds its own audit there instead of relying on the
// removed deterministic seed data.
const sharedWebsite = {
  id: 'website-1',
  name: 'Example site',
  url: 'https://example.com/',
  createdAt: '2026-12-09T10:00:00.000Z',
}

const UNAVAILABLE_BODY = JSON.stringify({
  error: { code: 'SHARE_NOT_FOUND', message: 'This shared report link is not available. It may have expired or been revoked.' },
})

test.describe('shared audit reports', () => {
  test('renders the full report with no sign-in, no workspace links and no action controls', async ({ page }) => {
    await page.route('**/.netlify/functions/audit-share-get*', async route => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ audit: sharedAudit, websiteName: 'Example site' }) })
    })

    await page.goto('/s/token-valid-1')

    await expect(page.getByRole('heading', { name: 'Example site' })).toBeVisible()
    await expect(page.getByText('Shared by Ottimo — read-only report')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'How the page performed' })).toBeVisible()
    await expect(page.getByText('What these numbers actually mean')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Evidence, meaning and recommendations' })).toBeVisible()
    await expect(page.getByText('Large image slows the homepage')).toBeVisible()

    // Read-only: nothing in the shared view links into the workspace or
    // offers a workspace action.
    await expect(page.locator('a[href^="/app/"]')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Run again' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Share' })).toHaveCount(0)
    await expect(page.getByText('Engineer diagnostics')).toHaveCount(0)
    await expect(page.getByText('Partial audit')).toHaveCount(0)
  })

  test('unknown, expired and revoked links show the same plain error', async ({ page }) => {
    await page.route('**/.netlify/functions/audit-share-get*', async route => {
      await route.fulfill({ status: 404, contentType: 'application/json', body: UNAVAILABLE_BODY })
    })

    for (const token of ['token-unknown', 'token-expired', 'token-revoked']) {
      await page.goto(`/s/${token}`)
      await expect(page.getByRole('heading', { name: 'Shared report unavailable' })).toBeVisible()
      await expect(page.getByText('This shared report link is not available. It may have expired or been revoked.')).toBeVisible()
    }
  })

  test('owner create → copy → revoke → link dead', async ({ page }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    // Seed the workspace view's own audit: there is no seed data any more.
    await page.addInitScript(([website, audit]) => {
      localStorage.setItem('ottimo-websites', JSON.stringify([website]))
      localStorage.setItem('ottimo-audits', JSON.stringify([audit]))
    }, [sharedWebsite, sharedAudit])
    let shareActive = false
    const shareUrl = 'http://127.0.0.1:4173/s/token-owner-1'
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()

    await page.route('**/.netlify/functions/audit-share-create*', async route => {
      if (route.request().method() === 'POST') {
        shareActive = true
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ url: shareUrl, expiresAt }) })
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(shareActive ? { active: true, url: shareUrl, expiresAt } : { active: false }),
      })
    })
    await page.route('**/.netlify/functions/audit-share-revoke*', async route => {
      shareActive = false
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revoked: true }) })
    })
    await page.route('**/.netlify/functions/audit-share-get*', async route => {
      if (shareActive) {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ audit: sharedAudit, websiteName: 'Example site' }) })
      } else {
        await route.fulfill({ status: 404, contentType: 'application/json', body: UNAVAILABLE_BODY })
      }
    })

    await page.goto('/app/audits/audit-shared-1')
    await expect(page.getByRole('button', { name: 'Share' })).toBeVisible()
    await page.getByRole('button', { name: 'Share' }).click()
    await expect(page.getByRole('heading', { name: 'Share this report' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Create link' })).toBeVisible()

    await page.getByRole('button', { name: 'Create link' }).click()
    await expect(page.getByLabel('Share link')).toHaveValue(shareUrl)
    await page.getByRole('button', { name: 'Copy link' }).click()
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
    await expect(page.evaluate(() => navigator.clipboard.readText())).resolves.toBe(shareUrl)

    // The link works while it is active.
    await page.goto('/s/token-owner-1')
    await expect(page.getByRole('heading', { name: 'Example site' })).toBeVisible()

    // Revoke it from the workspace view.
    await page.goto('/app/audits/audit-shared-1')
    await page.getByRole('button', { name: 'Share' }).click()
    await expect(page.getByLabel('Share link')).toHaveValue(shareUrl)
    await page.getByRole('button', { name: 'Revoke link' }).click()
    await expect(page.getByRole('button', { name: 'Create link' })).toBeVisible()

    // The link is dead now.
    await page.goto('/s/token-owner-1')
    await expect(page.getByRole('heading', { name: 'Shared report unavailable' })).toBeVisible()
  })
})
