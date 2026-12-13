/**
 * Single source of truth for public-site copy (S5 shell/app unification).
 *
 * Both renderers import this module:
 * - the mounted React app (PublicPages, LegalPages, Layout, NotFoundPage)
 * - the static shell generator (scripts/generate-public-pages.mjs), which
 *   produces the HTML crawlers and no-JS visitors see.
 *
 * Copy lives here exactly once, so the shell and the app cannot drift.
 * Change wording here and both change together. Plan names, prices and
 * inclusions live here too: src/services/billing-plans.ts re-exports them
 * as PLANS, so the price a visitor sees in either renderer is the price
 * the checkout function charges.
 *
 * Rich text (legal pages) is arrays of segments: a plain string, or
 * { text, href } for a link, { strong } / { code } for inline emphasis.
 * Each renderer maps segments to its own markup and escapes as needed.
 */

export const publicContent = {
  chrome: {
    brand: 'OTTIMO',
    cta: { label: 'Start with your website', href: '/start' },
    primaryNav: [
      ['/how-it-works', 'How it works'],
      ['/local-setup', 'Local setup'],
      ['/pricing', 'Pricing'],
      ['/signin', 'Sign in'],
    ],
    footerLinks: [
      ['/how-it-works', 'How it works'],
      ['/local-setup', 'Local setup'],
      ['/pricing', 'Pricing'],
      ['/contact', 'Contact'],
      ['/terms', 'Terms'],
      ['/privacy', 'Privacy'],
    ],
    footerLines: [
      'Ottimo Performance Verification — for agencies.',
      'Performance, search, accessibility, AI readiness and technical quality — connected by evidence.',
    ],
  },

  coverage: [
    { title: 'Performance', body: 'Find the weight, rendering work and delay slowing your client\'s site — and which resources are responsible, where the evidence supports it.', status: 'Live audit' },
    { title: 'Search visibility', body: 'Check that your client\'s important pages can be discovered, understood and represented accurately by search systems.', status: 'Live audit' },
    { title: 'Accessibility', body: 'Identify barriers across keyboard use, structure, content and assistive technology — observations with evidence, not a compliance certificate.', status: 'Live audit' },
    { title: 'Technical quality', body: 'Surface the crawl, security, resource and implementation signals that can quietly undermine the site.', status: 'Live audit' },
    { title: 'AI readiness', body: 'Check whether what your client offers, and their policies, are stated clearly enough for AI systems to understand and cite accurately.', status: 'Live audit' },
  ],

  plannedCoverage: {
    title: 'Experience',
    label: 'Planned — not measured yet',
    body: 'Experience — navigation, content hierarchy, forms and the moments where visitors need to act — is part of the product direction. It is not measured in live audits yet, and it never contributes to a score. When it ships, it will be labelled like everything else: measured, inferred, or unavailable.',
  },

  pageCta: {
    eyebrow: 'Start with your website',
    heading: 'See what Ottimo can actually find.',
    body: 'Bring a client website, review the audit scope and decide what to investigate before anything runs.',
  },

  home: {
    metaTitle: 'Prove the work worked. Performance verification for agencies.',
    description: 'Ottimo Performance Verification is a done-for-you service for small agencies: baseline audits of client sites, prioritised fixes, and re-audit proof of what changed.',
    eyebrow: 'Ottimo Performance Verification — for agencies',
    headingLead: 'Prove the work worked.',
    headingEmphasis: 'For your clients, with evidence.',
    heroKicker: 'Live audits: performance · search · accessibility · AI readiness · technical quality',
    heroCopy: 'Ottimo is a done-for-you verification service for small agencies. We audit your client\'s site in a real browser, prioritise what to fix, then a re-audit after the work, within your audit allowance, can show the client what actually changed — performance, search, accessibility, AI readiness and technical quality, with measured, inferred and unavailable kept distinct.',
    secondaryCta: { label: 'See how it works →', href: '/how-it-works' },
    ethos: ['Baseline the site.', 'Prioritise the fixes.', 'You do the work.', 'Verify the change.'],
    preview: {
      eyebrow: 'Illustrative finding',
      status: 'Measured',
      domain: 'Performance · Home page',
      title: 'Largest content element loads late.',
      body: 'The main page content is waiting on a resource that can be reduced or deferred.',
      evidenceLabel: 'Evidence',
      evidenceValue: 'Observed resource',
      evidenceSupport: 'Support: page + resource timing',
      actionLabel: 'Next action',
      action: 'Inspect the blocking resource →',
      note: 'Findings are labelled as measured, inferred or unavailable. Unavailable is a valid result.',
      linkLabel: 'See how Ottimo explains findings →',
      linkHref: '/how-it-works#evidence',
    },
    trust: [
      { title: 'Evidence-led', body: 'Observed, inferred and unavailable stay distinct.' },
      { title: 'Client-ready', body: 'A report you can hand to your client, not a score you have to explain away.' },
      { title: 'Independent', body: 'Delivered by Ottimo, under Ottimo\'s name.' },
      { title: 'Verified, not assumed', body: 'Re-audit after the work and show what actually changed.' },
    ],
    education: {
      eyebrow: 'The problem with a single score',
      heading: 'Your client has seen a score. They still don\'t know what to fix.',
      body: 'Free tools give your client a number that disagrees with the next tool\'s number. Ottimo connects performance, search, accessibility, AI readiness and technical quality into one evidence base, so the conversation is about what to fix first — and, after the work, what changed.',
      steps: [
        { title: 'Baseline', body: 'Audit the client\'s site as it stands, and record what can actually be observed.' },
        { title: 'Prioritise', body: 'Connect evidence to impact and effort, so your developers work on the right thing first.' },
        { title: 'Verify', body: 'Re-audit after the work and report, finding by finding, what is verified, what remains, and what could not be confirmed.' },
      ],
    },
    method: {
      eyebrow: 'Baseline → Prioritise → Fix → Verify',
      heading: 'A verification loop, not another audit score.',
      body: 'You do the client work. Ottimo establishes the baseline, prioritises the findings, and verifies the result — so improvement is demonstrated to the client, not asserted.',
      steps: [
        { title: 'Baseline', body: 'Audit the client\'s site in a real browser and record the evidence.' },
        { title: 'Prioritise', body: 'Order the findings by impact, effort and confidence, with the evidence underneath.' },
        { title: 'Your fix', body: 'Your agency implements the work, in your own workflow.' },
        { title: 'Verify', body: 'Re-audit under comparable conditions and report what changed, finding by finding.' },
      ],
    },
    coverageSection: {
      eyebrow: 'What we verify',
      heading: 'Five lenses, measured on every audit.',
      body: 'Every verification audits your client\'s site across these five areas, in a real browser, with the evidence underneath each finding. If a lens cannot be measured on a page, the report says so — it never fills the gap with a number.',
    },
    output: {
      eyebrow: 'What you receive',
      heading: 'A report you can hand to your client — with the evidence underneath.',
      body: 'Written so the client gets a clear answer and your developers get the detail: what was observed, why it matters, what to do next, and how it will be checked.',
      items: [
        { title: 'Summary for the client', body: 'The most important observations first, including what is measured, inferred and unavailable.' },
        { title: 'Priority findings', body: 'Which issues deserve attention and why, in order.' },
        { title: 'Evidence', body: 'Pages, resources and signals behind each finding, where evidence is available.' },
        { title: 'Verification', body: 'After the work, a re-audit within your audit allowance can state what changed and what could not be confirmed.' },
      ],
    },
    principles: {
      eyebrow: 'The Ottimo standard',
      heading: 'We would rather say “unknown” than give you a made-up number.',
      items: [
        { title: 'Independent', body: 'Ottimo has nothing to sell your client but the evidence. The report is delivered under Ottimo\'s name.' },
        { title: 'Honest about limits', body: 'Coverage, unavailable evidence and unverified findings are stated in the report, not hidden.' },
        { title: 'Clear', body: 'Every important finding explains what happened, why it matters and what can be done.' },
        { title: 'Useful', body: 'Findings lead to work your agency can do, then to proof it worked.' },
      ],
    },
    faq: {
      eyebrow: 'Frequently asked',
      heading: 'Useful answers before you start.',
      items: [
        { question: 'Who is Ottimo for?', answer: 'Small agencies with clients of their own — including Shopify agencies. Ottimo verifies your clients\' sites; you keep the client relationship and do the implementation work.' },
        { question: 'Does Ottimo need access to my client\'s website?', answer: 'The audit is designed around publicly accessible website evidence, so no admin access is needed to establish a baseline. Ottimo should only request additional access when a later step genuinely requires it.' },
        { question: 'Will Ottimo give me a single website score?', answer: 'The primary experience is evidence and prioritisation, not an opaque score. Where a score is useful, its methodology and evidence should be explainable.' },
        { question: 'Can an audit prove my rankings or conversions will improve?', answer: 'No. Technical observations can identify conditions worth addressing, but they do not by themselves prove future rankings, traffic, conversions or revenue.' },
        { question: 'What happens when Ottimo cannot measure something?', answer: 'It should say so. Unavailable evidence is a valid result and is preferable to presenting an invented number as fact.' },
        { question: 'Is monitoring automated?', answer: 'Not yet. Where monitoring is included (Partner), regular re-audits and checks are done by a person, hands-on, because scheduled audits are not built yet. We would rather say that plainly than sell a scheduler we do not have.' },
      ],
    },
  },

  howItWorks: {
    eyebrow: 'Ottimo Performance Verification',
    metaTitle: 'How it works',
    heading: 'Independent verification for your clients\' sites.',
    intro: 'A regular, done-for-you service for small agencies: we baseline your client\'s site, prioritise the fixes, and support verifying the result after your work, within your audit allowance. Live audits measure performance, search visibility, accessibility, AI readiness and technical quality; experience is planned and is not included in live results yet.',
    coverageSection: {
      eyebrow: 'What we verify',
      heading: 'Five lenses, measured on every audit.',
      body: 'The same five lenses on every client site, so baselines and re-audits are comparable — performance, search visibility, accessibility, technical quality and AI readiness, each finding with its evidence underneath.',
    },
    flow: {
      eyebrow: 'How verification works',
      heading: 'Baseline, prioritise, fix, verify.',
      steps: [
        { title: 'Baseline', body: 'Audit the client\'s site in a real browser and record the evidence.' },
        { title: 'Prioritise', body: 'Order the findings by impact, effort and confidence, with the evidence underneath.' },
        { title: 'Your fix', body: 'Your agency implements the work, in your own workflow.' },
        { title: 'Verify', body: 'Re-audit under comparable conditions and report what changed, finding by finding.' },
      ],
    },
    output: {
      eyebrow: 'What you receive',
      heading: 'A report that gives your client the answer and your developers the evidence.',
      body: 'Ottimo starts with a clear summary for the client, then lets your developers move into findings, evidence, affected pages, technical context and verification.',
      items: ['Summary for the client', 'Priority findings', 'Evidence and confidence', 'Verification after the work'],
    },
  },

  evidenceModel: {
    eyebrow: 'The evidence model',
    metaTitle: 'How it works',
    heading: 'Measure first. Explain clearly. Improve progressively.',
    intro: 'Ottimo follows an evidence loop: discover what exists, understand what matters, prioritise the useful next action and verify what changed. That loop is what an agency is buying: proof, not a score.',
    evidence: {
      eyebrow: 'The evidence model',
      heading: 'Ottimo tells you what it knows — and what it does not.',
      body: 'A trustworthy audit does not fill every empty space with a number. Evidence has a state, and the state stays visible.',
      items: [
        { label: 'Measured', title: 'Directly observed.', body: 'The audit collected or calculated evidence that supports the statement.' },
        { label: 'Inferred', title: 'Derived from evidence.', body: 'The conclusion is useful, but Ottimo makes clear that it is an interpretation rather than a direct measurement.' },
        { label: 'Unavailable', title: 'Not safely observable.', body: 'The evidence could not be obtained or retained, so Ottimo does not pretend that absence is a zero.' },
      ],
    },
    loop: {
      eyebrow: 'The improvement loop',
      heading: 'Every finding should lead somewhere.',
      steps: [
        { title: 'Discover', body: 'Capture what exists and what can actually be observed.' },
        { title: 'Understand', body: 'Explain why a finding matters and trace it back to its evidence.' },
        { title: 'Prioritise', body: 'Choose the next useful action using impact, effort, dependencies and confidence.' },
        { title: 'Verify', body: 'Re-audit under comparable conditions and report what changed, finding by finding.' },
      ],
    },
    finding: {
      eyebrow: 'A useful finding',
      heading: 'What should an Ottimo conclusion contain?',
      items: [
        { title: 'What was observed?', body: 'State the concrete signal rather than starting with a recommendation.' },
        { title: 'Why does it matter?', body: 'Explain the relevance without claiming an outcome the evidence cannot prove.' },
        { title: 'What should happen next?', body: 'Turn the supported finding into a practical investigation or implementation step.' },
        { title: 'How can it be verified?', body: 'Define the evidence that should change when the work is complete.' },
      ],
    },
    trust: {
      eyebrow: 'The Ottimo standard',
      heading: 'We would rather say “unknown” than give you a made-up number.',
      body: 'That principle applies to measurements, rankings, traffic, conversions, user behaviour and any other conclusion the audit cannot support.',
    },
  },

  localSetup: {
    eyebrow: 'Local setup',
    metaTitle: 'Run Ottimo locally',
    description: 'Clone Ottimo, run it on your own machine, and audit your live website with your computer\'s full memory. No hosted 1 GB ceiling, no production credentials, sign-in mail caught locally.',
    heading: 'Audit your live site from your own machine.',
    intro: 'The hosted Ottimo runs under a 1 GB memory limit, and heavy pages can fail there. Run Ottimo locally instead and the audit uses your computer\'s full memory: same engine, same report, pointed at your live website. This page takes you from clone to a finished audit of a real site.',
    sections: [
      { heading: 'Why run it locally?', paragraphs: [
        'Hosted audits run in a serverless function capped at 1024 MB of memory, and that cap cannot be raised on the current plan. Most sites audit fine under it. Heavy ones do not: the browser runs out of memory, retries die the same way, and the report says plainly that pages could not be measured.',
        'A local audit has no such ceiling. It runs stock Chromium on your machine, through the same server path and the same five lenses — performance, search visibility, accessibility, technical quality and AI readiness — so a site that cannot be measured hosted can still be audited, evidenced and verified. Experience is planned and is not measured yet, locally or hosted.',
        'Local Ottimo is a tool you point at a live website; it is not a different product, and running it locally does not change what the hosted service can measure.',
      ] },
      { heading: 'What you need', list: [
        'Git, to clone the repositories. They are public; no token is needed.',
        'Node 24 (>=24 <25) with npm. Node 26 currently runs locally but prints an EBADENGINE warning; use 24 for reproducible builds, as CI and the hosted build do.',
        'Docker, running. The local database, sign-in and mail catcher run as containers. On Windows, start Docker Desktop first.',
        'A few gigabytes of disk and some patience for the first start: the first local stack start downloads container images and can take 15–20 minutes. After that it starts in moments.',
        'You do not need a Supabase account, a Netlify account, or any production credential. Everything below runs on your machine, and sign-in mail never leaves it.',
      ] },
      { heading: '1. Clone the repositories', paragraphs: [
        'Ottimo is split into public repositories that expect a specific layout: the app, and a sibling folder holding the backend and shared packages. Clone them exactly like this and the relative paths resolve on their own. The backend checkout is then pinned to the commit the app expects, so a fresh clone cannot drift ahead of it.',
      ], code: 'mkdir ottimo-local\ncd ottimo-local\ngit clone https://github.com/ottimosite/ottimo.git\nmkdir ottimo-split\ncd ottimo-split\ngit clone https://github.com/ottimosite/api.git\ngit clone https://github.com/ottimosite/contracts.git\ngit clone https://github.com/ottimosite/engine.git\ngit clone https://github.com/ottimosite/components.git\ncd api\ngit checkout $(cat ../../ottimo/api-rev.txt)\ncd ../..' },
      { heading: '2. Install and build the shared packages', paragraphs: [
        'The app consumes the shared packages as local files, so build them once, in dependency order, then install the backend and the app. The last command installs the Chromium browser the audits run in; it is a one-time download.',
      ], code: 'cd ottimo-split/contracts\nnpm install\nnpm run build\n\ncd ../engine\nnpm install\nnpm run build\n\ncd ../components\nnpm install\nnpm run build\n\ncd ../api\nnpm install\n\ncd ../../ottimo\nnpm install\nnpx playwright install chromium' },
      { heading: '3. Start the local stack and write local settings', paragraphs: [
        'Still in the ottimo folder, start the full local stack — database, sign-in, API, mail catcher and admin studio. Start the full stack: starting only the database (db start) leaves sign-in and mail out, and the next step cannot read what it needs.',
        'setup:local then writes a local .env file from that stack: local addresses, local keys, and a generated secret for the audit worker. It only ever writes localhost values and refuses anything else, so it cannot point your copy at the hosted service.',
        'Two rules, stated whole: never put production credentials in .env, and never commit .env. Local development uses the local stack\'s values only. The file is ignored by Git; keep it that way.',
      ], code: 'npm run supabase -- start\nnpm run setup:local' },
      { heading: '4. Run Ottimo', paragraphs: [
        'Open http://127.0.0.1:5173 — your local Ottimo, with its backend functions running beside it. Sign-in mail (Mailpit) is at http://127.0.0.1:54324, database studio at http://127.0.0.1:54323, local API at http://127.0.0.1:54321, and the database itself at 127.0.0.1:54322 (Postgres, not a web page).',
        'Leave the terminal running while you audit. Local audits run inside that process, so stopping it, or letting the laptop sleep, stops an audit in flight. Closing the browser tab is fine; the audit stays listed when you come back.',
      ], code: 'npm run dev' },
      { heading: '5. Create your local account', list: [
        'Open http://127.0.0.1:5173/start and enter your website and your email address.',
        'Open Mailpit at http://127.0.0.1:54324. The verification email is there — local mail is caught on your machine, so there is no inbox or spam folder to check.',
        'Follow the link in that email, then press Sign me in on the confirmation page.',
        'You land on your dashboard, with a workspace in your local database. The email address only ever exists there; nothing is sent anywhere.',
      ] },
      { heading: '6. Audit your live site', paragraphs: [
        'From the dashboard, add the live website you want to audit — your own, or a client\'s you are allowed to audit — and start the audit. Ottimo opens the site in a real browser on your machine, measures up to 10 pages one at a time, and builds the same report the hosted service builds. It is lab data from your machine, not real-user field data, and the report says so.',
        'Because the audit runs with your computer\'s full memory, heavy pages that fail under the hosted 1 GB ceiling complete here. Fix something on the live site, re-audit, and the report shows what actually changed — a finding is only marked verified when the re-audit proves it.',
      ] },
      { heading: 'Stopping and starting again', paragraphs: [
        'Stop the app with Ctrl+C in its terminal, and the local stack with the command below. Next time, from the ottimo folder: npm run supabase -- start, then npm run dev. Your local workspace and audits are still there. The local database is disposable by design — npm run supabase -- db reset rebuilds it from scratch and destroys local data, so use it deliberately.',
      ], code: 'npm run supabase -- stop' },
      { heading: 'Troubleshooting', list: [
        'Node version warning (EBADENGINE): you are not on Node 24. Switch to Node 24 and reinstall.',
        'The stack will not start: Docker is not running, or is paused. Start Docker Desktop, wait for it to be ready, then run npm run supabase -- start again.',
        '"Authentication is not configured", or sign-in errors: the local stack is not running, or setup:local has not written .env yet. Start the stack, run npm run setup:local, restart npm run dev.',
        'No verification email: check Mailpit at http://127.0.0.1:54324. If Mailpit is empty, rerun npm run setup:local and restart.',
        'A port is already in use: an earlier npm run dev is still running. Stop it first; do not run two copies at once.',
        'A heavy site still struggles: local removes the hosted memory ceiling, not physics. If pages cannot be measured, the report says which ones and why, rather than guessing.',
      ] },
      { heading: 'Prefer not to run it yourself?', paragraphs: [
        'You do not have to. The hosted Ottimo audits most sites without any of this, and the verification service is done for you: we baseline your client\'s site, prioritise the fixes, and verify the result after your work. Run it locally when a site is too heavy for the hosted ceiling, or when you want the engine on your own machine. Either way, it is the same evidence.',
      ] },
    ],
  },

  pricing: {
    eyebrow: 'Pricing',
    metaTitle: 'Pricing',
    heading: 'Start free. Bring a client site for a human-led audit.',
    intro: 'The free hosted experience lets you explore one site, up to three pages per audit. Paid services add a VPS-hosted audit engine, evidence gathering, and human-agent review and UI/UX testing.',
    section: {
      eyebrow: 'How to start',
      heading: 'Evidence first, with a person reviewing the result.',
      body: 'The £200 pilot is a one-time service for one website. The £500 monthly service covers up to three sites. Both include human-agent UI and UX testing. Code fixes are delivered as a reviewed patch or pull request for your approval.',
    },
    expectations: {
      eyebrow: 'Whatever the stage',
      heading: 'The evidence model does not change.',
      items: [
        'Observed evidence stays distinguishable from inference.',
        'Unavailable evidence stays unavailable.',
        'Recommendations remain connected to findings.',
        'Improvement is verified rather than assumed.',
      ],
    },
    status: {
      eyebrow: 'Human-led service',
      heading: 'A human agent reviews every paid report.',
      body: 'Paid audit requests will be processed by the Ottimo audit engine on a dedicated machine, then reviewed by a human agent. For areas requiring authentication, the human agent coordinates access directly with the customer. Ongoing work may include AI agent support as those capabilities become available; AI-assisted delivery is not currently offered.',
    },
  },

  plans: [
    {
      id: 'free',
      name: 'Free',
      priceUsdMonthly: 0,
      priceGbp: 0,
      billingLabel: 'Free',
      tagline: 'Explore the hosted demo experience.',
      inclusions: [
        '1 website at a time; remove it to add another',
        'Up to 3 pages per audit',
        'Open access with capacity subject to current Netlify RAM',
      ],
    },
    {
      id: 'improve',
      name: 'Audit pilot',
      priceUsdMonthly: 0,
      priceGbp: 200,
      billingLabel: '£200 one-time',
      tagline: 'One website, audited and reviewed.',
      inclusions: [
        'One website, processed on the VPS-hosted Ottimo audit engine',
        'Up to 9 pages in the audit run',
        'Report typically delivered within a few hours',
        'Evidence-based report reviewed by a human agent',
        'Human-agent UI and UX testing',
        'Evidence-based code improvements delivered as a reviewed patch or PR within a week',
      ],
    },
    {
      id: 'partner',
      name: 'Ongoing service',
      priceUsdMonthly: 0,
      priceGbp: 500,
      billingLabel: '£500 per month',
      tagline: 'Ongoing improvement across up to three sites.',
      inclusions: [
        'Up to 3 websites',
        'Up to 9 pages per paid audit',
        'Ongoing human-led analysis and improvement work',
        'Scope and cadence agreed directly with the customer',
        'Human-agent UI and UX testing in paid reports',
        'Fixing and refactoring delivered as reviewed patches or PRs for your approval',
      ],
    },
  ],

  legal: {
    lastUpdated: '8 December 2026',
    terms: {
      eyebrow: 'Terms of service',
      metaTitle: 'Terms of service',
      description: 'The terms for using Ottimo: accounts, acceptable use, what audits do and do not promise, and how to end your account.',
      heading: 'The terms for using Ottimo.',
      intro: 'Plain-language terms for the audit service. If anything here conflicts with what the product actually does, the product is right and these terms need fixing — tell us.',
      sections: [
        { title: '1. What Ottimo is', paragraphs: [
          ['Ottimo is a website audit service. You give it a publicly accessible website, it measures performance, search visibility, accessibility, AI readiness and technical quality in a live audit, and it explains what it found, with the evidence underneath.'],
          ['Experience is part of the product direction but is not included in live audit results yet.'],
        ] },
        { title: '2. Your account', paragraphs: [
          ['You sign in with your email address. There is no password: we send a sign-in link to your address, and that link signs you in. Keep access to that address — anyone who can read its email can sign in as you.'],
          ['You are responsible for what happens on your account. If you think someone else has access to it, change your email address from your ', { text: 'account page', href: '/app/account' }, ' or ', { text: 'contact support', href: '/contact' }, '.'],
        ] },
        { title: '3. Using Ottimo', paragraphs: [
          ['Only audit websites you have the right to audit. Do not use Ottimo to attack, probe or harm other systems, or to collect information about people without a lawful reason.'],
          ['Ottimo analyses publicly accessible website evidence. Do not submit credentials, private URLs or anything you do not have the right to share.'],
        ] },
        { title: '4. What audits do and do not promise', paragraphs: [
          ['An audit is a measurement, not a guarantee. It can identify conditions worth addressing, but it does not promise that rankings, traffic, conversions or revenue will improve.'],
          ['Findings are evidence and explanation, not professional, legal or accessibility-compliance advice. Where a measurement cannot be made, Ottimo says so instead of inventing a number.'],
        ] },
        { title: '5. Availability and changes', paragraphs: [
          ['Ottimo is in active development. Features may change, and the service may be unavailable at times without notice. The paid audit pilot costs £200 once. Ongoing service costs £500 per month for up to three websites, as listed on the ', { text: 'Pricing page', href: '/pricing' }, '. You can cancel monthly service from your ', { text: 'account page', href: '/app/account' }, ', and service stays active until the end of the current billing period.'],
          ['These terms may change. When they do, this page is updated with a new date, and continued use of Ottimo after a change means you accept the updated terms.'],
        ] },
        { title: '6. Your data', paragraphs: [
          ['What we collect and why is described in the ', { text: 'Privacy notice', href: '/privacy' }, '. You can export your data and delete your account at any time from your ', { text: 'account page', href: '/app/account' }, '.'],
        ] },
        { title: '7. Ending your account', paragraphs: [
          ['You can delete your account from your ', { text: 'account page', href: '/app/account' }, '. Deletion removes your account, your workspace, its websites and its audits, and it cannot be undone — export your data first if you want to keep it.'],
        ] },
        { title: '8. Contact', paragraphs: [
          ['Questions about these terms: see the ', { text: 'contact page', href: '/contact' }, '.'],
        ] },
      ],
    },
    privacy: {
      eyebrow: 'Privacy notice',
      metaTitle: 'Privacy notice',
      description: 'What Ottimo collects, why, where it is stored, how long it is kept, and how to export or delete it.',
      heading: 'What we collect, and why.',
      intro: 'Ottimo collects the minimum it needs to sign you in and audit your websites. It does not track you, sell your data, or show advertising.',
      sections: [
        { title: 'What we collect', paragraphs: [
          [{ strong: 'Your email address' }, ' — to create your account, send sign-in links, and confirm an email change.'],
          [{ strong: 'Contact messages' }, ' — if you write to us through the contact form: your name if you give one, your email address, and your message.'],
          [{ strong: 'Website addresses you submit' }, ' — the sites you ask Ottimo to audit.'],
          [{ strong: 'Audit results' }, ' — the pages, resources, timings and findings the audit observes, and the actions you plan from them.'],
          [{ strong: 'Workspace and account records' }, ' — the workspace your websites and audits belong to, and your account role.'],
          [{ strong: 'What we do not collect:' }, ' no analytics, no tracking cookies, no advertising identifiers, and no information about how you use other websites.'],
        ] },
        { title: 'Why we collect it', paragraphs: [
          ['Only to run the service: to sign you in, to audit the websites you submit, and to keep your workspace and its history available to you. We do not use your data for advertising, and we do not sell it.'],
        ] },
        { title: 'Where it is stored', paragraphs: [
          ['Your account and audit data is stored with Supabase in the EU (eu-west-1). The site itself is hosted on Netlify. Those providers process your data only to run Ottimo; they do not receive it for any other purpose.'],
        ] },
        { title: 'Cookies', paragraphs: [
          ['Ottimo uses one cookie: ', { code: 'ottimo_auth' }, ', an HttpOnly session cookie that keeps you signed in. It is not used for tracking, and there are no marketing cookies.'],
        ] },
        { title: 'How long we keep it', paragraphs: [
          ['Until you delete your account. Deleting your account removes your workspace, its websites, its audits and the account itself. There is no separate retention period after deletion.'],
          ['Contact messages are kept only as long as needed to answer them, and deleted on request — write to us through the contact form to ask.'],
        ] },
        { title: 'Your choices', paragraphs: [
          ['Export your data or delete your account at any time from your ', { text: 'account page', href: '/app/account' }, '. For anything else — a question about your data, or a correction — ', { text: 'contact support', href: '/contact' }, '.'],
        ] },
      ],
    },
    contact: {
      eyebrow: 'Contact',
      metaTitle: 'Contact',
      description: 'How to get help with Ottimo: send us a message, or use the self-service account page.',
      heading: 'Get help.',
      intro: 'Tell us what happened and we will get back to you at the address you give.',
      form: {
        sectionTitle: 'Send us a message',
        nameLabel: 'Your name',
        namePlaceholder: 'Ada Lovelace',
        emailLabel: 'Your email address',
        emailPlaceholder: 'you@example.com',
        messageLabel: 'What happened',
        messagePlaceholder: 'Tell us what happened, and — if it is about an audit — the website address involved.',
        button: 'Send message',
        sending: 'Sending…',
        sent: 'Thanks — your message is with us. We will get back to you at the address you gave.',
        sentNote: ['Most account tasks are self-service on your ', { text: 'account page', href: '/app/account' }, ' — change your email address, export your data, or delete your account there.'],
      },
      sections: [
        { title: 'Before you write', paragraphs: [
          [{ strong: 'Account, data or deletion:' }, ' most of it is self-service on your ', { text: 'account page', href: '/app/account' }, ' — change your email address, export your data, or delete your account there.'],
          [{ strong: 'Sign-in problems:' }, ' sign-in links last one hour and can only be used once; request a new link from the ', { text: 'sign-in page', href: '/signin' }, '.'],
        ] },
        { title: 'What Ottimo does', paragraphs: [
          ['', { text: 'How it works', href: '/how-it-works' }, ' explains how audits work, and the ', { text: 'terms', href: '/terms' }, ' and ', { text: 'privacy notice', href: '/privacy' }, ' cover accounts and data.'],
        ] },
      ],
    },
  },

  notFound: {
    eyebrow: 'Page not found',
    metaTitle: 'Page not found',
    description: 'This page does not exist. The address may have changed, or the link may be mistyped.',
    heading: "This page doesn't exist.",
    cardEyebrow: 'Nothing here',
    cardHeading: "We couldn't find that page.",
    cardBody: 'Try the homepage, look at the plans, or contact us if you need help finding something.',
    links: [
      { href: '/', label: 'Back to the homepage' },
      { href: '/contact', label: 'Contact us' },
      { href: '/pricing', label: 'See pricing' },
    ],
  },
}
