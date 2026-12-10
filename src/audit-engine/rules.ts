import type {
  AuditCategory,
  AuditCheck,
  AuditEvidence,
  AuditFinding,
  AuditMeasurement,
  AuditRuleContext,
} from './types'
import { robotsRulePattern } from './discovery'

const makeId = (prefix: string, value: string) => {
  let hash = 2166136261
  for (const char of value) {
    hash ^= char.charCodeAt(0)
    hash = Math.imul(hash, 16777619)
  }
  return prefix + '-' + (hash >>> 0).toString(36)
}

const now = () => new Date().toISOString()

const evidence = (
  context: AuditRuleContext,
  input: Omit<AuditEvidence, 'id' | 'observedAt'>,
) => {
  const item = {
    ...input,
    id: makeId(
      'ev',
      input.kind + input.description + (input.url ?? '') + (input.selector ?? ''),
    ),
    observedAt: now(),
  }
  context.evidence.push(item)
  return item
}

const check = (context: AuditRuleContext, input: Omit<AuditCheck, 'id'>) => {
  const item = {
    ...input,
    id: makeId('check', input.category + input.criterion),
  }
  context.checks.push(item)
  return item
}

const finding = (context: AuditRuleContext, input: Omit<AuditFinding, 'id'>) => {
  const item = {
    ...input,
    id: makeId(
      'finding',
      input.category +
        input.title +
        (input.selector ?? '') +
        (input.resourceUrl ?? ''),
    ),
  }
  context.findings.push(item)
  return item
}

const measurement = (
  context: AuditRuleContext,
  input: Omit<AuditMeasurement, 'id'>,
) => {
  const item = {
    ...input,
    id: makeId('metric', input.category + input.metric),
  }
  context.measurements.push(item)
  return item
}

// A meta description may declare `content` before `name`, and its
// value may contain an apostrophe when double-quoted — so find the
// tag by its name attribute first, then read content up to the
// matching quote. (The old single regex required name before content
// and stopped at any quote, truncating `It's ...` to `It`.)
const metaDescription = (html: string) => {
  const tag = html.match(/<meta\b[^>]*>/gi)?.find((candidate) =>
    /(?:^|\s)name\s*=\s*(?:"description"|'description'|description(?=[\s/>]))/i.test(
      candidate,
    ),
  )
  const content = tag?.match(
    /(?:^|\s)content\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'/>]+))/i,
  )
  return (content?.[1] ?? content?.[2] ?? content?.[3])?.trim()
}

const seo = (html: string) => ({
  description: metaDescription(html),
  canonical:
    /<link[^>]+rel=["'][^"']*canonical[^"']*["'][^>]+href=["'][^"']+["'][^>]*>/i.test(
      html,
    ),
  viewport: /<meta[^>]+name=["']viewport["']/i.test(html),
})

// Images without alternative text, measured once. The raw HTML is
// scanned for <img> tags, but content that never renders — HTML
// comments, <noscript> fallbacks and <template> contents — is
// stripped first, and decorative images (role="presentation" or
// role="none") are exempt. An image counts as having alt text only
// when it carries a standalone `alt` attribute: `data-alt` and other
// `*-alt` attributes do not count (the old /\balt\s*=/ test matched
// them, because `-` is a word boundary).
const imagesMissingAlt = (html: string) => {
  // Each strip must also consume an unterminated opener through the
  // end of the string: a browser treats an unterminated comment (and
  // likewise an unclosed <noscript>/<template>) as swallowing the
  // rest of the document, so any <img> after it never renders. A
  // lazy `*?-->` alone leaves a bare `<!--` behind, which is both
  // a counting error and an incomplete sanitization.
  const rendered = html
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .replace(/<noscript\b[^>]*>[\s\S]*?(?:<\/noscript\s*>|$)/gi, '')
    .replace(/<template\b[^>]*>[\s\S]*?(?:<\/template\s*>|$)/gi, '')
  const missing: Array<{ src?: string; tag: string }> = []
  for (const match of rendered.matchAll(/<img\b([^>]*)>/gi)) {
    const attrs = match[1]
    const role = attrs.match(
      /(?:^|\s)role\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'/>]+))/i,
    )
    const roleValue = (role?.[1] ?? role?.[2] ?? role?.[3] ?? '')
      .trim()
      .toLowerCase()
    if (roleValue === 'presentation' || roleValue === 'none') continue
    if (/(?:^|\s)alt(?:\s*=|[\s/]|$)/i.test(attrs)) continue
    const src = attrs.match(
      /(?:^|\s)src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'/>]+))/i,
    )
    missing.push({ src: src?.[1] ?? src?.[2] ?? src?.[3], tag: match[0] })
  }
  return missing
}

const resolveImageUrl = (src: string | undefined, base: string) => {
  if (!src || src.startsWith('data:')) return undefined
  try {
    return new URL(src, base).href
  } catch {
    return undefined
  }
}

// Well-known AI crawlers and training-data fetchers, by the
// user-agent token they advertise. The check is about
// discoverability, not endorsement: a site that blocks one of these
// has chosen to, and the finding says so.
const AI_CRAWLERS = [
  'GPTBot',
  'ChatGPT-User',
  'OAI-SearchBot',
  'ClaudeBot',
  'Claude-Web',
  'PerplexityBot',
  'Google-Extended',
  'CCBot',
  'Applebot-Extended',
  'Meta-ExternalAgent',
  'Bytespider',
  'cohere-ai',
  'DuckAssistBot',
] as const

// The longest matching rule wins; on a tie an Allow beats a Disallow
// (RFC 9309). A crawler is fully blocked when a Disallow covering
// the whole site survives that comparison for the site root.
const isCrawlerBlocked = (
  crawler: string,
  groups: Array<{ userAgents: string[]; disallow: string[]; allow: string[] }>,
) => {
  const applies = groups.filter(group =>
    group.userAgents.some(agent => agent === '*' || agent.toLowerCase() === crawler.toLowerCase()),
  )
  const disallow = applies.flatMap(group => group.disallow)
  const allow = applies.flatMap(group => group.allow)
  // A rule covers the site root when its RFC 9309 pattern matches
  // `/` — so `Disallow: /*` and `Disallow: /$` both block the root,
  // while a plain `/private` does not. The same matcher the crawl
  // itself uses, so the check and the crawler agree.
  const matchesRoot = (rule: string) => robotsRulePattern(rule).test('/')
  const denied = disallow.filter(matchesRoot).sort((a, b) => b.length - a.length)[0]
  const permitted = allow.filter(matchesRoot).sort((a, b) => b.length - a.length)[0]
  if (!denied) return false
  return !(permitted && permitted.length >= denied.length)
}

const extractJsonLdBlocks = (html: string) => {
  const blocks: Array<{ raw: string; parsed?: unknown; error?: string }> = []
  const pattern = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  for (const match of html.matchAll(pattern)) {
    const raw = match[1].trim()
    if (!raw) continue
    try {
      blocks.push({ raw, parsed: JSON.parse(raw) })
    } catch {
      blocks.push({ raw, error: 'The block is not valid JSON.' })
    }
  }
  return blocks
}

const hasJsonLdType = (value: unknown): boolean => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  if (typeof record['@type'] === 'string' || Array.isArray(record['@type'])) return true
  if (Array.isArray(record['@graph'])) return record['@graph'].some(item => hasJsonLdType(item))
  return false
}

