import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  discoverInteractionCandidates,
  fingerprintMatches,
  installLinkClickGuard,
  removeLinkClickGuard,
  resolveCandidateFingerprint,
  runInteractionPass,
  SYNTHETIC_INPUT_TEXT,
  type InteractionCandidate,
  type InteractionFingerprint,
} from './interaction-pass'

const visibleRect = {
  width: 100,
  height: 30,
  top: 10,
  left: 10,
  bottom: 40,
  right: 110,
  x: 10,
  y: 10,
  toJSON: () => ({}),
} as DOMRect

describe('discoverInteractionCandidates', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(visibleRect)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('finds visible buttons and text inputs', () => {
    document.body.innerHTML = `
      <button id="menu">Menu</button>
      <button type="button">Save draft</button>
      <input type="text" name="q" aria-label="Search">
      <textarea name="notes"></textarea>
    `
    const found = discoverInteractionCandidates()
    expect(found.map(item => item.selector)).toContain('#menu')
    expect(found.find(item => item.selector === '#menu')?.kind).toBe('click')
    expect(found.some(item => item.kind === 'type')).toBe(true)
  })

  it('excludes anything that could navigate, submit or reset', () => {
    document.body.innerHTML = `
      <a href="/other" id="wrap-link"><button id="linked">Linked</button></a>
      <button type="submit">Submit</button>
      <form><button id="untyped-in-form">Go</button></form>
      <form><button type="button" id="typed-in-form">Safe</button></form>
      <input type="submit" value="Send">
      <input type="file">
      <input type="reset">
      <input type="hidden">
      <button disabled>Disabled</button>
      <button style="display:none">Hidden</button>
    `
    const found = discoverInteractionCandidates()
    const selectors = found.map(item => item.selector)
    expect(selectors).not.toContain('#linked')
    expect(selectors).toContain('#typed-in-form')
    expect(selectors).not.toContain('#untyped-in-form')
    // The wrapping link itself is a candidate (guarded); the button
    // inside it is not.
    expect(found).toHaveLength(2)
    expect(found.find(item => item.selector === '#wrap-link')?.isLink).toBe(true)
  })

  it('includes checkboxes, radios, summaries and role=button toggles as clicks', () => {
    document.body.innerHTML = `
      <input type="checkbox" id="agree">
      <input type="radio" name="plan" id="pro">
      <details><summary id="more">More</summary><p>Details</p></details>
      <div role="button" id="toggle" aria-label="Toggle panel">Toggle</div>
      <div role="tab" id="tab1">Tab</div>
    `
    const found = discoverInteractionCandidates()
    expect(found.every(item => item.kind === 'click')).toBe(true)
    expect(found.map(item => item.selector)).toEqual(
      expect.arrayContaining(['#agree', '#pro', '#more', '#toggle', '#tab1']),
    )
  })

  it('orders in-viewport candidates before below-fold ones', () => {
    document.body.innerHTML = `
      <button id="below">Below</button>
      <button id="above">Above</button>
    `
    const below = document.getElementById('below') as HTMLElement
    below.getBoundingClientRect = () => ({ ...visibleRect, top: 2000, bottom: 2030 }) as DOMRect
    const found = discoverInteractionCandidates()
    expect(found[0].selector).toBe('#above')
    expect(found[1].selector).toBe('#below')
  })

  it('builds a positional selector when there is no id, and deduplicates', () => {
    document.body.innerHTML = `
      <div><button>One</button><button>Two</button></div>
      <div><button>One</button></div>
    `
    const found = discoverInteractionCandidates()
    expect(found).toHaveLength(3)
    expect(new Set(found.map(item => item.selector)).size).toBe(3)
    expect(found[0].selector).toContain('button:nth-of-type(1)')
    expect(found[1].selector).toContain('button:nth-of-type(2)')
  })

  it('skips read-only inputs', () => {
    document.body.innerHTML = `
      <input type="text" readonly value="fixed">
      <input type="text" name="free">
    `
    const found = discoverInteractionCandidates()
    expect(found).toHaveLength(1)
    expect(found[0].kind).toBe('type')
  })

  it('finds links as click candidates, marked as links', () => {
    document.body.innerHTML = `
      <nav><a href="/work">Work</a><a href="/about">About</a></nav>
      <a href="https://example.com/x">External</a>
      <a href="#main">Skip</a>
    `
    const found = discoverInteractionCandidates()
    expect(found).toHaveLength(4)
    expect(found.every(item => item.kind === 'click' && item.isLink)).toBe(true)
  })

  it('still excludes buttons inside links, and orders non-links before links', () => {
    document.body.innerHTML = `
      <a href="/x" id="first-link">First</a>
      <button id="btn">Button</button>
      <a href="/y" id="wrap-link"><button id="linked-btn">Linked</button></a>
      <a href="/z" id="last-link">Last</a>
    `
    const found = discoverInteractionCandidates()
    const selectors = found.map(item => item.selector)
    expect(selectors).not.toContain('#linked-btn')
    // The wrapping link is itself a candidate; the button inside it is not.
    expect(selectors).toEqual(['#btn', '#first-link', '#wrap-link', '#last-link'])
    expect(found.filter(item => item.isLink).map(item => item.selector)).toEqual(['#first-link', '#wrap-link', '#last-link'])
  })

  it('excludes colour inputs — clicking one opens a native colour-picker dialog', () => {
    document.body.innerHTML = `
      <input type="color" id="pick" value="#ff0000">
      <input type="checkbox" id="agree">
      <input type="range" id="volume">
    `
    const found = discoverInteractionCandidates()
    expect(found.map(item => item.selector)).toEqual(expect.arrayContaining(['#agree', '#volume']))
    expect(found.map(item => item.selector)).not.toContain('#pick')
  })

  it('captures a fingerprint of each candidate at discovery', () => {
    document.body.innerHTML = `
      <button id="menu" aria-label="Open menu">Menu</button>
      <input type="text" name="q" aria-label="Search">
      <div role="button" id="toggle">Toggle</div>
    `
    const found = discoverInteractionCandidates()
    const menu = found.find(item => item.selector === '#menu')
    expect(menu?.fingerprint?.tag).toBe('button')
    expect(menu?.fingerprint?.label).toBe('Open menu')
    expect(menu?.fingerprint?.role).toBeUndefined()
    expect(menu?.fingerprint?.inputType).toBeUndefined()
    const search = found.find(item => item.kind === 'type')
    expect(search?.fingerprint).toMatchObject({ tag: 'input', label: 'Search', inputType: 'text' })
    const toggle = found.find(item => item.selector === '#toggle')
    expect(toggle?.fingerprint).toMatchObject({ tag: 'div', label: 'Toggle', role: 'button' })
  })
})

