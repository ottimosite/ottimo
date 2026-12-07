import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const shell = await readFile(join(dist, 'index.html'), 'utf8')
const site = process.env.SITE_URL ?? 'https://ottimo-site.netlify.app'

const escapeHtml = value => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;')

const routes = {
  '/': {
    title: 'Make your website work better. Know what to fix next. — Ottimo',
    description: 'Ottimo live audits measure performance, search visibility, accessibility and technical quality. Usability and AI readiness are planned for live measurement.',
    h1: 'Make your website work better. Know what to fix next.',
    intro: 'Ottimo live audits measure performance, search, accessibility and technical quality. Experience and AI readiness remain in product direction while their live evidence collectors are developed.',
    body: '<section><p class="eyebrow">One website. One improvement system.</p><h2>Your website is one system, even when the signals are not.</h2><p>Ottimo connects the signals that describe the same digital property, then turns supported findings into useful next actions.</p></section><section><p class="eyebrow">What Ottimo covers</p><h2>Live audits today. Product direction next.</h2><p>Live audits currently measure performance, search visibility, accessibility and technical quality.</p><p>Usability and AI readiness are planned for live measurement and are not included in current live results.</p><p><a href="/example-audit">See the sample audit →</a></p></section><section><p class="eyebrow">The standard</p><h2>We would rather say “unknown” than give you a made-up number.</h2><p>Measured, inferred and unavailable evidence stays distinguishable.</p></section>'
  },
  '/services': {
    title: 'Services — Ottimo',
    description: 'Ottimo currently measures performance, search visibility, accessibility and technical quality in live audits, with usability and AI readiness planned for future measurement.',
    h1: 'One website. One improvement system.',
    intro: 'Ottimo live audits currently measure performance, search visibility, accessibility and technical quality. Experience/usability and AI readiness are planned and are not included in live results yet.',
    body: '<section><h2>Four live audit areas. Two planned domains.</h2><p>Live audits currently measure performance, search visibility, accessibility and technical quality.</p><p>Usability and AI readiness are planned for live measurement and are not included in current live results.</p></section><section><h2>From signal to decision.</h2><ol><li>Discover what can be observed.</li><li>Understand the evidence and why it matters.</li><li>Prioritise the next useful action.</li><li>Verify what changed.</li></ol></section><section><h2>A report with the evidence underneath.</h2><p>Start with the decision-maker summary, then move into findings, evidence, affected scope, technical context and verification.</p></section>'
  },
  '/example-audit': {
    title: 'Sample audit — Ottimo',
    description: 'Explore a deterministic Ottimo audit example showing evidence, uncertainty, prioritisation and verification without presenting fixture data as a live customer measurement.',
    h1: 'See the evidence before you analyse your own website.',
    intro: 'This working example uses a deterministic fixture so you can see how Ottimo connects findings, evidence, uncertainty and next actions.',
    body: '<section><h2>Finding → evidence → action.</h2><p>The sample audit shows how a finding is explained, what evidence supports it and what could happen next.</p></section><section><h2>Coverage stays explicit.</h2><p>Measured and unavailable evidence remain distinguishable. Ottimo does not turn missing evidence into a zero just to complete a dashboard.</p></section><section><h2>Improvement needs a second piece of evidence.</h2><p>A later comparable audit can show whether a finding was resolved, improved, regressed or remains inconclusive.</p></section>'
  },
  '/methodology': {
    title: 'Methodology — Ottimo',
    description: 'Understand how Ottimo distinguishes measured, inferred and unavailable evidence and turns findings into prioritised, verifiable improvement.',
    h1: 'Measure first. Explain clearly. Improve progressively.',
    intro: 'Ottimo follows an evidence loop: discover what exists, understand what matters, prioritise the useful next action and verify what changed.',
    body: '<section><h2>Measured, inferred and unavailable.</h2><p>Direct observations, derived conclusions and unavailable evidence are kept distinct.</p></section><section><h2>Every finding should lead somewhere.</h2><ol><li>Discover.</li><li>Understand.</li><li>Prioritise.</li><li>Verify.</li></ol></section><section><h2>We would rather say “unknown” than give you a made-up number.</h2><p>Ottimo does not invent rankings, traffic, conversions, user behaviour or certainty the audit cannot support.</p></section>'
  },
  '/pricing': {
    title: 'Plans — Ottimo',
    description: 'See how Ottimo is designed for progressive adoption: explore the audit experience first, then add workflow and ongoing optimisation capabilities as the work demands them.',
    h1: 'Start with evidence. Scale when the work demands it.',
    intro: 'Ottimo is designed around progressive adoption rather than inventing commercial promises before the product lifecycle is ready.',
    body: '<section><h2>Explore</h2><p>Understand the current state of a website and identify useful next steps.</p></section><section><h2>Improve</h2><p>Build a repeatable workflow around findings, actions, verification and history.</p></section><section><h2>Partner</h2><p>Add integrations, scheduled audits, reporting and ongoing intelligence as the website and team demand them.</p></section><section><h2>The evidence model does not change.</h2><p>Observed evidence stays distinguishable from inference, unavailable evidence stays unavailable, and improvement is verified rather than assumed.</p></section>'
  }
}

