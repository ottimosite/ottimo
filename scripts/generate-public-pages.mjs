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
    description: 'Ottimo live audits measure performance, search visibility, accessibility, AI readiness and technical quality. Usability is planned for live measurement.',
    h1: 'Make your website work better. Know what to fix next.',
    intro: 'Ottimo live audits measure performance, search, accessibility, AI readiness and technical quality. Experience remains in product direction while its live evidence collector is developed.',
    body: '<section><p class="eyebrow">One website. One improvement system.</p><h2>Your website is one system, even when the signals are not.</h2><p>Ottimo connects the signals that describe the same digital property, then turns supported findings into useful next actions.</p></section><section><p class="eyebrow">What Ottimo covers</p><h2>Live audits today. Product direction next.</h2><p>Live audits currently measure performance, search visibility, accessibility, AI readiness and technical quality.</p><p>Usability is planned for live measurement and is not included in current live results.</p></section><section><p class="eyebrow">The standard</p><h2>We would rather say “unknown” than give you a made-up number.</h2><p>Measured, inferred and unavailable evidence stays distinguishable.</p></section>'
  },
  '/services': {
    title: 'Services — Ottimo',
    description: 'Ottimo currently measures performance, search visibility, accessibility, AI readiness and technical quality in live audits, with usability planned for future measurement.',
    h1: 'One website. One improvement system.',
    intro: 'Ottimo live audits currently measure performance, search visibility, accessibility, AI readiness and technical quality. Experience/usability is planned and is not included in live results yet.',
    body: '<section><h2>Five live audit areas. One planned domain.</h2><p>Live audits currently measure performance, search visibility, accessibility, AI readiness and technical quality.</p><p>Usability is planned for live measurement and is not included in current live results.</p></section><section><h2>From signal to decision.</h2><ol><li>Discover what can be observed.</li><li>Understand the evidence and why it matters.</li><li>Prioritise the next useful action.</li><li>Verify what changed.</li></ol></section><section><h2>A report with the evidence underneath.</h2><p>Start with the decision-maker summary, then move into findings, evidence, affected scope, technical context and verification.</p></section>'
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
    description: 'Ottimo is designed for progressive adoption: understand the current state first, then add hands-on expert help when you need it.',
    h1: 'Start with evidence. Scale when the work demands it.',
    intro: 'Ottimo is designed for progressive adoption: understand the current state first, then add hands-on expert help when you need it.',
    body: '<section><h2>Start with understanding. Add expert help when you need it.</h2><p>Prices in US dollars. If you’re in the UK, you’ll pay the equivalent in pounds. Improve and Partner include hands-on expert work — diagnosis, testing and a prioritised action plan — not just the audit.</p></section><section><h2>Explore — Free</h2><p>Understand the current state.</p><ul><li>1 website</li><li>10 audits a month</li><li>Up to 10 pages per audit</li><li>Self-serve audits with the full evidence report</li></ul></section><section><h2>Improve — $199 per month</h2><p>Turn findings into repeatable work.</p><ul><li>1 website</li><li>10 audits a month</li><li>Up to 10 pages per audit</li><li>Hands-on expert action plan — diagnosis and testing, then the prioritised fixes to make</li></ul></section><section><h2>Partner — $299 per month</h2><p>Make optimisation an operating rhythm.</p><ul><li>Up to 3 websites</li><li>10 audits a month, shared across your websites</li><li>Up to 10 pages per audit</li><li>Hands-on expert action plans for each website</li><li>Monitoring, hands-on — regular re-audits and checks by a person across your websites, not by a scheduler</li></ul></section><section><h2>The evidence model does not change.</h2><p>Observed evidence stays distinguishable from inference, unavailable evidence stays unavailable, and improvement is verified rather than assumed.</p></section><section><h2>The audit experience comes first.</h2><p>Ottimo is currently focused on making the public audit experience and evidence model useful. Monitoring on Partner is hands-on for now — regular re-audits and checks by a person, not a scheduler — because scheduled audits are not built yet.</p></section>'
  },
  // Legal pages mirror src/pages/LegalPages.tsx — update both places together.
  '/terms': {
    title: 'Terms of service — Ottimo',
    description: 'The terms for using Ottimo: accounts, acceptable use, what audits do and do not promise, and how to end your account.',
    h1: 'The terms for using Ottimo.',
    intro: 'Plain-language terms for the audit service. If anything here conflicts with what the product actually does, the product is right and these terms need fixing — tell us.',
    body: '<section><h2>1. What Ottimo is</h2><p>Ottimo is a website audit service. You give it a publicly accessible website, it measures performance, search visibility, accessibility, AI readiness and technical quality in a live audit, and it explains what it found, with the evidence underneath.</p><p>Experience is part of the product direction but is not included in live audit results yet.</p></section><section><h2>2. Your account</h2><p>You sign in with your email address. There is no password: we send a sign-in link to your address, and that link signs you in. Keep access to that address — anyone who can read its email can sign in as you.</p><p>You are responsible for what happens on your account. If you think someone else has access to it, change your email address from your <a href="/app/account">account page</a> or <a href="/contact">contact support</a>.</p></section><section><h2>3. Using Ottimo</h2><p>Only audit websites you have the right to audit. Do not use Ottimo to attack, probe or harm other systems, or to collect information about people without a lawful reason.</p><p>Ottimo analyses publicly accessible website evidence. Do not submit credentials, private URLs or anything you do not have the right to share.</p></section><section><h2>4. What audits do and do not promise</h2><p>An audit is a measurement, not a guarantee. It can identify conditions worth addressing, but it does not promise that rankings, traffic, conversions or revenue will improve.</p><p>Findings are evidence and explanation, not professional, legal or accessibility-compliance advice. Where a measurement cannot be made, Ottimo says so instead of inventing a number.</p></section><section><h2>5. Availability and changes</h2><p>Ottimo is in active development. Features may change, and the service may be unavailable at times without notice. Paid plans are monthly subscriptions: Improve at $199 per month and Partner at $299 per month, listed on the <a href="/pricing">Plans page</a>. Prices are in US dollars; if you are in the UK, you pay the equivalent in pounds. You can cancel from your <a href="/app/account">account page</a>, and your plan stays active until the end of the current billing period, then returns to the free plan.</p><p>These terms may change. When they do, this page is updated with a new date, and continued use of Ottimo after a change means you accept the updated terms.</p></section><section><h2>6. Your data</h2><p>What we collect and why is described in the <a href="/privacy">Privacy notice</a>. You can export your data and delete your account at any time from your <a href="/app/account">account page</a>.</p></section><section><h2>7. Ending your account</h2><p>You can delete your account from your <a href="/app/account">account page</a>. Deletion removes your account, your workspace, its websites and its audits, and it cannot be undone — export your data first if you want to keep it.</p></section><section><h2>8. Contact</h2><p>Questions about these terms: see the <a href="/contact">contact page</a>.</p></section>'
  },
  '/privacy': {
    title: 'Privacy notice — Ottimo',
    description: 'What Ottimo collects, why, where it is stored, how long it is kept, and how to export or delete it.',
    h1: 'What we collect, and why.',
    intro: 'Ottimo collects the minimum it needs to sign you in and audit your websites. It does not track you, sell your data, or show advertising.',
    body: '<section><h2>What we collect</h2><p><strong>Your email address</strong> — to create your account, send sign-in links, and confirm an email change.</p><p><strong>Contact messages</strong> — if you write to us through the contact form: your name if you give one, your email address, and your message.</p><p><strong>Website addresses you submit</strong> — the sites you ask Ottimo to audit.</p><p><strong>Audit results</strong> — the pages, resources, timings and findings the audit observes, and the actions you plan from them.</p><p><strong>Workspace and account records</strong> — the workspace your websites and audits belong to, and your account role.</p><p><strong>What we do not collect:</strong> no analytics, no tracking cookies, no advertising identifiers, and no information about how you use other websites.</p></section><section><h2>Why we collect it</h2><p>Only to run the service: to sign you in, to audit the websites you submit, and to keep your workspace and its history available to you. We do not use your data for advertising, and we do not sell it.</p></section><section><h2>Where it is stored</h2><p>Your account and audit data is stored with Supabase in the EU (eu-west-1). The site itself is hosted on Netlify. Those providers process your data only to run Ottimo; they do not receive it for any other purpose.</p></section><section><h2>Cookies</h2><p>Ottimo uses one cookie: <code>ottimo_auth</code>, an HttpOnly session cookie that keeps you signed in. It is not used for tracking, and there are no marketing cookies.</p></section><section><h2>How long we keep it</h2><p>Until you delete your account. Deleting your account removes your workspace, its websites, its audits and the account itself. There is no separate retention period after deletion.</p><p>Contact messages are kept only as long as needed to answer them, and deleted on request — write to us through the contact form to ask.</p></section><section><h2>Your choices</h2><p>Export your data or delete your account at any time from your <a href="/app/account">account page</a>. For anything else — a question about your data, or a correction — <a href="/contact">contact support</a>.</p></section>'
  },
  '/contact': {
    title: 'Contact — Ottimo',
    description: 'How to get help with Ottimo: send us a message, or use the self-service account page.',
    h1: 'Get help.',
    intro: 'Tell us what happened and we will get back to you at the address you give.',
    body: '<section><h2>Send us a message</h2><form action="/.netlify/functions/contact-message" method="post"><p><label for="contact-name">Your name</label><input id="contact-name" name="name" type="text" autocomplete="name" placeholder="Ada Lovelace" maxlength="100"></p><p><label for="contact-email">Your email address</label><input id="contact-email" name="email" type="email" autocomplete="email" placeholder="you@example.com" maxlength="254" required></p><p><label for="contact-message">What happened</label><textarea id="contact-message" name="message" placeholder="Tell us what happened, and — if it is about an audit — the website address involved." minlength="10" maxlength="2000" rows="6" required></textarea></p><p aria-hidden="true" style="position:absolute;left:-9999px"><label for="contact-company">Company</label><input id="contact-company" name="company" type="text" autocomplete="off" tabindex="-1"></p><p><button type="submit">Send message</button></p></form></section><section><h2>Before you write</h2><p><strong>Account, data or deletion:</strong> most of it is self-service on your <a href="/app/account">account page</a> — change your email address, export your data, or delete your account there.</p><p><strong>Sign-in problems:</strong> sign-in links last one hour and can only be used once; request a new link from the <a href="/signin">sign-in page</a>.</p></section><section><h2>What Ottimo does</h2><p>The <a href="/methodology">methodology</a> explains how audits work, and the <a href="/terms">terms</a> and <a href="/privacy">privacy notice</a> cover accounts and data.</p></section>'
  }
}