describe('resolveCandidateFingerprint', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('returns the fingerprint of the element the selector currently matches', () => {
    document.body.innerHTML = `<button id="menu" aria-label="Open menu">Menu</button>`
    expect(resolveCandidateFingerprint('#menu')).toEqual({ tag: 'button', label: 'Open menu' })
  })

  it('returns null when nothing matches', () => {
    document.body.innerHTML = `<button id="menu">Menu</button>`
    expect(resolveCandidateFingerprint('#missing')).toBeNull()
  })

  it('reflects the current DOM, not the discovery-time element', () => {
    document.body.innerHTML = `<div><button>One</button><button>Two</button></div>`
    expect(resolveCandidateFingerprint('div > button:nth-of-type(2)')).toMatchObject({ tag: 'button', label: 'Two' })
    const first = document.querySelector('div > button:nth-of-type(1)') as HTMLElement
    first.textContent = 'Changed'
    expect(resolveCandidateFingerprint('div > button:nth-of-type(1)')).toMatchObject({ label: 'Changed' })
  })
})

describe('fingerprintMatches', () => {
  const expected: InteractionFingerprint = { tag: 'button', label: 'Menu', role: 'button' }

  it('passes an identical fingerprint', () => {
    expect(fingerprintMatches(expected, { tag: 'button', label: 'Menu', role: 'button' })).toBe(true)
  })

  it('fails when the tag differs', () => {
    expect(fingerprintMatches(expected, { tag: 'a', label: 'Menu', role: 'button' })).toBe(false)
  })

  it('fails when the label differs', () => {
    expect(fingerprintMatches(expected, { tag: 'button', label: 'Something else', role: 'button' })).toBe(false)
  })

  it('fails when the role differs', () => {
    expect(fingerprintMatches(expected, { tag: 'button', label: 'Menu' })).toBe(false)
  })

  it('fails when the input type differs', () => {
    const inputExpected: InteractionFingerprint = { tag: 'input', label: 'Search', inputType: 'text' }
    expect(fingerprintMatches(inputExpected, { tag: 'input', label: 'Search', inputType: 'email' })).toBe(false)
  })

  it('fails when nothing resolves', () => {
    expect(fingerprintMatches(expected, null)).toBe(false)
  })

  it('passes a candidate without a fingerprint — nothing to check', () => {
    expect(fingerprintMatches(undefined, { tag: 'button', label: 'Menu', role: 'button' })).toBe(true)
  })
})