const isValidJsonLd = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.length > 0 && value.every(item => hasJsonLdType(item))
  return hasJsonLdType(value)
}

// Per-rule guidance for axe-core accessibility findings, keyed by
// axe rule id. The impact states what the violation means for users
// and the recommendation states the concrete fix; both are written
// from axe-core's own rule definitions (help and description text in
// axe-core's locale data), not from anything site-specific. Rules
// not listed here keep the generic wording in the violations loop.
const AXE_RULE_GUIDANCE: Record<string, { impact: string; recommendation: string }> = {
  'button-name': {
    impact:
      'Screen reader users cannot tell what the button does, because it has no discernible text.',
    recommendation:
      'Give every button discernible text, an aria-label, or an aria-labelledby reference that names its action.',
  },
  'aria-required-parent': {
    impact:
      'An element with an ARIA role that requires a particular parent is not contained by one, so assistive technology may not recognise its role.',
    recommendation:
      'Move the element inside the parent role its ARIA role requires, or remove the role.',
  },
  list: {
    impact:
      'A list contains elements other than list items, so screen readers may not announce it as a list.',
    recommendation:
      'Make <ul> and <ol> contain only <li>, <script> or <template> elements directly.',
  },
  'aria-input-field-name': {
    impact:
      'An ARIA input field has no accessible name, so screen reader users cannot tell what to enter in it.',
    recommendation:
      'Give every ARIA input field an accessible name with a label, aria-label, or aria-labelledby.',
  },
  'color-contrast': {
    impact:
      'Text does not meet the WCAG 2 AA minimum contrast ratio, so it can be hard or impossible to read for people with low vision.',
    recommendation:
      'Increase the contrast between the text and its background to at least 4.5:1 for normal text and 3:1 for large text.',
  },
  'aria-hidden-focus': {
    impact:
      'A focusable element is hidden from assistive technology, so keyboard users can reach a control that screen reader users cannot perceive.',
    recommendation:
      'Remove aria-hidden from focusable elements and from any element that contains focusable elements, or remove those elements from the tab order.',
  },
  'scrollable-region-focusable': {
    impact:
      'A scrollable region cannot be reached by keyboard, so keyboard users cannot scroll to content inside it.',
    recommendation:
      'Make scrollable regions keyboard-accessible, for example by giving the region a tabindex of 0.',
  },
  'heading-order': {
    impact:
      'Heading levels skip a level, so screen reader users navigating by headings get a misleading picture of the page structure.',
    recommendation:
      'Order headings so levels only increase by one, without skipping from h1 to h3 or similar.',
  },
  'empty-heading': {
    impact:
      'An empty heading adds a meaningless stop for screen reader users navigating by headings.',
    recommendation:
      'Give the heading discernible text, or remove the empty heading element.',
  },
  'link-name': {
    impact:
      'A link has no discernible text, so screen reader users cannot tell where it leads.',
    recommendation:
      'Give every link discernible text, an aria-label, or an aria-labelledby reference that names its destination or purpose.',
  },
  region: {
    impact:
      'Page content sits outside any landmark, so screen reader users cannot skip to it or find it by landmark navigation.',
    recommendation:
      'Wrap all page content in landmarks such as header, nav, main, or footer.',
  },
  'landmark-one-main': {
    impact:
      'The page has no main landmark, so screen reader users cannot jump straight to the main content.',
    recommendation:
      'Add exactly one <main> landmark containing the page’s main content.',
  },
  'landmark-no-duplicate-banner': {
    impact:
      'The page has more than one banner landmark, so screen reader users cannot tell which one is the site header.',
    recommendation:
      'Keep a single banner landmark and mark any additional header elements with a different role or none.',
  },
  'landmark-no-duplicate-contentinfo': {
    impact:
      'The page has more than one contentinfo landmark, so screen reader users cannot tell which one is the site footer.',
    recommendation:
      'Keep a single contentinfo landmark and mark any additional footer elements with a different role or none.',
  },
  label: {
    impact:
      'A form element has no label, so screen reader users cannot tell what the field is for.',
    recommendation:
      'Associate every form element with a visible <label>, or give it an aria-label or aria-labelledby.',
  },
  'meta-viewport': {
    impact:
      'The viewport meta tag disables zooming and scaling, so users with low vision cannot magnify the page.',
    recommendation:
      'Remove maximum-scale=1, user-scalable=no, and similar restrictions from the viewport meta tag.',
  },
  'duplicate-id': {
    impact:
      'Two elements share the same id, so labels, aria references, and scripts may target the wrong element.',
    recommendation:
      'Give every id attribute value a unique value across the page.',
  },
  'nested-interactive': {
    impact:
      'An interactive control is nested inside another, so screen readers may not announce it and focus behaviour can break.',
    recommendation:
      'Do not nest interactive controls; restructure the markup so each control stands on its own.',
  },
  'aria-valid-attr-value': {
    impact:
      'An ARIA attribute has an invalid value, so assistive technology may ignore it or behave unpredictably.',
    recommendation:
      'Replace the invalid ARIA attribute value with one the ARIA specification allows for that attribute.',
  },
  'aria-required-attr': {
    impact:
      'An element with an ARIA role is missing an attribute that role requires, so assistive technology may not expose the control correctly.',
    recommendation:
      'Add the required ARIA attributes for the element’s role.',
  },
  'aria-allowed-attr': {
    impact:
      'An element uses an ARIA attribute its role does not support, so assistive technology may ignore the attribute.',
    recommendation:
      'Remove the unsupported ARIA attribute, or change the element’s role to one that supports it.',
  },
  'frame-title': {
    impact:
      'A frame has no accessible name, so screen reader users cannot tell what content it contains.',
    recommendation:
      'Give every <iframe> and <frame> a title attribute describing its content.',
  },
  'html-has-lang': {
    impact:
      'The document has no lang attribute, so screen readers may pronounce its text with the wrong language rules.',
    recommendation:
      'Declare the document’s primary language with a lang attribute on the <html> element.',
  },
  'document-title': {
    impact:
      'The document has no usable title, so screen reader and browser users cannot identify the page in tabs, history, or navigation.',
    recommendation:
      'Add a non-empty <title> element that names the page.',
  },
  'svg-img-alt': {
    impact:
      'An SVG used as an image has no alternative text, so screen reader users get no description of it.',
    recommendation:
      'Give the SVG an accessible name with a <title> child, aria-label, or role="img" with a label, or mark it decorative with aria-hidden="true" if it adds nothing.',
  },
  'input-image-alt': {
    impact:
      'An image button has no alternative text, so screen reader users cannot tell what it does.',
    recommendation:
      'Give every <input type="image"> an alt attribute describing its action.',
  },
  'select-name': {
    impact:
      'A select element has no accessible name, so screen reader users cannot tell what the dropdown is for.',
    recommendation:
      'Give every select element a label, aria-label, or aria-labelledby.',
  },
  tabindex: {
    impact:
      'An element has a tabindex greater than zero, which reorders keyboard navigation in a way that can confuse keyboard users.',
    recommendation:
      'Remove positive tabindex values and rely on the natural document order, or use tabindex="0" where an element genuinely needs focus.',
  },
  'focus-order-semantics': {
    impact:
      'An element in the focus order has a role that does not fit interactive content, so screen reader users may not understand what it does.',
    recommendation:
      'Give focusable elements a role appropriate for interactive content, or remove them from the focus order.',
  },
  'presentation-role-conflict': {
    impact:
      'An element marked presentational still exposes global ARIA attributes or a tabindex, so some screen readers do not ignore it as intended.',
    recommendation:
      'Remove global ARIA attributes and tabindex from elements with role="presentation" or role="none".',
  },
  'aria-prohibited-attr': {
    impact:
      'An element uses an ARIA attribute that is prohibited for its role, so assistive technology may ignore the attribute or the role.',
    recommendation:
      'Remove the prohibited ARIA attribute from the element.',
  },
  'aria-conditional-attr': {
    impact:
      'An ARIA attribute is used in a way the element’s role does not allow, so assistive technology may misinterpret the control.',
    recommendation:
      'Use the ARIA attribute only as the specification for the element’s role describes, or remove it.',
  },
  'aria-deprecated-role': {
    impact:
      'An element uses a deprecated ARIA role, so assistive technology support for it is unreliable.',
    recommendation:
      'Replace the deprecated role with the role the ARIA specification now recommends for that purpose.',
  },
  'aria-hidden-body': {
    impact:
      'aria-hidden="true" is set on the document body, hiding the entire page from assistive technology.',
    recommendation:
      'Remove aria-hidden="true" from the <body> element.',
  },
  'aria-required-children': {
    impact:
      'An element with an ARIA role that requires particular children does not contain them, so assistive technology may not recognise its structure.',
    recommendation:
      'Add the child roles the ARIA role requires, or remove the role.',
  },
  'aria-roles': {
    impact:
      'An element uses a role value that is not a valid ARIA role, so assistive technology may ignore it.',
    recommendation:
      'Replace the role attribute value with a valid ARIA role, or remove it.',
  },
  'aria-toggle-field-name': {
    impact:
      'An ARIA toggle field has no accessible name, so screen reader users cannot tell what it toggles.',
    recommendation:
      'Give every ARIA toggle field an accessible name with a label, aria-label, or aria-labelledby.',
  },
  'autocomplete-valid': {
    impact:
      'A form field’s autocomplete attribute is incorrect or unsuitable, so browsers and password managers may not fill it correctly.',
    recommendation:
      'Set the autocomplete attribute to the correct token for the field’s purpose, or remove it if the field should not be autofilled.',
  },
}

