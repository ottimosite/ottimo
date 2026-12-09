// Bounded synthetic-interaction pass for lab INP measurement.
//
// A lab page load performs no user interactions, so a real INP cannot
// be observed from the load alone — that is why INP used to be reported
// as unavailable. Adrian's decision (2026-12-08): the product's job is
// measuring, so the audit drives a small set of safe, scripted
// interactions on the already-loaded page and measures INP from them.
//
// The pass runs AFTER the load measurement (LCP/FCP/TTFB and the
// load-phase entries are already captured), so it cannot pollute the
// load figures. CLS is computed from the full-lifetime entries, which
// is correct per the spec — CLS is over the page lifetime, and shifts
// within 500 ms of an input are excluded by hadRecentInput anyway.
//
// Safety rules, all enforced here and in the collector:
// - Only elements that cannot navigate away: buttons (never submit),
//   toggles, checkboxes/radios, and text-like inputs (typed into, never
//   submitted). Links are candidates too, but only with the click guard
//   installed (see installLinkClickGuard): the guard cancels the click's
//   default action, so the page's own handlers still run — their
//   latency is what INP measures — while the href is never followed.
//   Submit buttons, file inputs and reset buttons are never candidates.
// - The collector aborts any document navigation while the pass runs, so
//   even a button whose handler navigates cannot leave the page.
// - The pass is time-boxed (default 5 s) and capped (default 16
//   interactions), and never launches a second browser.
// - The resulting INP is labelled synthetic everywhere it is shown: it
//   is a lab figure from scripted interactions, not real-user data.
//   With fewer than 50 interactions the web-vitals p98 estimate is the
//   longest interaction observed — that is what computeInp returns, and
//   it is what the report shows.
//
// Real-user INP is still the complement, not a replacement: field data
// should come from the CrUX API (see M-20). That needs a Google Cloud
// API key, a server-side lookup and new report fields — a separate item,
// not this pass.

import type { Page } from 'playwright'

export interface InteractionCandidate {
  kind: 'click' | 'type'
  selector: string
  label: string
  /** True when the candidate is a link: the pass must guard its click against navigation. */
  isLink?: boolean
}

export interface InteractionPassResult {
  attempted: number
  completed: number
  timedOut: boolean
  durationMs: number
}

export interface InteractionPassOptions {
  /** Total wall-clock budget for the pass. Default 5000 ms. */
  budgetMs?: number
  /** Maximum interactions to attempt. Default 16. */
  maxInteractions?: number
  /** Settle time between interactions so event entries land. Default 100 ms. */
  settleMs?: number
}

export const INTERACTION_PASS_BUDGET_MS = 5000
export const MAX_SYNTHETIC_INTERACTIONS = 16
export const INTERACTION_SETTLE_MS = 100
/** Text typed into text-like inputs. Never submitted. */
export const SYNTHETIC_INPUT_TEXT = 'test'

type InteractionPage = Pick<Page, 'evaluate' | 'locator' | 'keyboard' | 'url' | 'waitForTimeout' | 'goBack'>

/**
 * Runs in the audited page. Returns the interactive elements that are
 * safe to drive, in-viewport first, DOM order otherwise. Self-contained
 * (no closures) so Playwright can serialise it into the page.
 */