function fakePassPage(candidates: InteractionCandidate[], behaviour: {
  failSelectors?: string[]
  changeUrlAfter?: number
  failGuardInstall?: boolean
  /** Selectors that now resolve to a different element (stale positional selector). */
  staleSelectors?: string[]
  /** Selectors that no longer match anything. */
  goneSelectors?: string[]
} = {}) {
  const clicked: string[] = []
  const typed: string[] = []
  let url = 'https://example.com/'
  let interactions = 0
  const goBack = vi.fn(async () => {
    url = 'https://example.com/'
  })
  const page = {
    evaluate: vi.fn(async (fn: unknown, arg?: unknown) => {
      if (behaviour.failGuardInstall && fn === installLinkClickGuard) throw new Error('guard failed')
      if (fn === resolveCandidateFingerprint) {
        const selector = arg as string
        if (behaviour.goneSelectors?.includes(selector)) return null
        const candidate = candidates.find(item => item.selector === selector)
        if (behaviour.staleSelectors?.includes(selector)) {
          // A different element now sits at this position: same tag,
          // different label — the fingerprint no longer matches.
          return { ...(candidate?.fingerprint ?? { tag: 'button', label: candidate?.label ?? '' }), label: 'Something else' }
        }
        return candidate?.fingerprint ?? { tag: 'button', label: candidate?.label ?? '' }
      }
      return candidates
    }),
    locator: vi.fn((selector: string) => ({
      first: () => ({
        click: vi.fn(async () => {
          if (behaviour.failSelectors?.includes(selector)) throw new Error('not clickable')
          clicked.push(selector)
          interactions++
          if (behaviour.changeUrlAfter !== undefined && interactions === behaviour.changeUrlAfter) {
            url = 'https://example.com/other'
          }
        }),
        pressSequentially: vi.fn(async (text: string) => {
          if (text !== SYNTHETIC_INPUT_TEXT) throw new Error('unexpected input text')
          typed.push(selector)
          interactions++
        }),
      }),
    })),
    keyboard: { press: vi.fn(async () => undefined) },
    url: () => url,
    waitForTimeout: vi.fn(async () => undefined),
    goBack,
  }
  return { page, clicked, typed, goBack }
}

