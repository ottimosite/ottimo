import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { publicContent } from '../src/pages/public-content.mjs'

// Static shell generator (S5): every word below comes from
// src/pages/public-content.mjs, the same module the mounted React app
// renders from, so the pre-rendered HTML crawlers/no-JS visitors see and
// the app JS visitors see cannot drift. This file owns only shell
// structure and metadata mechanics — never copy. To change public
// wording, edit public-content.mjs.

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const shell = await readFile(join(dist, 'index.html'), 'utf8')
const site = process.env.SITE_URL ?? 'https://ottimo-site.netlify.app'
const { chrome, coverage, home, legal, methodology, notFound, pageCta, plans, pricing, services } = publicContent

const escapeHtml = value => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')

const esc = escapeHtml

function segmentHtml(segment) {
  if (typeof segment === 'string') return esc(segment)
  if ('href' in segment) return '<a href="' + esc(segment.href) + '">' + esc(segment.text) + '</a>'
  if ('strong' in segment) return '<strong>' + esc(segment.strong) + '</strong>'
  return '<code>' + esc(segment.code) + '</code>'
}

const paragraphHtml = segments => '<p>' + segments.map(segmentHtml).join('') + '</p>'

function sectionHtml({ eyebrow, heading, body, inner = '', id }) {
  return '<section' + (id ? ' id="' + esc(id) + '"' : '') + '>'
    + (eyebrow ? '<p class="eyebrow">' + esc(eyebrow) + '</p>' : '')
    + (heading ? '<h2>' + esc(heading) + '</h2>' : '')
    + (body ? '<p>' + esc(body) + '</p>' : '')
    + inner
    + '</section>'
}

const itemsHtml = items => items
  .map(({ title, body }) => '<article><h3>' + esc(title) + '</h3><p>' + esc(body) + '</p></article>')
  .join('')

const stepsHtml = steps => '<ol>' + steps
  .map(({ title, body }) => '<li><strong>' + esc(title) + '</strong><p>' + esc(body) + '</p></li>')
  .join('') + '</ol>'

const coverageHtml = () => coverage
  .map(({ title, body, status }) => '<article><p class="eyebrow">' + esc(status) + '</p><h3>' + esc(title) + '</h3><p>' + esc(body) + '</p></article>')
  .join('')

const pageCtaHtml = label => sectionHtml({
  ...pageCta,
  inner: '<p><a class="cta" href="' + esc(chrome.cta.href) + '">' + esc(label) + '</a></p>',
})

function homeBody() {
  const preview = home.preview
  return '<p class="eyebrow">' + esc(home.heroKicker) + '</p>'
    + '<p>' + home.ethos.map(esc).join(' ') + '</p>'
    + sectionHtml({
      eyebrow: preview.eyebrow,
      heading: preview.title,
      body: preview.body,
      inner: '<p>' + esc(preview.domain) + ' · ' + esc(preview.status) + '</p>'
        + '<p>' + esc(preview.evidenceLabel) + ': <strong>' + esc(preview.evidenceValue) + '</strong> (' + esc(preview.evidenceSupport) + ')</p>'
        + '<p>' + esc(preview.actionLabel) + ': <strong>' + esc(preview.action) + '</strong></p>'
        + '<p>' + esc(preview.note) + '</p>'
        + '<p><a href="' + esc(preview.linkHref) + '">' + esc(preview.linkLabel) + '</a></p>',
    })
    + sectionHtml({ inner: '<ul>' + home.trust.map(({ title, body }) => '<li><strong>' + esc(title) + '</strong> — ' + esc(body) + '</li>').join('') + '</ul>' })
    + sectionHtml({ ...home.education, inner: stepsHtml(home.education.steps) })
    + sectionHtml({ ...home.method, id: 'method', inner: stepsHtml(home.method.steps) })
    + sectionHtml({ ...home.coverageSection, inner: coverageHtml() })
    + sectionHtml({ ...home.output, inner: itemsHtml(home.output.items) })
    + sectionHtml({ ...home.principles, inner: itemsHtml(home.principles.items) })
    + sectionHtml({
      ...home.faq,
      inner: home.faq.items.map(({ question, answer }) => '<details><summary>' + esc(question) + '</summary><p>' + esc(answer) + '</p></details>').join(''),
    })
    // The lead form the header/hero CTA anchors to. Without JS it submits
    // as a plain GET to /start, which reads and normalises ?url= — the
    // same destination the app's LeadCapture navigates to.
    + '<section id="start"><p class="eyebrow">' + esc(home.lead.eyebrow) + '</p><h2>' + esc(home.lead.heading) + '</h2><p>' + esc(home.lead.body) + '</p>'
    + '<form action="/start" method="get"><p><label for="lead-url">' + esc(home.lead.label) + '</label>'
    + '<input id="lead-url" name="url" type="text" placeholder="' + esc(home.lead.placeholder) + '" required></p>'
    + '<p><button type="submit">' + esc(home.lead.button) + '</button></p></form>'
    + '<p>' + esc(home.lead.small) + '</p></section>'
}