export function runAuditRules(
  context: AuditRuleContext,
  categories: AuditCategory[],
) {
  const page = context.page

  // An HTTP error document is not a real page: its HTML is the
  // server's error response, so timing, SEO, accessibility and
  // resource judgements about it would be judgements about the
  // error page, not the audited page. The single failing
  // document-http-status check records the error; the checks that
  // depend on the document are unavailable instead of passing or
  // failing on it.
  const documentFailed = page.status >= 400
  const documentErrorMessage =
    'The document returned an HTTP error status (HTTP ' +
    page.status +
    '), so this could not be measured.'

  if (categories.includes('performance')) {
    const metrics = [
      {
        key: 'ttfb',
        label: 'Time to first byte',
        value: page.timing.ttfbMs,
        unit: 'ms',
        good: 800,
        description: 'Time to first byte',
        source: 'PerformanceNavigationTiming',
      },
      {
        key: 'fcp',
        label: 'First contentful paint',
        value: page.timing.fcpMs,
        unit: 'ms',
        good: 1800,
        description: 'First contentful paint',
        source: 'PerformancePaintTiming',
      },
      {
        key: 'lcp',
        label: 'Largest contentful paint',
        value: page.timing.lcpMs,
        unit: 'ms',
        good: 2500,
        description: 'Largest contentful paint',
        source: 'LargestContentfulPaint',
      },
      {
        key: 'cls',
        label: 'Cumulative layout shift',
        value: page.timing.cls,
        unit: 'score',
        good: 0.1,
        description: 'Cumulative layout shift',
        source: 'LayoutShift',
      },
      {
        key: 'inp',
        label: 'Interaction to next paint',
        value: page.timing.inpMs,
        unit: 'ms',
        good: 200,
        description: 'Interaction to next paint',
        // The INP figure comes from the synthetic interaction pass in
        // the lab, not from real users — say so in the measurement
        // record, not just in the UI.
        source: page.timing.inpSynthetic ? 'EventTiming (synthetic lab interactions)' : 'EventTiming',
      },
    ] as const

    for (const metric of metrics) {
      const item = evidence(context, {
        category: 'performance',
        kind: 'timing',
        description: metric.description,
        value: metric.value,
        unit: metric.unit,
        source: 'browser-performance',
        url: page.finalUrl,
      })

      measurement(context, {
        category: 'performance',
        metric: metric.key,
        value: metric.value,
        unit: metric.unit,
        status: metric.value === undefined ? 'unavailable' : 'measured',
        source: metric.source,
        evidenceIds: [item.id],
      })

      if (metric.value === undefined) continue

      if (documentFailed) {
        check(context, {
          category: 'performance',
          criterion: metric.key,
          status: 'unavailable',
          message: documentErrorMessage,
          evidenceIds: [item.id],
        })
        continue
      }

      const pass = metric.value <= metric.good

      check(context, {
        category: 'performance',
        criterion: metric.key,
        status: pass ? 'pass' : 'fail',
        message: pass
          ? metric.label + ' is within the good threshold.'
          : metric.label + ' exceeds the good threshold.',
        evidenceIds: [item.id],
      })

      if (!pass) {
        finding(context, {
          category: 'performance',
          severity: metric.value > metric.good * 2 ? 'high' : 'medium',
          title: metric.label + ' needs attention',
          summary: metric.label + ' is above the good threshold.',
          impact:
            'This can make the page feel slower or less responsive for visitors.',
          recommendation:
            metric.key === 'ttfb'
              ? 'Investigate server processing, caching and CDN response time.'
              : metric.key === 'fcp'
                ? 'Reduce render-blocking resources and prioritise visible content.'
                : metric.key === 'lcp'
                  ? 'Optimise the largest visible element and prioritise its resource.'
                  : metric.key === 'cls'
                    ? 'Reserve space for images, embeds and dynamic content.'
                    : 'Reduce long main-thread tasks and expensive JavaScript.',
          scope: 'page',
          evidenceIds: [item.id],
        })
      }
    }
  }

  const expensiveResources = page.resources
      .filter(resource => !resource.failed)
      .map(resource => {
        const size = resource.transferSize ?? resource.encodedBodySize
        const type = resource.type.toLowerCase()
        const duration = resource.durationMs
        const threshold = type.includes('image') ? 300_000 : type.includes('script') ? 250_000 : 500_000
        return { resource, size, duration, threshold }
      })
      .filter(item => (item.size !== undefined && item.size > item.threshold) || (item.duration !== undefined && item.duration > 1000))
      .sort((a, b) => (b.size ?? 0) - (a.size ?? 0))
      .slice(0, 20)

    const totalTransfer = page.resources.reduce((sum, resource) => sum + (resource.transferSize ?? resource.encodedBodySize ?? 0), 0)
    const resourceCount = page.resources.length
    const failedResourceCount = page.resources.filter(resource => resource.failed || (resource.status !== undefined && resource.status >= 400)).length
    const scriptResources = page.resources.filter(resource => resource.type.toLowerCase() === 'script')
    const imageResources = page.resources.filter(resource => resource.type.toLowerCase() === 'image')
    const stylesheetResources = page.resources.filter(resource => resource.type.toLowerCase() === 'stylesheet')
    const scriptBytes = scriptResources.reduce((sum, resource) => sum + (resource.transferSize ?? resource.encodedBodySize ?? 0), 0)
    const imageBytes = imageResources.reduce((sum, resource) => sum + (resource.transferSize ?? resource.encodedBodySize ?? 0), 0)
    const stylesheetBytes = stylesheetResources.reduce((sum, resource) => sum + (resource.transferSize ?? resource.encodedBodySize ?? 0), 0)

    for (const metric of [
      ['page-transfer-size', totalTransfer, 'bytes', 'Total browser-observed resource transfer size'],
      ['resource-count', resourceCount, 'resources', 'Browser-observed resource count'],
      ['failed-resource-count', failedResourceCount, 'resources', 'Browser-observed resources returning errors or failing'],
      ['script-transfer-size', scriptBytes, 'bytes', 'Browser-observed JavaScript transfer size'],
      ['image-transfer-size', imageBytes, 'bytes', 'Browser-observed image transfer size'],
      ['stylesheet-transfer-size', stylesheetBytes, 'bytes', 'Browser-observed stylesheet transfer size'],
    ] as const) {
      const item = evidence(context, {
        category: 'performance',
        kind: 'resource',
        description: metric[3],
        value: metric[1],
        unit: metric[2],
        source: 'playwright',
        url: page.finalUrl,
      })
      measurement(context, {
        category: 'performance',
        metric: metric[0],
        value: metric[1],
        unit: metric[2],
        status: 'measured',
        source: 'browser-resource-timing',
        evidenceIds: [item.id],
      })
    }

    const slowResources = page.resources
      .filter(resource => !resource.failed && resource.durationMs !== undefined && resource.durationMs > 1000)
      .sort((a, b) => (b.durationMs ?? 0) - (a.durationMs ?? 0))
      .slice(0, 20)

    for (const resource of slowResources) {
      const item = evidence(context, {
        category: 'performance',
        kind: 'resource',
        description: 'Slow browser resource',
        value: resource.durationMs,
        unit: 'ms',
        source: 'playwright',
        url: resource.url,
      })
      finding(context, {
        category: 'performance',
        severity: (resource.durationMs ?? 0) > 3000 ? 'high' : 'medium',
        title: 'Resource has a long load duration',
        summary: `${resource.type} resource at ${resource.url} took ${Math.round(resource.durationMs ?? 0)} ms to complete.`,
        impact: 'Slow resources can delay the work needed for rendering and interaction.',
        recommendation: 'Inspect the resource waterfall, reduce payload or server latency, and defer non-critical requests where appropriate.',
        scope: 'resource',
        resourceUrl: resource.url,
        evidenceIds: [item.id],
      })
    }

    for (const item of expensiveResources) {
      const resourceEvidence = evidence(context, {
        category: 'performance',
        kind: 'resource',
        description: 'Expensive browser resource',
        value: item.size ?? item.duration,
        unit: item.size !== undefined ? 'bytes' : 'ms',
        source: 'playwright',
        url: item.resource.url,
      })
      const sizeText = item.size !== undefined ? `transfer size ${Math.round(item.size / 1024)} KB` : 'unknown transfer size'
      const durationText = item.duration !== undefined ? `load duration ${Math.round(item.duration)} ms` : 'unknown load duration'
      finding(context, {
        category: 'performance',
        severity: item.size !== undefined && item.size > item.threshold * 2 ? 'high' : 'medium',
        title: 'Resource may be adding avoidable page weight',
        summary: `${item.resource.type} resource at ${item.resource.url} has ${sizeText} and ${durationText}.`,
        impact: 'Large or slow resources compete with the work required to render useful content and can make the experience slower on constrained connections.',
        recommendation: item.resource.type.toLowerCase().includes('image')
          ? 'Resize and compress the image, use an efficient format and lazy-load it when it is not required above the fold.'
          : item.resource.type.toLowerCase().includes('script')
            ? 'Reduce JavaScript payload, remove unnecessary dependencies and defer non-critical execution.'
            : 'Reduce the resource payload, improve caching and avoid loading it before it is needed.',
        scope: 'resource',
        resourceUrl: item.resource.url,
        evidenceIds: [resourceEvidence.id],
      })
    }

  if (categories.includes('seo')) {
    const titleEvidence = evidence(context, {
      category: 'seo',
      kind: 'dom',
      description: 'Document title',
      value: page.title,
      source: 'playwright',
      url: page.finalUrl,
    })

    check(context, {
      category: 'seo',
      criterion: 'title',
      status: documentFailed ? 'unavailable' : page.title ? 'pass' : 'fail',
      message: documentFailed
        ? documentErrorMessage
        : page.title
          ? 'A document title is present.'
          : 'The document has no title.',
      evidenceIds: [titleEvidence.id],
    })

    if (!page.title && !documentFailed) {
      finding(context, {
        category: 'seo',
        severity: 'high',
        title: 'Page is missing a title',
        summary: 'The rendered document does not expose a document title.',
        impact: 'Search engines and users receive less page context.',
        recommendation: 'Add one unique, descriptive title matching the page intent.',
        scope: 'page',
        evidenceIds: [titleEvidence.id],
      })
    }

    const metadata = seo(page.html)
    const descriptionEvidence = evidence(context, {
      category: 'seo',
      kind: 'dom',
      description: 'Meta description',
      value: metadata.description ?? '',
      source: 'playwright',
      url: page.finalUrl,
    })

    check(context, {
      category: 'seo',
      criterion: 'meta-description',
      status: documentFailed
        ? 'unavailable'
        : metadata.description
          ? 'pass'
          : 'fail',
      message: documentFailed
        ? documentErrorMessage
        : metadata.description
          ? 'A meta description is present.'
          : 'No meta description was found.',
      evidenceIds: [descriptionEvidence.id],
    })

    if (!metadata.description && !documentFailed) {
      finding(context, {
        category: 'seo',
        severity: 'medium',
        title: 'Page is missing a meta description',
        summary: 'No meta description was found in the rendered document.',
        impact:
          'Search engines may have less useful text available for snippets.',
        recommendation: 'Add a concise, page-specific meta description.',
        scope: 'page',
        evidenceIds: [descriptionEvidence.id],
      })
    }

    const viewportEvidence = evidence(context, {
      category: 'seo',
      kind: 'dom',
      description: 'Viewport meta tag',
      value: metadata.viewport ? 'present' : '',
      source: 'playwright',
      url: page.finalUrl,
    })

    check(context, {
      category: 'seo',
      criterion: 'viewport',
      status: documentFailed
        ? 'unavailable'
        : metadata.viewport
          ? 'pass'
          : 'fail',
      message: documentFailed
        ? documentErrorMessage
        : metadata.viewport
          ? 'A viewport meta tag is present.'
          : 'No viewport meta tag was found.',
      evidenceIds: [viewportEvidence.id],
    })

    if (!metadata.viewport && !documentFailed) {
      finding(context, {
        category: 'seo',
        severity: 'medium',
        title: 'Page is missing a viewport meta tag',
        summary: 'The rendered document does not declare a viewport meta tag.',
        impact:
          'Mobile browsers may render the page at desktop width, forcing horizontal scrolling and pinch-zoom.',
        recommendation:
          'Add <meta name="viewport" content="width=device-width, initial-scale=1"> to the document head.',
        scope: 'page',
        evidenceIds: [viewportEvidence.id],
      })
    }
  }

    const canonical = page.searchVisibility?.canonicalUrl
    const canonicalEvidence = evidence(context, {
      category: 'seo',
      kind: 'dom',
      description: 'Canonical URL',
      value: canonical ?? '',
      source: 'playwright',
      url: page.finalUrl,
    })

    // A canonical is only valid if it is a normalised URL on the
    // same origin as the audited page: a cross-origin canonical
    // consolidates indexing signals away from this site. The check
    // must fail for it — the scorer only penalises failed checks, so
    // a passing check would leave the cross-origin finding below
    // with zero score impact. A same-origin canonical to a different
    // page still passes: that is legitimate canonicalisation.
    const canonicalCrossOrigin =
      page.searchVisibility?.canonicalNormalised === true &&
      page.searchVisibility.canonicalSameOrigin === false

    check(context, {
      category: 'seo',
      criterion: 'canonical-url',
      status: documentFailed
        ? 'unavailable'
        : !page.searchVisibility?.canonicalPresent
          ? 'unavailable'
          : page.searchVisibility.canonicalNormalised
            ? canonicalCrossOrigin
              ? 'fail'
              : 'pass'
            : 'fail',
      message: documentFailed
        ? documentErrorMessage
        : !page.searchVisibility?.canonicalPresent
          ? 'No canonical URL was observed.'
          : page.searchVisibility.canonicalNormalised
            ? canonicalCrossOrigin
              ? 'The canonical URL points to another origin.'
              : 'The canonical URL is a valid normalised URL.'
            : 'The canonical URL could not be normalised.',
      evidenceIds: [canonicalEvidence.id],
    })

    if (page.searchVisibility?.canonicalPresent && !page.searchVisibility.canonicalNormalised && !documentFailed) {
      finding(context, {
        category: 'seo',
        severity: 'medium',
        title: 'Canonical URL is invalid',
        summary: 'The rendered document exposes a canonical link that Ottimo could not normalise into a valid URL.',
        impact: 'Search engines may not interpret the preferred URL consistently.',
        recommendation: 'Use a valid absolute or resolvable canonical URL without fragments.',
        scope: 'page',
        evidenceIds: [canonicalEvidence.id],
      })
    } else if (canonical && page.searchVisibility?.canonicalSameOrigin === false && !documentFailed) {
      finding(context, {
        category: 'seo',
        severity: 'low',
        title: 'Canonical URL points to another origin',
        summary: 'The canonical URL resolves to a different origin from the audited page.',
        impact: 'An external canonical can consolidate indexing signals away from this site.',
        recommendation: 'Confirm that the cross-origin canonical is intentional and points to the authoritative equivalent page.',
        scope: 'page',
        evidenceIds: [canonicalEvidence.id],
      })
    }

  if (categories.includes('accessibility')) {
    for (const violation of page.accessibility.violations) {
      // image-alt is measured once, by the `image-alt` check below:
      // axe reports the same images with a different title, and the
      // aggregator cannot merge two findings with different titles,
      // so the same missing alt text was counted twice. Skipping it
      // here keeps one check and one finding per offending image.
      if (violation.id === 'image-alt') continue

      const nodes = violation.nodes.map((node) => node.target.join(' ')).join(', ')
      const item = evidence(context, {
        category: 'accessibility',
        kind: 'accessibility',
        description: violation.help,
        value: violation.impact ?? 'unknown',
        source: 'axe-core',
        url: page.finalUrl,
        selector: nodes,
      })

      check(context, {
        category: 'accessibility',
        criterion: `axe-${violation.id}`,
        status: documentFailed ? 'unavailable' : 'fail',
        message: documentFailed ? documentErrorMessage : violation.help,
        evidenceIds: [item.id],
      })

      if (documentFailed) continue

      // Known axe rules get specific guidance; unmapped rules keep
      // the generic wording so impact and recommendation are never blank.
      const guidance = AXE_RULE_GUIDANCE[violation.id]

      finding(context, {
        category: 'accessibility',
        severity:
          violation.impact === 'critical'
            ? 'critical'
            : violation.impact === 'serious'
              ? 'high'
              : violation.impact === 'moderate'
                ? 'medium'
                : 'low',
        title: violation.help,
        summary: violation.description,
        impact:
          guidance?.impact ??
          'axe-core identified an accessibility rule violation in the rendered page.',
        recommendation:
          guidance?.recommendation ??
          'Review the affected nodes and fix the underlying WCAG issue.',
        scope: 'page',
        selector: nodes,
        evidenceIds: [item.id],
      })
    }

    const languageEvidence = evidence(context, {
      category: 'accessibility',
      kind: 'dom',
      description: 'HTML language',
      value: page.language ?? '',
      source: 'playwright',
      url: page.finalUrl,
    })

    check(context, {
      category: 'accessibility',
      criterion: 'document-language',
      status: documentFailed ? 'unavailable' : page.language ? 'pass' : 'fail',
      message: documentFailed
        ? documentErrorMessage
        : page.language
          ? 'The document language is declared.'
          : 'The document language is not declared.',
      evidenceIds: [languageEvidence.id],
    })

    if (!page.language && !documentFailed) {
      finding(context, {
        category: 'accessibility',
        severity: 'low',
        title: 'Document language is not declared',
        summary: 'The html element has no lang attribute.',
        impact:
          'Assistive technology may use incorrect pronunciation rules.',
        recommendation: 'Declare the primary language on the html element.',
        scope: 'page',
        evidenceIds: [languageEvidence.id],
      })
    }

    const missing = imagesMissingAlt(page.html)

    const altEvidence = evidence(context, {
      category: 'accessibility',
      kind: 'dom',
      description: 'Images without alt attributes',
      value: missing.length,
      unit: 'images',
      source: 'playwright',
      url: page.finalUrl,
    })

    check(context, {
      category: 'accessibility',
      criterion: 'image-alt',
      status: documentFailed ? 'unavailable' : missing.length ? 'fail' : 'pass',
      message: documentFailed
        ? documentErrorMessage
        : missing.length
          ? 'Images are missing alt attributes.'
          : 'Images expose alt attributes.',
      evidenceIds: [altEvidence.id],
    })

    if (missing.length && !documentFailed) {
      // One finding per distinct offending image (the check value
      // above still counts every offending element). The finding
      // shares the check's evidence id, so the category penalty is
      // taken once for the check, not once per image.
      const seen = new Set<string>()
      for (const image of missing.slice(0, 20)) {
        const resourceUrl = resolveImageUrl(image.src, page.finalUrl)
        const key = resourceUrl ?? image.tag
        if (seen.has(key)) continue
        seen.add(key)
        finding(context, {
          category: 'accessibility',
          severity: 'high',
          title: 'Images are missing alternative text',
          summary: resourceUrl
            ? `The image ${resourceUrl} does not expose an alt attribute.`
            : 'An image does not expose an alt attribute.',
          impact:
            'Screen-reader users may miss meaningful image content.',
          recommendation:
            'Add concise alt text to informative images and empty alt text to decorative images.',
          scope: 'resource',
          selector: image.src
            ? `img[src="${image.src.replace(/"/g, '')}"]`
            : undefined,
          resourceUrl,
          evidenceIds: [altEvidence.id],
        })
      }
    }
  }

  if (categories.includes('technical')) {
    const documentEvidence = evidence(context, {
      category: 'technical',
      kind: 'http',
      description: 'Main document HTTP status',
      value: page.status,
      source: 'playwright',
      url: page.finalUrl,
    })

    check(context, {
      category: 'technical',
      criterion: 'document-http-status',
      status: page.status >= 200 && page.status < 400 ? 'pass' : 'fail',
      message:
        page.status >= 200 && page.status < 400
          ? 'The main document returned a successful HTTP status.'
          : 'The main document returned an HTTP error status.',
      evidenceIds: [documentEvidence.id],
    })

    if (page.status >= 400) {
      finding(context, {
        category: 'technical',
        severity: page.status >= 500 ? 'high' : 'medium',
        title: 'Main document returned HTTP ' + page.status,
        summary: 'The rendered audit target returned an HTTP error status.',
        impact:
          'Visitors and search engines may be unable to access the page reliably.',
        recommendation:
          'Investigate the server response and restore a successful document status.',
        scope: 'page',
        evidenceIds: [documentEvidence.id],
      })
    }

    const failed = page.resources.filter(
      (resource) =>
        typeof resource.status === 'number' && resource.status >= 400,
    )

    const resourceEvidence = evidence(context, {
      category: 'technical',
      kind: 'network',
      description: 'HTTP resources returning errors',
      value: failed.length,
      unit: 'resources',
      source: 'playwright',
      url: page.finalUrl,
    })

    check(context, {
      category: 'technical',
      criterion: 'resource-http-status',
      status: documentFailed ? 'unavailable' : failed.length ? 'fail' : 'pass',
      message: documentFailed
        ? documentErrorMessage
        : failed.length
          ? 'Collected resources returned HTTP errors.'
          : 'No collected resource returned an HTTP error.',
      evidenceIds: [resourceEvidence.id],
    })

    for (const resource of documentFailed ? [] : failed.slice(0, 20)) {
      finding(context, {
        category: 'technical',
        severity:
          resource.status && resource.status >= 500 ? 'high' : 'medium',
        title: 'Resource returned HTTP ' + resource.status,
        summary: 'A browser-collected resource returned an error status.',
        impact: 'Broken resources can remove content or functionality.',
        recommendation:
          'Investigate the resource response and restore a successful response.',
        scope: 'resource',
        resourceUrl: resource.url,
        evidenceIds: [resourceEvidence.id],
      })
    }

    // Network failures never produce a resource entry of their own:
    // the request dies before any response, so the only record is
    // requestFailures (the collector also marks the resource failed).
    // Without this check a page whose scripts or stylesheets fail to
    // load would show no finding at all.
    const networkFailures = page.requestFailures ?? []
    let pageOrigin = ''
    try {
      pageOrigin = new URL(page.finalUrl).origin
    } catch {
      pageOrigin = ''
    }

    const networkEvidence = evidence(context, {
      category: 'technical',
      kind: 'network',
      description: 'Resources that failed to load',
      value: networkFailures.length,
      unit: 'resources',
      source: 'playwright',
      url: page.finalUrl,
    })

    check(context, {
      category: 'technical',
      criterion: 'network-failed-resources',
      status: documentFailed ? 'unavailable' : networkFailures.length ? 'fail' : 'pass',
      message: documentFailed
        ? documentErrorMessage
        : networkFailures.length
          ? 'Collected resources failed to load.'
          : 'No collected resource failed to load.',
      evidenceIds: [networkEvidence.id],
    })

    for (const failure of documentFailed ? [] : networkFailures.slice(0, 20)) {
      let failureOrigin = ''
      try {
        failureOrigin = new URL(failure.url).origin
      } catch {
        failureOrigin = ''
      }
      const sameOrigin = failureOrigin !== '' && failureOrigin === pageOrigin
      const type = page.resources.find(
        resource => resource.url === failure.url,
      )?.type
      const critical = type === 'script' || type === 'stylesheet'
      finding(context, {
        category: 'technical',
        severity:
          sameOrigin && critical ? 'high' : sameOrigin || critical ? 'medium' : 'low',
        title: 'Resource could not be loaded',
        summary:
          'The resource at ' +
          failure.url +
          ' could not be loaded (' +
          failure.errorText +
          ').',
        impact: 'Broken resources can remove content or functionality.',
        recommendation:
          'Investigate why the resource fails to load and restore it, or remove the reference.',
        scope: 'resource',
        resourceUrl: failure.url,
        evidenceIds: [networkEvidence.id],
      })
    }
  }

  if (categories.includes('ai')) {
    // The profile is absent on snapshots taken before this lens
    // existed; a null file means the fetch itself failed. Both are
    // "unknown", never a pass or a fail.
    const profile = page.aiReadiness
    const llms = profile?.llmsTxt ?? null
    const robotsProfile = profile?.robots ?? null
    const search = page.searchVisibility
    const jsonLd = extractJsonLdBlocks(page.html)

    const structuredDataEvidence = evidence(context, {
      category: 'ai',
      kind: 'dom',
      description: 'Structured data blocks (JSON-LD) in the document',
      value: jsonLd.length,
      unit: 'blocks',
      source: 'playwright',
      url: page.finalUrl,
    })

    check(context, {
      category: 'ai',
      criterion: 'structured-data-present',
      status: documentFailed ? 'unavailable' : jsonLd.length ? 'pass' : 'fail',
      message: documentFailed
        ? documentErrorMessage
        : jsonLd.length
          ? jsonLd.length + ' structured data block' + (jsonLd.length === 1 ? '' : 's') + ' found in the document.'
          : 'No structured data (JSON-LD) was found in the document.',
      evidenceIds: [structuredDataEvidence.id],
    })

    if (!jsonLd.length && !documentFailed) {
      finding(context, {
        category: 'ai',
        severity: 'medium',
        title: 'No structured data for AI systems to read',
        summary: 'The page carries no JSON-LD structured data.',
        impact: 'AI systems that summarise or answer from the page have only the visible text to work from, with no typed facts about the business, products or content.',
        recommendation: 'Add JSON-LD describing the page — for example the organisation, product or article — so machine readers can identify what it is about.',
        scope: 'page',
        evidenceIds: [structuredDataEvidence.id],
      })
    }

    const invalid = jsonLd.filter(block => block.error || !isValidJsonLd(block.parsed))
    const validEvidence = evidence(context, {
      category: 'ai',
      kind: 'dom',
      description: 'Structured data blocks that parse and carry a type',
      value: jsonLd.length - invalid.length,
      unit: 'blocks',
      source: 'playwright',
      url: page.finalUrl,
    })

    check(context, {
      category: 'ai',
      criterion: 'structured-data-valid',
      status: documentFailed
        ? 'unavailable'
        : !jsonLd.length
          ? 'not_applicable'
          : invalid.length
            ? 'fail'
            : 'pass',
      message: documentFailed
        ? documentErrorMessage
        : !jsonLd.length
          ? 'There is no structured data to validate.'
          : invalid.length
            ? invalid.length + ' structured data block' + (invalid.length === 1 ? '' : 's') + ' could not be read as typed JSON-LD.'
            : 'Every structured data block parses as JSON and carries a type.',
      evidenceIds: [validEvidence.id],
    })

    if (invalid.length && !documentFailed) {
      finding(context, {
        category: 'ai',
        severity: 'high',
        title: 'Structured data block is not usable',
        summary: invalid.length === 1
          ? invalid[0].error ?? 'The block parses as JSON but carries no @type, so a machine reader cannot tell what it describes.'
          : invalid.length + ' structured data blocks could not be read as typed JSON-LD — they do not parse as JSON or carry no @type.',
        impact: 'Broken structured data is ignored by the systems it is meant to inform, and can make the page look less reliable than a page with none.',
        recommendation: 'Fix the JSON-LD blocks so each one parses and declares an @type for what it describes.',
        scope: 'page',
        evidenceIds: [validEvidence.id],
      })
    }

    const llmsEvidence = evidence(context, {
      category: 'ai',
      kind: 'http',
      description: 'llms.txt response',
      value: llms === null ? undefined : llms.status,
      source: 'server-fetch',
      url: page.finalUrl,
    })

    check(context, {
      category: 'ai',
      criterion: 'llms-txt-present',
      status: llms === null ? 'unavailable' : llms.status === 200 && llms.bytes > 0 ? 'pass' : 'fail',
      message: llms === null
        ? 'llms.txt could not be fetched, so its presence is unknown.'
        : llms.status === 200 && llms.bytes > 0
          ? 'llms.txt is published at the site root.'
          : llms.status === 200
            ? 'llms.txt exists but is empty.'
            : 'No llms.txt was found at the site root (HTTP ' + llms.status + ').',
      evidenceIds: [llmsEvidence.id],
    })

    if (llms !== null && !(llms.status === 200 && llms.bytes > 0)) {
      finding(context, {
        category: 'ai',
        severity: 'low',
        title: 'No llms.txt for AI systems to read',
        summary: llms.status === 200 ? 'llms.txt exists but is empty.' : 'The site publishes no llms.txt (HTTP ' + llms.status + ').',
        impact: 'AI systems that look for a machine-readable summary of the site find nothing to start from.',
        recommendation: 'Publish an llms.txt at the site root listing the site’s key pages with a short description of each.',
        scope: 'site',
        evidenceIds: [llmsEvidence.id],
      })
    }

    check(context, {
      category: 'ai',
      criterion: 'llms-txt-content',
      status: llms === null ? 'unavailable' : llms.status !== 200 || llms.bytes === 0 ? 'not_applicable' : llms.headings > 0 && llms.links > 0 ? 'pass' : 'fail',
      message: llms === null
        ? 'llms.txt could not be fetched, so its content is unknown.'
        : llms.status !== 200 || llms.bytes === 0
          ? 'There is no llms.txt content to assess.'
          : llms.headings > 0 && llms.links > 0
            ? 'llms.txt has ' + llms.headings + ' heading' + (llms.headings === 1 ? '' : 's') + ' and ' + llms.links + ' link' + (llms.links === 1 ? '' : 's') + '.'
            : 'llms.txt has no clear structure: it needs headings that name sections and links to the pages behind them.',
      evidenceIds: [llmsEvidence.id],
    })

    if (llms !== null && llms.status === 200 && llms.bytes > 0 && !(llms.headings > 0 && llms.links > 0)) {
      finding(context, {
        category: 'ai',
        severity: 'low',
        title: 'llms.txt has no usable structure',
        summary: 'llms.txt exists but carries no headings and links a machine reader can follow.',
        impact: 'A file with no structure gives AI systems no more guidance than the pages themselves.',
        recommendation: 'Structure llms.txt with markdown headings for each section and a link to every page listed.',
        scope: 'site',
        evidenceIds: [llmsEvidence.id],
      })
    }

    const blocked = robotsProfile?.status === 200
      ? AI_CRAWLERS.filter(crawler => isCrawlerBlocked(crawler, robotsProfile.groups))
      : []
    const robotsEvidence = evidence(context, {
      category: 'ai',
      kind: 'http',
      description: 'AI crawlers fully blocked by robots.txt',
      value: blocked.length,
      unit: 'crawlers',
      source: 'server-fetch',
      url: page.finalUrl,
    })

    check(context, {
      category: 'ai',
      criterion: 'robots-ai-crawlers',
      status: robotsProfile === null ? 'unavailable' : blocked.length ? 'fail' : 'pass',
      message: robotsProfile === null
        ? 'robots.txt could not be fetched, so AI crawler access is unknown.'
        : robotsProfile.status !== 200
          ? 'No robots.txt was found (HTTP ' + robotsProfile.status + '), so AI crawlers are allowed by default.'
          : blocked.length
            ? 'robots.txt fully blocks ' + blocked.join(', ') + '.'
            : 'No well-known AI crawler is fully blocked by robots.txt.',
      evidenceIds: [robotsEvidence.id],
    })

    if (blocked.length) {
      finding(context, {
        category: 'ai',
        severity: 'medium',
        title: 'robots.txt blocks AI crawlers',
        summary: 'robots.txt fully blocks ' + blocked.join(', ') + ' from the whole site.',
        impact: 'Those AI systems cannot fetch the site at all, so the site cannot appear in their answers. Blocking may be deliberate — this is a statement of what is blocked, not a judgement that it is wrong.',
        recommendation: 'If the block is intentional, leave it. If the site should be visible to AI systems, remove the Disallow: / rule for the blocked crawlers.',
        scope: 'site',
        evidenceIds: [robotsEvidence.id],
      })
    }

    const sitemapDeclared = Boolean(search?.sitemapLinked) || Boolean(robotsProfile?.status === 200 && robotsProfile.sitemaps.length)
    const sitemapEvidence = evidence(context, {
      category: 'ai',
      kind: 'http',
      description: 'Sitemap declared in robots.txt or linked from the page',
      value: sitemapDeclared,
      source: 'server-fetch',
      url: page.finalUrl,
    })

    check(context, {
      category: 'ai',
      criterion: 'sitemap-declared',
      status: robotsProfile === null && !search?.sitemapLinked ? 'unavailable' : sitemapDeclared ? 'pass' : 'fail',
      message: sitemapDeclared
        ? 'A sitemap is declared, so crawlers — including AI crawlers — can discover the site’s pages.'
        : robotsProfile === null && !search?.sitemapLinked
          ? 'robots.txt could not be fetched and no sitemap link was found on the page, so sitemap discovery is unknown.'
          : 'No sitemap is declared in robots.txt or linked from the page.',
      evidenceIds: [sitemapEvidence.id],
    })

    if (!sitemapDeclared && !(robotsProfile === null && !search?.sitemapLinked)) {
      finding(context, {
        category: 'ai',
        severity: 'low',
        title: 'No sitemap declared for crawlers',
        summary: 'Neither robots.txt nor the page declares a sitemap.',
        impact: 'Crawlers must discover pages by following links, so new or deep pages may be missed.',
        recommendation: 'Declare the sitemap in robots.txt and link it from the page.',
        scope: 'site',
        evidenceIds: [sitemapEvidence.id],
      })
    }
  }
}