describe('runInteractionPass', () => {
  it('clicks buttons and types into text inputs', async () => {
    const { page, clicked, typed } = fakePassPage([
      { kind: 'click', selector: '#menu', label: 'Menu' },
      { kind: 'type', selector: '#search', label: 'Search' },
      { kind: 'click', selector: '#agree', label: 'agree' },
    ])
    const result = await runInteractionPass(page as never, { settleMs: 0 })
    expect(result).toMatchObject({ attempted: 3, completed: 3, timedOut: false })
    expect(clicked).toEqual(['#menu', '#agree'])
    expect(typed).toEqual(['#search'])
    expect(result.durationMs).toBeGreaterThanOrEqual(0)
  })

  it('respects the interaction cap', async () => {
    const candidates = Array.from({ length: 5 }, (_, i) => ({
      kind: 'click' as const,
      selector: `#b${i}`,
      label: `b${i}`,
    }))
    const { page } = fakePassPage(candidates)
    const result = await runInteractionPass(page as never, { maxInteractions: 2, settleMs: 0 })
    expect(result).toMatchObject({ attempted: 2, completed: 2, timedOut: false })
  })

  it('times out immediately when the budget is already spent', async () => {
    const { page } = fakePassPage([{ kind: 'click', selector: '#menu', label: 'Menu' }])
    const result = await runInteractionPass(page as never, { budgetMs: 0, settleMs: 0 })
    expect(result).toMatchObject({ attempted: 0, completed: 0, timedOut: true })
  })

  it('continues past an interaction that fails', async () => {
    const { page, clicked } = fakePassPage(
      [
        { kind: 'click', selector: '#broken', label: 'Broken' },
        { kind: 'click', selector: '#works', label: 'Works' },
      ],
      { failSelectors: ['#broken'] },
    )
    const result = await runInteractionPass(page as never, { settleMs: 0 })
    expect(result).toMatchObject({ attempted: 2, completed: 1 })
    expect(clicked).toEqual(['#works'])
  })

  it('stops the pass and tries to go back when the URL changes', async () => {
    const { page, goBack } = fakePassPage(
      [
        { kind: 'click', selector: '#nav', label: 'Nav' },
        { kind: 'click', selector: '#other', label: 'Other' },
      ],
      { changeUrlAfter: 1 },
    )
    const result = await runInteractionPass(page as never, { settleMs: 0 })
    expect(result).toMatchObject({ attempted: 1, completed: 1 })
    expect(goBack).toHaveBeenCalled()
  })

  it('installs the link guard when links are present, and removes it after', async () => {
    const { page } = fakePassPage([
      { kind: 'click', selector: '#home', label: 'Home', isLink: true },
      { kind: 'click', selector: '#menu', label: 'Menu' },
    ])
    const result = await runInteractionPass(page as never, { settleMs: 0 })
    expect(result).toMatchObject({ attempted: 2, completed: 2 })
    const calls = page.evaluate.mock.calls.map(([fn]) => fn)
    expect(calls[0]).toBe(discoverInteractionCandidates)
    expect(calls).toContain(installLinkClickGuard)
    expect(calls).toContain(removeLinkClickGuard)
  })

  it('does not install the link guard when there are no link candidates', async () => {
    const { page } = fakePassPage([{ kind: 'click', selector: '#menu', label: 'Menu' }])
    await runInteractionPass(page as never, { settleMs: 0 })
    const calls = page.evaluate.mock.calls.map(([fn]) => fn)
    expect(calls).not.toContain(installLinkClickGuard)
    expect(calls).not.toContain(removeLinkClickGuard)
  })

  it('skips link candidates when the guard cannot be installed, but still drives the rest', async () => {
    const { page, clicked } = fakePassPage(
      [
        { kind: 'click', selector: '#home', label: 'Home', isLink: true },
        { kind: 'click', selector: '#menu', label: 'Menu' },
      ],
      { failGuardInstall: true },
    )
    const result = await runInteractionPass(page as never, { settleMs: 0 })
    expect(result).toMatchObject({ attempted: 1, completed: 1 })
    expect(clicked).toEqual(['#menu'])
  })

  it('reports no interactions when there are no candidates', async () => {
    const { page } = fakePassPage([])
    const result = await runInteractionPass(page as never, { settleMs: 0 })
    expect(result).toMatchObject({ attempted: 0, completed: 0, timedOut: false })
  })

  it('reports no interactions when discovery fails, instead of throwing', async () => {
    const { page } = fakePassPage([])
    page.evaluate = vi.fn(async () => {
      throw new Error('page closed')
    })
    const result = await runInteractionPass(page as never, { settleMs: 0 })
    expect(result).toMatchObject({ attempted: 0, completed: 0, timedOut: false })
  })

  it('skips a candidate whose selector now resolves to a different element', async () => {
    const { page, clicked } = fakePassPage(
      [
        { kind: 'click', selector: '#menu', label: 'Menu', fingerprint: { tag: 'button', label: 'Menu' } },
        { kind: 'click', selector: '#stale', label: 'Stale', fingerprint: { tag: 'button', label: 'Stale' } },
        { kind: 'click', selector: '#works', label: 'Works', fingerprint: { tag: 'button', label: 'Works' } },
      ],
      { staleSelectors: ['#stale'] },
    )
    const result = await runInteractionPass(page as never, { settleMs: 0 })
    expect(result).toMatchObject({ attempted: 2, completed: 2, timedOut: false })
    expect(clicked).toEqual(['#menu', '#works'])
  })

  it('skips a candidate whose selector no longer matches anything', async () => {
    const { page, clicked } = fakePassPage(
      [
        { kind: 'click', selector: '#menu', label: 'Menu', fingerprint: { tag: 'button', label: 'Menu' } },
        { kind: 'click', selector: '#gone', label: 'Gone', fingerprint: { tag: 'button', label: 'Gone' } },
      ],
      { goneSelectors: ['#gone'] },
    )
    const result = await runInteractionPass(page as never, { settleMs: 0 })
    expect(result).toMatchObject({ attempted: 1, completed: 1, timedOut: false })
    expect(clicked).toEqual(['#menu'])
  })
})