function servicesBody() {
  return sectionHtml({ ...services.coverageSection, inner: coverageHtml() })
    + sectionHtml({ ...services.flow, inner: stepsHtml(services.flow.steps) })
    + sectionHtml({
      ...services.output,
      inner: '<ul>' + services.output.items.map(item => '<li>' + esc(item) + '</li>').join('') + '</ul>',
    })
    + pageCtaHtml(chrome.cta.label)
}

function methodologyBody() {
  return sectionHtml({
    ...methodology.evidence,
    inner: methodology.evidence.items.map(({ label, title, body }) => '<article><p class="eyebrow">' + esc(label) + '</p><h3>' + esc(title) + '</h3><p>' + esc(body) + '</p></article>').join(''),
  })
    + sectionHtml({ ...methodology.loop, inner: stepsHtml(methodology.loop.steps) })
    + sectionHtml({ ...methodology.finding, inner: itemsHtml(methodology.finding.items) })
    + sectionHtml({ ...methodology.trust })
    + pageCtaHtml(chrome.cta.label)
}

function pricingBody() {
  const planSections = plans.map(plan => sectionHtml({
    heading: plan.name + ' — ' + (plan.priceUsdMonthly === 0 ? 'Free' : '$' + plan.priceUsdMonthly + ' per month'),
    body: plan.tagline,
    inner: '<ul>' + plan.inclusions.map(inclusion => '<li>' + esc(inclusion) + '</li>').join('') + '</ul>',
  })).join('')
  return sectionHtml({ ...pricing.section })
    + planSections
    + sectionHtml({
      ...pricing.expectations,
      inner: '<ul>' + pricing.expectations.items.map(item => '<li>' + esc(item) + '</li>').join('') + '</ul>',
    })
    + sectionHtml({ ...pricing.status })
    + pageCtaHtml('Start with an audit')
}

function legalSectionsHtml(sections) {
  return sections.map(section => sectionHtml({
    heading: section.title,
    inner: section.paragraphs.map(paragraphHtml).join(''),
  })).join('')
}

function contactBody() {
  const form = legal.contact.form
  return '<section><h2>' + esc(form.sectionTitle) + '</h2>'
    + '<form action="/.netlify/functions/contact-message" method="post">'
    + '<p><label for="contact-name">' + esc(form.nameLabel) + '</label><input id="contact-name" name="name" type="text" autocomplete="name" placeholder="' + esc(form.namePlaceholder) + '" maxlength="100"></p>'
    + '<p><label for="contact-email">' + esc(form.emailLabel) + '</label><input id="contact-email" name="email" type="email" autocomplete="email" placeholder="' + esc(form.emailPlaceholder) + '" maxlength="254" required></p>'
    + '<p><label for="contact-message">' + esc(form.messageLabel) + '</label><textarea id="contact-message" name="message" placeholder="' + esc(form.messagePlaceholder) + '" minlength="10" maxlength="2000" rows="6" required></textarea></p>'
    + '<p aria-hidden="true" style="position:absolute;left:-9999px"><label for="contact-company">Company</label><input id="contact-company" name="company" type="text" autocomplete="off" tabindex="-1"></p>'
    + '<p><button type="submit">' + esc(form.button) + '</button></p></form></section>'
    + legalSectionsHtml(legal.contact.sections)
}