export function discoverInteractionCandidates(): InteractionCandidate[] {
  const collected: Array<InteractionCandidate & { inView: boolean }> = []
  const seen = new Set<string>()

  const isVisible = (el: Element): boolean => {
    const rect = el.getBoundingClientRect()
    if (rect.width < 2 || rect.height < 2) return false
    const style = getComputedStyle(el)
    return style.visibility !== 'hidden' && style.display !== 'none'
  }
  const inViewport = (el: Element): boolean => {
    const rect = el.getBoundingClientRect()
    return rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth
  }
  const escapeId = (id: string): string =>
    typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id.replace(/[^a-zA-Z0-9_-]/g, '\\$&')
  const selectorFor = (el: Element): string => {
    const element = el as HTMLElement
    if (element.id) return `#${escapeId(element.id)}`
    const parts: string[] = []
    let node: Element | null = el
    while (node && node.nodeType === 1 && parts.length < 6) {
      const tag = node.tagName.toLowerCase()
      let part = tag
      const parent: Element | null = node.parentElement
      if (parent) {
        const tagName = node.tagName
        const siblings = Array.from(parent.children).filter(child => child.tagName === tagName)
        if (siblings.length > 1) part += `:nth-of-type(${siblings.indexOf(node) + 1})`
      }
      parts.unshift(part)
      node = parent
      if (node === document.body) break
    }
    return parts.join(' > ')
  }
  const labelFor = (el: Element): string => {
    const element = el as HTMLElement
    const labelled = element.getAttribute('aria-label')?.trim()
    if (labelled) return labelled.slice(0, 40)
    const text = (element.textContent ?? '').trim().replace(/\s+/g, ' ')
    if (text) return text.slice(0, 40)
    return element.tagName.toLowerCase()
  }
  const push = (el: Element, kind: InteractionCandidate['kind'], isLink = false) => {
    if (!isVisible(el)) return
    // Never drive anything wrapped in a link: a click would navigate.
    // (The link itself is fine — the pass guards its click, see
    // installLinkClickGuard — so only skip when the link is an
    // ancestor, not the element itself.)
    const wrappingLink = el.closest('a[href]')
    if (wrappingLink && wrappingLink !== el) return
    if (el.closest('[aria-hidden="true"]')) return
    const selector = selectorFor(el)
    if (seen.has(selector)) return
    seen.add(selector)
    collected.push({ kind, selector, label: labelFor(el), inView: inViewport(el), isLink })
  }

  const textInputTypes = new Set(['text', 'search', 'email', 'url', 'tel', 'password'])
  for (const el of document.querySelectorAll('button, [role="button"], [role="tab"], summary, input, textarea, a[href]')) {
    const element = el as HTMLInputElement | HTMLButtonElement | HTMLTextAreaElement
    if (element.disabled) continue
    const tag = el.tagName.toLowerCase()
    if (tag === 'a') {
      push(el, 'click', true)
      continue
    }
    if (tag === 'input') {
      const type = (element.type || 'text').toLowerCase()
      // Never submit a form, upload a file, or reset one.
      if (type === 'submit' || type === 'image' || type === 'file' || type === 'hidden' || type === 'reset') continue
      if (type === 'checkbox' || type === 'radio' || type === 'button' || type === 'color' || type === 'range') {
        push(el, 'click')
        continue
      }
      if (textInputTypes.has(type)) {
        if ((element as HTMLInputElement).readOnly) continue
        push(el, 'type')
      }
      continue
    }
    if (tag === 'textarea') {
      if ((element as HTMLTextAreaElement).readOnly) continue
      push(el, 'type')
      continue
    }
    if (tag === 'button') {
      // NB: the .type IDL property defaults to "submit" when the
      // attribute is absent, so read the attribute: a button with no
      // type is only a submit button when it sits inside a form.
      const typeAttr = element.getAttribute('type')
      const type = (typeAttr || '').toLowerCase()
      if (type === 'submit') continue
      if (!typeAttr && element.closest('form')) continue
      push(el, 'click')
      continue
    }
    // summary, [role="button"], [role="tab"]: toggling controls.
    push(el, 'click')
  }

  // In-viewport first (no scrolling needed), DOM order otherwise; and
  // non-link candidates before links within each group, so the pass
  // drives buttons and inputs first on mixed pages and only falls
  // back to links. Sort is stable, so DOM order survives within each
  // group.
  collected.sort((a, b) => Number(b.inView) - Number(a.inView) || Number(a.isLink ?? false) - Number(b.isLink ?? false))
  return collected.slice(0, 32).map(({ kind, selector, label, isLink }) => ({ kind, selector, label, isLink }))
}

