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
    cta: { label: 'Analyse your website', href: '/#start' },
    primaryNav: [
      ['/services', 'Services'],
      ['/methodology', 'Methodology'],
      ['/pricing', 'Plans'],
      ['/contact', 'Contact'],
      ['/signin', 'Sign in'],
    ],
    footerLinks: [
      ['/services', 'Services'],
      ['/methodology', 'Methodology'],
      ['/pricing', 'Plans'],
      ['/terms', 'Terms'],
      ['/privacy', 'Privacy'],
      ['/contact', 'Contact'],
    ],
    footerLines: [
      'Fast. Accessible. Clear. Useful.',
      'Performance, search, accessibility, AI readiness and technical quality — connected by evidence.',
    ],
  },

  coverage: [
    { title: 'Performance', body: 'Find the weight, rendering work and delay that keep people from the useful part of the page.', status: 'Live audit' },
    { title: 'Search visibility', body: 'Make important pages easier for search systems to discover, understand and represent.', status: 'Live audit' },
    { title: 'Accessibility', body: 'Identify barriers across keyboard use, structure, content and assistive technology.', status: 'Live audit' },
    { title: 'Experience', body: 'Find friction in navigation, content hierarchy, forms and the moments where visitors need to act.', status: 'Planned for live audit' },
    { title: 'Technical quality', body: 'Surface crawl, security, resource and implementation signals that can undermine the experience.', status: 'Live audit' },
    { title: 'AI readiness', body: 'Turn useful facts, services and policies into clearer structured knowledge for emerging interfaces.', status: 'Live audit' },
  ],

  pageCta: {
    eyebrow: 'Start with your website',
    heading: 'See what Ottimo can actually find.',
    body: 'Enter a public website, review the audit scope and decide what to investigate before anything runs.',
  },

  home: {
    metaTitle: 'Make your website work better. Know what to fix next.',
    description: 'Ottimo live audits measure performance, search visibility, accessibility, AI readiness and technical quality. Usability is planned for live measurement.',
    eyebrow: 'Website intelligence & optimisation',
    headingLead: 'Make your website work better.',
    headingEmphasis: 'Know what to fix next.',
    heroKicker: 'Live audits: performance · search · accessibility · AI readiness · technical quality',
    heroCopy: 'Ottimo measures performance, search, accessibility, AI readiness and technical quality in live audits. Experience remains part of the product direction while its live evidence collector is developed.',
    secondaryCta: { label: 'See how it works →', href: '#method' },
    ethos: ['Find the problems.', 'Understand the impact.', 'Fix what matters.', 'Verify the change.'],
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
      linkHref: '/methodology',
    },
    trust: [
      { title: 'Evidence-led', body: 'Observed, inferred and unavailable stay distinct.' },
      { title: 'Decision-first', body: 'Findings become prioritised work, not dashboard noise.' },
      { title: 'Shared evidence', body: 'Business context and technical detail share the same evidence.' },
      { title: 'Progressive', body: 'Re-audit, compare and verify what actually changed.' },
    ],
    education: {
      eyebrow: 'The problem with isolated signals',
      heading: 'Your website is one system, even when the signals are not.',
      body: 'Performance, search, accessibility and usability overlap. Ottimo connects those signals so you can see what is happening, understand why it matters and work on the right thing next.',
      steps: [
        { title: 'Discover', body: 'Map the website and record what can actually be observed.' },
        { title: 'Decide', body: 'Connect evidence to impact, effort and the next useful action.' },
        { title: 'Verify', body: 'Re-audit, compare and retain the history of improvement.' },
      ],
    },
    method: {
      eyebrow: 'Measure → Understand → Improve → Prove',
      heading: 'Turn website evidence into verified improvement.',
      body: 'Ottimo is built around a repeatable loop: measure what can be observed, explain what it means, improve what matters and prove what changed.',
      steps: [
        { title: 'Discover', body: 'Map pages, resources, structure and supported technical signals.' },
        { title: 'Understand', body: 'Trace important conclusions back to the evidence that supports them.' },
        { title: 'Prioritise', body: 'Turn findings into actions with impact, effort and dependency context.' },
        { title: 'Verify', body: 'Compare later audits so improvement is measurable rather than assumed.' },
      ],
    },
    coverageSection: {
      eyebrow: 'What Ottimo covers',
      heading: 'Five live audit lenses. One planned domain.',
      body: 'Live results currently cover performance, search visibility, accessibility, AI readiness and technical quality. Experience/usability is planned for live measurement.',
    },
    output: {
      eyebrow: 'What you receive',
      heading: 'A report you can understand — with the evidence underneath.',
      body: 'Ottimo is designed to give decision-makers a clear starting point without hiding the technical detail that developers need.',
      items: [
        { title: 'Executive summary', body: 'See the most important observations first, including what is measured, inferred and unavailable.' },
        { title: 'Priority findings', body: 'Understand which issues deserve attention and why, instead of working through an undifferentiated list.' },
        { title: 'Evidence', body: 'Trace findings back to the pages, resources or signals that support them where evidence is available.' },
        { title: 'Next actions', body: 'Turn supported findings into practical work and define how an improvement can be checked later.' },
      ],
    },
    principles: {
      eyebrow: 'The Ottimo standard',
      heading: 'We would rather say “unknown” than give you a made-up number.',
      items: [
        { title: 'Fast', body: 'The product itself should respect your time, with focused interfaces and lightweight delivery.' },
        { title: 'Accessible', body: 'Accessibility is part of the engineering, not a final checkbox.' },
        { title: 'Clear', body: 'Every important finding should explain what happened, why it matters and what can be done.' },
        { title: 'Useful', body: 'Audit output should lead to action, verification and learning.' },
      ],
    },
    faq: {
      eyebrow: 'Frequently asked',
      heading: 'Useful answers before you start.',
      items: [
        { question: 'Does Ottimo need access to my website?', answer: 'The initial audit is designed around publicly accessible website evidence. Ottimo should only request additional access when a later capability genuinely requires it.' },
        { question: 'Will Ottimo give me a single website score?', answer: 'The primary experience is evidence and prioritisation, not an opaque score. Where a score is useful, its methodology and evidence should be explainable.' },
        { question: 'Can an audit prove my rankings or conversions will improve?', answer: 'No. Technical observations can identify conditions worth addressing, but they do not by themselves prove future rankings, traffic, conversions or revenue.' },
        { question: 'What happens when Ottimo cannot measure something?', answer: 'It should say so. Unavailable evidence is a valid result and is preferable to presenting an invented number as fact.' },
        { question: 'Who is the audit for?', answer: 'The summary is designed for decision-makers and website owners, while the underlying evidence and technical detail are intended to help developers and specialists act on the findings.' },
      ],
    },
    lead: {
      eyebrow: 'Start with your website',
      heading: 'Analyse your website.',
      body: 'Enter your website address and start the audit setup. You can review the scope before anything runs.',
      label: 'Website URL',
      placeholder: 'yourbusiness.co.uk',
      button: 'Analyse your website',
      small: 'Start with the website. Review the scope before running anything. Evidence that cannot be supported stays unavailable.',
    },
  },

  services: {
    eyebrow: 'Services',
    metaTitle: 'Services',
    heading: 'One website. One improvement system.',
    intro: 'Live audits currently measure performance, search visibility, accessibility, AI readiness and technical quality. Experience is in the product roadmap but is not included in live results yet.',
    coverageSection: {
      eyebrow: 'What Ottimo examines',
      heading: 'Five live audit lenses. One planned domain.',
      body: 'Current live audit results measure performance, search visibility, accessibility, AI readiness and technical quality. Experience/usability is in product development and is not yet included in live results.',
    },
    flow: {
      eyebrow: 'From signal to decision',
      heading: 'Find the problem. Explain it. Decide what happens next.',
      steps: [
        { title: 'Discover', body: 'Map pages, resources, structure and the technical signals Ottimo can actually observe.' },
        { title: 'Understand', body: 'Connect findings to evidence, affected scope, impact and implementation context.' },
        { title: 'Prioritise', body: 'Turn supported findings into an ordered set of useful actions rather than an undifferentiated list.' },
        { title: 'Verify', body: 'Compare later audits so improvement is measured rather than assumed.' },
      ],
    },
    output: {
      eyebrow: 'The output',
      heading: 'A report that gives the decision-maker the answer and the developer the evidence.',
      body: 'Ottimo starts with a clear summary, then lets people move progressively into findings, evidence, affected pages, technical context and verification.',
      items: ['Executive summary', 'Priority findings', 'Evidence and confidence', 'Next actions and verification'],
    },
  },

  methodology: {
    eyebrow: 'Methodology',
    metaTitle: 'Methodology',
    heading: 'Measure first. Explain clearly. Improve progressively.',
    intro: 'Ottimo follows an evidence loop: discover what exists, understand what matters, prioritise the useful next action and verify what changed.',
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
        { title: 'Verify', body: 'Re-audit and compare so a claimed improvement can be checked.' },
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

  pricing: {
    eyebrow: 'Plans',
    metaTitle: 'Plans',
    heading: 'Start with evidence. Scale when the work demands it.',
    intro: 'Ottimo is designed for progressive adoption: understand the current state first, then add hands-on expert help when you need it.',
    section: {
      eyebrow: 'Progressive adoption',
      heading: 'Start with understanding. Add expert help when you need it.',
      body: 'Prices in US dollars. If you’re in the UK, you’ll pay the equivalent in pounds. Improve and Partner include hands-on expert work — diagnosis, testing and a prioritised action plan — not just the audit.',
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
      eyebrow: 'Current product status',
      heading: 'The audit experience comes first.',
      body: 'Ottimo is currently focused on making the public audit experience and evidence model useful. Monitoring on Partner is hands-on for now — regular re-audits and checks by a person, not a scheduler — because scheduled audits are not built yet.',
    },
  },

  plans: [
    {
      id: 'free',
      name: 'Explore',
      priceUsdMonthly: 0,
      tagline: 'Understand the current state.',
      inclusions: [
        '1 website',
        '10 audits a month',
        'Up to 10 pages per audit',
        'Self-serve audits with the full evidence report',
      ],
    },
    {
      id: 'improve',
      name: 'Improve',
      priceUsdMonthly: 199,
      tagline: 'Turn findings into repeatable work.',
      inclusions: [
        '1 website',
        '10 audits a month',
        'Up to 10 pages per audit',
        'Hands-on expert action plan — diagnosis and testing, then the prioritised fixes to make',
      ],
    },
    {
      id: 'partner',
      name: 'Partner',
      priceUsdMonthly: 299,
      tagline: 'Make optimisation an operating rhythm.',
      inclusions: [
        'Up to 3 websites',
        '10 audits a month, shared across your websites',
        'Up to 10 pages per audit',
        'Hands-on expert action plans for each website',
        'Monitoring, hands-on — regular re-audits and checks by a person across your websites, not by a scheduler',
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
          ['Ottimo is in active development. Features may change, and the service may be unavailable at times without notice. Paid plans are monthly subscriptions: Improve at $199 per month and Partner at $299 per month, listed on the ', { text: 'Plans page', href: '/pricing' }, '. Prices are in US dollars; if you are in the UK, you pay the equivalent in pounds. You can cancel from your ', { text: 'account page', href: '/app/account' }, ', and your plan stays active until the end of the current billing period, then returns to the free plan.'],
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
          ['The ', { text: 'methodology', href: '/methodology' }, ' explains how audits work, and the ', { text: 'terms', href: '/terms' }, ' and ', { text: 'privacy notice', href: '/privacy' }, ' cover accounts and data.'],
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
      { href: '/pricing', label: 'See plans' },
    ],
  },
}