// Route table: metadata and hero come from the shared module; `description`
// is what the app sets via usePublicMetadata/useLegalMetadata for the same
// route, so shell and app meta agree by construction.
const routes = {
  '/': {
    eyebrow: home.eyebrow,
    metaTitle: home.metaTitle,
    description: home.description,
    heading: home.headingLead + ' ' + home.headingEmphasis,
    intro: home.heroCopy,
    body: homeBody,
  },
  '/services': {
    eyebrow: services.eyebrow,
    metaTitle: services.metaTitle,
    description: services.intro,
    heading: services.heading,
    intro: services.intro,
    body: servicesBody,
  },
  '/methodology': {
    eyebrow: methodology.eyebrow,
    metaTitle: methodology.metaTitle,
    description: methodology.intro,
    heading: methodology.heading,
    intro: methodology.intro,
    body: methodologyBody,
  },
  '/pricing': {
    eyebrow: pricing.eyebrow,
    metaTitle: pricing.metaTitle,
    description: pricing.intro,
    heading: pricing.heading,
    intro: pricing.intro,
    body: pricingBody,
  },
  '/terms': {
    eyebrow: legal.terms.eyebrow,
    metaTitle: legal.terms.metaTitle,
    description: legal.terms.description,
    heading: legal.terms.heading,
    intro: legal.terms.intro,
    body: () => '<p>Last updated: ' + esc(legal.lastUpdated) + '</p>' + legalSectionsHtml(legal.terms.sections),
  },
  '/privacy': {
    eyebrow: legal.privacy.eyebrow,
    metaTitle: legal.privacy.metaTitle,
    description: legal.privacy.description,
    heading: legal.privacy.heading,
    intro: legal.privacy.intro,
    body: () => '<p>Last updated: ' + esc(legal.lastUpdated) + '</p>' + legalSectionsHtml(legal.privacy.sections),
  },
  '/contact': {
    eyebrow: legal.contact.eyebrow,
    metaTitle: legal.contact.metaTitle,
    description: legal.contact.description,
    heading: legal.contact.heading,
    intro: legal.contact.intro,
    body: () => '<p>Last updated: ' + esc(legal.lastUpdated) + '</p>' + contactBody(),
  },
}

const navLinks = chrome.primaryNav.map(([href, label]) => '<a href="' + esc(href) + '">' + esc(label) + '</a>').join('')
const nav = '<header><a href="/" aria-label="Ottimo home"><strong>' + esc(chrome.brand) + '.</strong></a><nav aria-label="Primary">' + navLinks + '</nav><a class="cta" href="' + esc(chrome.cta.href) + '">' + esc(chrome.cta.label) + '</a></header>'
const footer = '<footer><strong>' + esc(chrome.brand) + '.</strong>'
  + chrome.footerLines.map(line => '<p>' + esc(line) + '</p>').join('')
  + '<nav aria-label="Footer">' + chrome.footerLinks.map(([href, label]) => '<a href="' + esc(href) + '">' + esc(label) + '</a>').join('') + '</nav></footer>'