/**
 * In-page click guard for link candidates. Runs in the audited page.
 * Self-contained (no closures) so Playwright can serialise it into
 * the page.
 *
 * A trusted click on a link would follow the href — a navigation the
 * audit must never make. The collector's route guard already aborts
 * document navigations, but same-document (hash) clicks, new-tab
 * clicks and downloads never reach it. This capture-phase listener
 * cancels the click's default action instead, so the page's own
 * handlers still run (their latency is what INP measures) while the
 * navigation never starts. Installed only while the pass drives link
 * candidates, and removed afterwards. Its own cost is a single
 * closest() call per click — negligible next to the interaction it
 * guards.
 */
export function installLinkClickGuard(): void {
  const win = window as Window & { __ottimoLinkClickGuard?: (event: Event) => void }
  if (win.__ottimoLinkClickGuard) return
  const guard = (event: Event) => {
    const target = event.target as Element | null
    if (target && typeof target.closest === 'function' && target.closest('a[href]')) {
      event.preventDefault()
    }
  }
  win.__ottimoLinkClickGuard = guard
  document.addEventListener('click', guard, true)
}

export function removeLinkClickGuard(): void {
  const win = window as Window & { __ottimoLinkClickGuard?: (event: Event) => void }
  const guard = win.__ottimoLinkClickGuard
  if (!guard) return
  document.removeEventListener('click', guard, true)
  delete win.__ottimoLinkClickGuard
}

export async function runInteractionPass(
  page: InteractionPage,
  options: InteractionPassOptions = {},
): Promise<InteractionPassResult> {
  const budgetMs = options.budgetMs ?? INTERACTION_PASS_BUDGET_MS
  const maxInteractions = options.maxInteractions ?? MAX_SYNTHETIC_INTERACTIONS
  const settleMs = options.settleMs ?? INTERACTION_SETTLE_MS
  const started = Date.now()
  const deadline = started + budgetMs
  const startUrl = page.url()

  let candidates: InteractionCandidate[] = []
  try {
    candidates = await page.evaluate(discoverInteractionCandidates)
  } catch {
    // Discovery failed — no interactions, not an audit failure.
    return { attempted: 0, completed: 0, timedOut: false, durationMs: Date.now() - started }
  }

  // Links are only driven with the click guard installed: without it
  // a trusted click would follow the href. If the guard cannot be
  // installed, drop the link candidates rather than risk a
  // navigation — the remaining candidates are still driven.
  let guardInstalled = false
  if (candidates.some(candidate => candidate.isLink)) {
    try {
      await page.evaluate(installLinkClickGuard)
      guardInstalled = true
    } catch {
      candidates = candidates.filter(candidate => !candidate.isLink)
    }
  }

  let attempted = 0
  let completed = 0
  try {
    for (const candidate of candidates.slice(0, maxInteractions)) {
      if (Date.now() >= deadline) {
        return { attempted, completed, timedOut: true, durationMs: Date.now() - started }
      }
      attempted++
      try {
        const locator = page.locator(candidate.selector).first()
        if (candidate.kind === 'type') {
          await locator.pressSequentially(SYNTHETIC_INPUT_TEXT, { timeout: 1000, delay: 15 })
        } else {
          await locator.click({ timeout: 1000 })
        }
        completed++
      } catch {
        // Element gone, covered, or not clickable — move on to the next.
      }
      // A navigation (or history push) during the pass means the page is
      // no longer the one being audited. The collector's route guard
      // aborts real navigations, but a pushState/hash change can still
      // move the URL — restore it if possible, then stop the pass.
      if (page.url() !== startUrl) {
        try {
          await page.goBack({ timeout: 1000 })
        } catch {
          // Best effort only — the snapshot records the final URL.
        }
        break
      }
      if (settleMs > 0) {
        await page.waitForTimeout(settleMs).catch(() => undefined)
      }
      if (Date.now() >= deadline) {
        return { attempted, completed, timedOut: true, durationMs: Date.now() - started }
      }
    }
  } finally {
    if (guardInstalled) {
      await page.evaluate(removeLinkClickGuard).catch(() => undefined)
    }
  }
  return { attempted, completed, timedOut: false, durationMs: Date.now() - started }
}