const nav = '<header><a href="/" aria-label="Ottimo home"><strong>OTTIMO.</strong></a><nav aria-label="Primary"><a href="/services">Services</a><a href="/example-audit">Sample audit</a><a href="/methodology">Methodology</a><a href="/pricing">Plans</a></nav><a class="cta" href="/app/audits/new">Analyse your website</a></header>'
const footer = '<footer><strong>OTTIMO.</strong><p>Fast. Accessible. Clear. Useful.</p><p>Digital presence, made measurable.</p><nav aria-label="Footer"><a href="/services">Services</a><a href="/example-audit">Sample audit</a><a href="/methodology">Methodology</a><a href="/pricing">Plans</a></nav></footer>'
// Critical CSS for the prerendered shell only. Every selector is scoped to
// .static-shell: the shell markup is replaced when the React app mounts, and
// these unscoped element selectors used to leak into the live app. In
// particular `header,main,footer{max-width:1220px}` squeezed the public
// shell's <main> to 1220px, which clipped the first letters of every
// full-bleed homepage section behind `.lead-home{overflow:hidden}`, and the
// unscoped `h1{...6.5rem}` sized the auth error headline at 104px. The body
// keeps only its margin reset here; font, colour and background come from
// the bundled stylesheet, which is render-blocking for the shell as well.
const critical = '<style>body{margin:0}.static-shell header,.static-shell main,.static-shell footer{max-width:1220px;margin:auto;padding:24px 30px}.static-shell header{display:flex;justify-content:space-between;gap:24px;align-items:center;border-bottom:1px solid rgba(18,61,46,.16)}.static-shell nav{display:flex;flex-wrap:wrap;gap:18px}.static-shell a{color:#1f5a43;font-weight:800}.static-shell header>a:first-child{color:#123d2e;text-decoration:none;letter-spacing:.12em}.static-shell main{padding-top:82px;padding-bottom:100px}.static-shell article{max-width:920px}.static-shell h1{max-width:900px;font-size:clamp(3.2rem,7vw,6.5rem);line-height:.92;letter-spacing:-.065em;margin:0 0 28px;color:#123d2e}.static-shell h2{font-size:clamp(2rem,4vw,3.6rem);line-height:.98;letter-spacing:-.05em;margin:0 0 14px;color:#123d2e}.static-shell p,.static-shell li{max-width:760px;font-size:1.05rem}.static-shell .eyebrow{margin:0 0 12px;color:#1f5a43;font-size:.72rem;font-weight:900;letter-spacing:.1em;text-transform:uppercase}.static-shell section{margin-top:72px;padding-top:28px;border-top:1px solid rgba(18,61,46,.16)}.static-shell section:first-of-type{margin-top:56px}.static-shell .cta{display:inline-block;padding:13px 18px;border-radius:9px;background:#123d2e;color:#fff;text-decoration:none}.static-shell footer{margin-top:0;padding-top:52px;padding-bottom:48px;border-top:1px solid rgba(18,61,46,.16);background:#123d2e;color:#d9e7d6}.static-shell footer strong{color:#d8f36b;letter-spacing:.12em}.static-shell footer a{color:#d9e7d6}@media(max-width:760px){.static-shell header{align-items:flex-start;flex-direction:column}.static-shell header nav{order:3}.static-shell header .cta{order:2}.static-shell main{padding-top:56px}.static-shell h1{font-size:clamp(3rem,14vw,5rem)}} </style>'

function render(path, page) {
  const canonical = site.replace(/\/$/, '') + (path === '/' ? '/' : path)
  let html = shell
  html = html.replace(/<title>.*?<\/title>/, '<title>' + escapeHtml(page.title) + '</title>')
  html = html.replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + escapeHtml(page.description) + '">')
  html = html.replace(/<meta name="robots" content="[^"]*">/, '<meta name="robots" content="index,follow">')
  const og = '<link rel="canonical" href="' + canonical + '"><meta property="og:title" content="' + escapeHtml(page.title) + '"><meta property="og:description" content="' + escapeHtml(page.description) + '"><meta property="og:type" content="website"><meta property="og:url" content="' + canonical + '">'
  const structuredData = path === '/' ? '<script type="application/ld+json">' + JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Ottimo',
    url: site
  }) + '</script>' : ''
  html = html.replace('</head>', og + structuredData + critical + '</head>')
  html = html.replace('<div id="root"></div>', '<div id="root"><div class="static-shell">' + nav + '<main id="main" tabindex="-1"><article><p class="eyebrow">Website intelligence & optimisation</p><h1>' + page.h1 + '</h1><p>' + page.intro + '</p><a class="cta" href="/app/audits/new">Analyse your website</a>' + page.body + '</article></main>' + footer + '</div></div>')
  return html
}

for (const [path, page] of Object.entries(routes)) {
  const target = path === '/' ? join(dist, 'index.html') : join(dist, path.slice(1), 'index.html')
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, render(path, page), 'utf8')
}

process.stdout.write('Generated active public HTML: ' + Object.keys(routes).join(', ') + '\n')