// Critical CSS for the prerendered shell only. Every selector is scoped to
// .static-shell: the shell markup is replaced when the React app mounts, and
// these unscoped element selectors used to leak into the live app. In
// particular `header,main,footer{max-width:1220px}` squeezed the public
// shell's <main> to 1220px, which clipped the first letters of every
// full-bleed homepage section behind `.lead-home{overflow:hidden}`, and the
// unscoped `h1{...6.5rem}` sized the auth error headline at 104px. The body
// keeps only its margin reset here; font, colour and background come from
// the bundled stylesheet, which is render-blocking for the shell as well.
const critical = '<style>body{margin:0}.static-shell header,.static-shell main,.static-shell footer{max-width:1220px;margin:auto;padding:24px 30px}.static-shell header{display:flex;justify-content:space-between;gap:24px;align-items:center;border-bottom:1px solid rgba(18,61,46,.16)}.static-shell nav{display:flex;flex-wrap:wrap;gap:18px}.static-shell a{color:#1f5a43;font-weight:800}.static-shell header>a:first-child{color:#123d2e;text-decoration:none;letter-spacing:.12em}.static-shell main{padding-top:82px;padding-bottom:100px}.static-shell article{max-width:920px}.static-shell h1{max-width:900px;font-size:clamp(3.2rem,7vw,6.5rem);line-height:.92;letter-spacing:-.065em;margin:0 0 28px;color:#123d2e}.static-shell h2{font-size:clamp(2rem,4vw,3.6rem);line-height:.98;letter-spacing:-.05em;margin:0 0 14px;color:#123d2e}.static-shell h3{font-size:1.25rem;margin:24px 0 6px;color:#123d2e}.static-shell p,.static-shell li{max-width:760px;font-size:1.05rem}.static-shell .eyebrow{margin:0 0 12px;color:#1f5a43;font-size:.72rem;font-weight:900;letter-spacing:.1em;text-transform:uppercase}.static-shell section{margin-top:72px;padding-top:28px;border-top:1px solid rgba(18,61,46,.16)}.static-shell section:first-of-type{margin-top:56px}.static-shell .cta{display:inline-block;padding:13px 18px;border-radius:9px;background:#123d2e;color:#fff;text-decoration:none}.static-shell label{display:block;font-weight:700;margin-bottom:6px}.static-shell input,.static-shell textarea{display:block;width:100%;max-width:560px;padding:12px;border:1px solid rgba(18,61,46,.35);border-radius:9px;font:inherit}.static-shell button{padding:13px 18px;border:0;border-radius:9px;background:#123d2e;color:#fff;font:inherit;font-weight:800;cursor:pointer}.static-shell summary{font-weight:800;cursor:pointer;margin-top:18px}.static-shell footer{margin-top:0;padding-top:52px;padding-bottom:48px;border-top:1px solid rgba(18,61,46,.16);background:#123d2e;color:#d9e7d6}.static-shell footer strong{color:#d8f36b;letter-spacing:.12em}.static-shell footer a{color:#d9e7d6}@media(max-width:760px){.static-shell header{align-items:flex-start;flex-direction:column}.static-shell header nav{order:3}.static-shell header .cta{order:2}.static-shell main{padding-top:56px}.static-shell h1{font-size:clamp(3rem,14vw,5rem)}} </style>'

function stripSocialMeta(html) {
  return html
    .replace(/<link rel="canonical" href="[^"]*">/g, '')
    .replace(/<meta property="og:[^"]*" content="[^"]*"\/?>/g, '')
    .replace(/<meta name="twitter:[^"]*" content="[^"]*"\/?>/g, '')
}

