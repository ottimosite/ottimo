import { expect, test } from '@playwright/test'
import { installPageObservers, readLoadPhaseMetrics, readVitalEntries } from '../../src/audit-engine/collector'
import { computeCls } from '../../src/audit-engine/web-vitals'

// Regression test for the live breakage of 2026-12-08: every audit
// failed with "readVitalEntries is not defined". The load-phase
// evaluate callback called the module-scope readVitalEntries(), but
// Playwright serialises only the callback itself, so the helper did
// not exist in the page. The fake-page unit tests in
// collector.test.ts cannot catch this — their evaluate stub just
// invokes the function in Node, where the closure resolves. So this
// spec evaluates the exact callbacks collect() passes to
// page.evaluate in a real browser page: if either one closes over a
// module-scope value, the page throws ReferenceError and this fails.
test.describe('collector evaluate callbacks are self-contained', () => {
  test('readLoadPhaseMetrics evaluates in a real page', async ({ page }) => {
    await page.setContent('<!doctype html><html lang="en"><head><title>Serialisation check</title></head><body><h1>hi</h1></body></html>')
    const metrics = await page.evaluate(readLoadPhaseMetrics)
    expect(metrics.title).toBe('Serialisation check')
    expect(metrics.language).toBe('en')
    expect(typeof metrics.timing).toBe('object')
    expect(typeof metrics.secureContext).toBe('boolean')
  })

  test('readVitalEntries evaluates in a real page', async ({ page }) => {
    await page.setContent('<!doctype html><html><head><title>x</title></head><body></body></html>')
    const entries = await page.evaluate(readVitalEntries)
    expect(Array.isArray(entries.layoutShiftEntries)).toBe(true)
    expect(Array.isArray(entries.eventEntries)).toBe(true)
  })

  test('readVitalEntries returns empty arrays when the observers were never installed', async ({ page }) => {
    await page.setContent('<!doctype html><html><head><title>x</title></head><body></body></html>')
    const entries = await page.evaluate(readVitalEntries)
    expect(entries.layoutShiftEntries).toEqual([])
    expect(entries.eventEntries).toEqual([])
  })

  test('installPageObservers records a real layout shift', async ({ page }) => {
    await page.setContent(`<!doctype html><html><head><title>shift</title></head><body>
      <div id="grower" style="height:100px;background:red"></div>
      <p id="below">content below that moves when the grower grows</p>
    </body></html>`)
    await page.evaluate(installPageObservers)
    // Let the page settle first: a shift caused within 500 ms of page
    // setup is marked hadRecentInput and excluded from CLS, per the
    // spec. The collector reads load-phase entries after its settle
    // window, so this mirrors the real timing.
    await page.waitForTimeout(600)
    await page.evaluate(() => {
      const grower = document.getElementById('grower') as HTMLElement
      grower.style.height = '200px'
    })
    await page.waitForTimeout(300)
    const entries = await page.evaluate(readVitalEntries)
    expect(entries.layoutShiftEntries.length).toBeGreaterThan(0)
    expect(entries.layoutShiftEntries[0].value).toBeGreaterThan(0)
    expect(computeCls(entries.layoutShiftEntries)).toBeGreaterThan(0)
  })
})