const nav = '<header><a href="/" aria-label="Ottimo home"><strong>OTTIMO.</strong></a><nav aria-label="Primary"><a href="/services">Services</a><a href="/methodology">Methodology</a><a href="/pricing">Plans</a><a href="/contact">Contact</a></nav><a class="cta" href="/app/audits/new">Analyse your website</a></header>'
const footer = '<footer><strong>OTTIMO.</strong><p>Fast. Accessible. Clear. Useful.</p><p>Digital presence, made measurable.</p><nav aria-label="Footer"><a href="/services">Services</a><a href="/methodology">Methodology</a><a href="/pricing">Plans</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/contact">Contact</a></nav></footer>'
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

function stripSocialMeta(html) {
  return html
    .replace(/<link rel="canonical" href="[^"]*">/g, '')
    .replace(/<meta property="og:[^"]*" content="[^"]*"\/?>/g, '')
    .replace(/<meta name="twitter:[^"]*" content="[^"]*"\/?>/g, '')
}

function render(path, page) {
  const canonical = site.replace(/\/$/, '') + (path === '/' ? '/' : path)
  let html = stripSocialMeta(shell)
  html = html.replace(/<title>.*?<\/title>/, '<title>' + escapeHtml(page.title) + '</title>')
  html = html.replace(/<meta name="description" content="[^"]*"\/?>/, '<meta name="description" content="' + escapeHtml(page.description) + '">')
  html = html.replace(/<meta name="robots" content="[^"]*"\/?>/, '<meta name="robots" content="index,follow">')
  const ogImage = site.replace(/\/$/, '') + '/og-image.svg'
  const og = '<link rel="canonical" href="' + canonical + '"><meta property="og:title" content="' + escapeHtml(page.title) + '"><meta property="og:description" content="' + escapeHtml(page.description) + '"><meta property="og:type" content="website"><meta property="og:url" content="' + canonical + '"><meta property="og:image" content="' + ogImage + '"><meta property="og:image:type" content="image/svg+xml"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Ottimo — Audit your website. Know what to fix next."><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="' + ogImage + '">'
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

function renderNotFound() {
  const title = 'Page not found — Ottimo'
  const description = 'This page does not exist. The address may have changed, or the link may be mistyped.'
  const ogImage = site.replace(/\/$/, '') + '/og-image.svg'
  let html = stripSocialMeta(shell)
  html = html.replace(/<title>.*?<\/title>/, '<title>' + escapeHtml(title) + '</title>')
  html = html.replace(/<meta name="description" content="[^"]*"\/?>/, '<meta name="description" content="' + escapeHtml(description) + '">')
  html = html.replace(/<meta name="robots" content="[^"]*"\/?>/, '<meta name="robots" content="noindex,follow">')
  // Page-specific social metadata, with no canonical URL for a missing page.
  const og = '<meta property="og:title" content="' + escapeHtml(title) + '"><meta property="og:description" content="' + escapeHtml(description) + '"><meta property="og:type" content="website"><meta property="og:image" content="' + ogImage + '"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="' + ogImage + '">'
  html = html.replace('</head>', og + critical + '</head>')
  html = html.replace('<div id="root"></div>', '<div id="root"><div class="static-shell">' + nav + '<main id="main" tabindex="-1"><article><p class="eyebrow">Page not found</p><h1>This page doesn\'t exist.</h1><p>The address may have changed, or the link may be mistyped.</p><p><a class="cta" href="/">Back to the homepage</a></p><p><a href="/contact">Contact us</a> · <a href="/pricing">See plans</a> · <a href="/services">Services</a></p></article></main>' + footer + '</div></div>')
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