function render(path, page) {
  const canonical = site.replace(/\/$/, '') + (path === '/' ? '/' : path)
  const title = page.metaTitle + ' — Ottimo'
  let html = stripSocialMeta(shell)
  html = html.replace(/<title>.*?<\/title>/, '<title>' + escapeHtml(title) + '</title>')
  html = html.replace(/<meta name="description" content="[^"]*"\/?>/, '<meta name="description" content="' + escapeHtml(page.description) + '">')
  html = html.replace(/<meta name="robots" content="[^"]*"\/?>/, '<meta name="robots" content="index,follow">')
  const ogImage = site.replace(/\/$/, '') + '/og-image.svg'
  const og = '<link rel="canonical" href="' + canonical + '"><meta property="og:title" content="' + escapeHtml(title) + '"><meta property="og:description" content="' + escapeHtml(page.description) + '"><meta property="og:type" content="website"><meta property="og:url" content="' + canonical + '"><meta property="og:image" content="' + ogImage + '"><meta property="og:image:type" content="image/svg+xml"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Ottimo — Audit your website. Know what to fix next."><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="' + ogImage + '">'
  const structuredData = path === '/' ? '<script type="application/ld+json">' + JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Ottimo',
    url: site
  }) + '</script>' : ''
  html = html.replace('</head>', og + structuredData + critical + '</head>')
  html = html.replace('<div id="root"></div>', '<div id="root"><div class="static-shell">' + nav + '<main id="main" tabindex="-1"><article><p class="eyebrow">' + esc(page.eyebrow) + '</p><h1>' + esc(page.heading) + '</h1><p>' + esc(page.intro) + '</p><a class="cta" href="' + esc(chrome.cta.href) + '">' + esc(chrome.cta.label) + '</a>' + page.body() + '</article></main>' + footer + '</div></div>')
  return html
}

function renderNotFound() {
  const title = notFound.metaTitle + ' — Ottimo'
  const ogImage = site.replace(/\/$/, '') + '/og-image.svg'
  let html = stripSocialMeta(shell)
  html = html.replace(/<title>.*?<\/title>/, '<title>' + escapeHtml(title) + '</title>')
  html = html.replace(/<meta name="description" content="[^"]*"\/?>/, '<meta name="description" content="' + escapeHtml(notFound.description) + '">')
  html = html.replace(/<meta name="robots" content="[^"]*"\/?>/, '<meta name="robots" content="noindex,follow">')
  // Page-specific social metadata, with no canonical URL for a missing page.
  const og = '<meta property="og:title" content="' + escapeHtml(title) + '"><meta property="og:description" content="' + escapeHtml(notFound.description) + '"><meta property="og:type" content="website"><meta property="og:image" content="' + ogImage + '"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="' + ogImage + '">'
  html = html.replace('</head>', og + critical + '</head>')
  // Copy and links are shared with the app 404 (NotFoundPage); the shell
  // adds one extra Services link for no-JS visitors (Batch G).
  const links = notFound.links
    .map((link, index) => index === 0
      ? '<a class="cta" href="' + esc(link.href) + '">' + esc(link.label) + '</a>'
      : '<a href="' + esc(link.href) + '">' + esc(link.label) + '</a>')
    .join(' · ')
  html = html.replace('<div id="root"></div>', '<div id="root"><div class="static-shell">' + nav + '<main id="main" tabindex="-1"><article><p class="eyebrow">' + esc(notFound.eyebrow) + '</p><h1>' + esc(notFound.heading) + '</h1><p>' + esc(notFound.description) + '</p><section><p class="eyebrow">' + esc(notFound.cardEyebrow) + '</p><h2>' + esc(notFound.cardHeading) + '</h2><p>' + esc(notFound.cardBody) + '</p><p>' + links + ' · <a href="/services">Services</a></p></section></article></main>' + footer + '</div></div>')
  return html
}

for (const [path, page] of Object.entries(routes)) {
  const target = path === '/' ? join(dist, 'index.html') : join(dist, path.slice(1), 'index.html')
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, render(path, page), 'utf8')
}

// Netlify serves dist/404.html with a real 404 status for paths that match no
// static file and no redirect rule. There is deliberately no /* catch-all
// rewrite in netlify.toml, so unknown public paths land here instead of
// returning the homepage shell with HTTP 200.
await writeFile(join(dist, '404.html'), renderNotFound(), 'utf8')

process.stdout.write('Generated active public HTML: ' + Object.keys(routes).join(', ') + ', /404.html\n')
