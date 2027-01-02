/* ============================================================
   KIRA RESEARCH — nav.js
   Injects shared nav + footer into every page.
   Detects current locale and page, marks active links, builds
   locale-aware hrefs. Designed to work standalone, but plays well
   with i18n.js (which swaps text via data-i18n).
   ============================================================ */

(function () {
  // ── Subdomain detection (Phase O.11) ───────────────────────
  // The main site nav points at content paths like /en/insights that
  // ONLY exist on the main domain. When this same nav.js runs on the
  // studio.* subdomain, the relative paths resolve against the studio
  // host and 404 (Studio's vercel.json host-rewrite only serves /studio/*).
  //
  // Fix: detect host. On Studio, emit absolute URLs prefixed with
  // MAIN_ORIGIN so every nav/footer link lands on the right host.
  // Logo + Studio link itself stay subdomain-aware via separate code
  // paths.
  const MAIN_ORIGIN  = 'https://kiraresearch.com';
  const isStudioHost = /^studio\./i.test(window.location.hostname);
  const HOST_PREFIX  = isStudioHost ? MAIN_ORIGIN : '';

  // ── Locale detection ───────────────────────────────────────
  // Pathname format: /<locale>/<page>...
  // Falls back to 'en' if no locale segment.
  //
  // Studio is English-only and its paths (`/library`, `/jobs`, etc.)
  // don't have a locale segment — treat the locale as 'en' and force
  // an empty subPath so locale-switcher links route to the main-domain
  // locale ROOT, not to a non-existent /{locale}/jobs path.
  const SUPPORTED_LOCALES = ['en', 'ja', 'ko', 'zh', 'tw'];
  // Names in the language menu (each locale named in its own script).
  const LOCALE_LABELS = { en: 'English', ja: '日本語', ko: '한국어', zh: '简体中文', tw: '繁體中文' };
  // BCP-47 tags for hreflang. Chinese is Simplified-only → 'zh-Hans'.
  const HREFLANG = { en: 'en', ja: 'ja', ko: 'ko', zh: 'zh-Hans', tw: 'zh-Hant' };
  const pathParts = window.location.pathname.split('/').filter(Boolean);
  const locale = isStudioHost
    ? 'en'
    : (SUPPORTED_LOCALES.includes(pathParts[0]) ? pathParts[0] : 'en');

  // Remaining path after the locale (e.g. ['library'] or ['reports', 'foo'])
  const subPath = isStudioHost
    ? []
    : (SUPPORTED_LOCALES.includes(pathParts[0]) ? pathParts.slice(1) : pathParts);

  // ── Page detection (for active highlight) ──────────────────
  // Top-level page key: first segment after locale, or 'home' for /<locale>/.
  // On Studio host we have no main-site active state to highlight.
  const pageKey = isStudioHost ? null : (subPath[0] || 'home');

  // ── Helpers ────────────────────────────────────────────────
  // Build a path for the given locale, preserving current subpath.
  // On Studio: emits an absolute URL to the main domain.
  function localeHref(targetLocale) {
    return HOST_PREFIX + '/' + targetLocale + '/' + subPath.join('/');
  }

  // Build a path within the current locale.
  // On Studio: emits an absolute URL to the main domain.
  function localPath(p) {
    return HOST_PREFIX + '/' + locale + (p.startsWith('/') ? p : '/' + p);
  }

  // ── Language menu ──────────────────────────────────────────
  // One button (globe + current language) and a list of plain links, always in the HTML so that search engines can follow them.
  const LANG_HTML = `
        <div class="nav-lang" id="kira-lang">
          <button type="button" class="nav-lang-btn" aria-expanded="false" aria-controls="kira-lang-list">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.9 5.6 3.9 9s-1.3 6.4-3.9 9c-2.6-2.6-3.9-5.6-3.9-9S9.4 5.6 12 3z"/></svg>
            <span class="nav-lang-sr" data-i18n="nav.language">Language</span>
            <span class="nav-lang-name lang-${locale}">${LOCALE_LABELS[locale]}</span>
            <svg class="nav-lang-down" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
          </button>
          <div class="nav-lang-list" id="kira-lang-list">
            ${SUPPORTED_LOCALES.map(loc => `<a href="${localeHref(loc)}" class="lang-${loc}" lang="${HREFLANG[loc]}" hreflang="${HREFLANG[loc]}" data-locale="${loc}"${loc === locale ? ' aria-current="true"' : ''}>${LOCALE_LABELS[loc]}</a>`).join('')}
          </div>
        </div>`;

  // Sign-in page in the current language; it returns the reader to this page afterwards.
  const SIGNIN_HREF = HOST_PREFIX + '/auth.html?lang=' + locale + '&next=' + encodeURIComponent(window.location.pathname);

  // ── Menu data ──────────────────────────────────────────────
  // Filter values are the ones the library reads from its address (js/library.js).
  const TOPICS = { market_assessment: 'Market overview', competitive_intelligence: 'Competitive landscape', trends_outlook: 'Trends & outlook', market_entry: 'Market entry strategy', investment_case: 'Investment analysis', regulatory_climate: 'Regulatory landscape' };
  const NEW_TOPICS = { market_structure: 'Market structure', distributor_selection: 'Distributor selection kit', route_to_market: 'Route to market', country_of_origin: 'Country of origin', brand_distribution: 'Brand distribution map' };
  const SECTORS = { food: 'Food & agriculture', consumer: 'Consumer & retail', finance: 'Financial services', tech: 'Technology & media', health: 'Healthcare', property: 'Real estate & construction', auto: 'Automotive & mobility', logistics: 'Transport & logistics', energy: 'Energy & resources', industrial: 'Industrials', travel: 'Tourism & hospitality', services: 'Education & services' };
  const REGIONS = [
    ['sea', 'Southeast Asia', { vietnam: 'Vietnam', thailand: 'Thailand', indonesia: 'Indonesia', malaysia: 'Malaysia', singapore: 'Singapore', philippines: 'Philippines', cambodia: 'Cambodia', laos: 'Laos', myanmar: 'Myanmar', brunei: 'Brunei' }],
    ['northAsia', 'North Asia', { japan: 'Japan', 'south korea': 'South Korea', taiwan: 'Taiwan' }],
    ['oceania', 'Oceania', { australia: 'Australia', 'new zealand': 'New Zealand' }]
  ];

  // Text that i18n.js swaps for the page language; the English here is what shows without it.
  const tx = (key, en, tag = 'span', cls = '') => `<${tag}${cls ? ` class="${cls}"` : ''} data-i18n="${key}">${en}</${tag}>`;
  const link = (href, key, en, attrs = '') => `<a href="${href}" data-i18n="${key}"${attrs}>${en}</a>`;
  const libHref = query => localPath('/library?' + query);
  // A link with a number opens exactly what was counted: published reports ("Available now"), not coming soon or transcripts.
  const countHref = query => libHref(query + '&status=published');
  const reportHref = query => countHref('product=report&' + query);
  // Economic statistics and market facts have no Traditional Chinese edition (vercel.json sends /tw/ to /en/).
  const dataPath = p => HOST_PREFIX + '/' + (locale === 'tw' ? 'en' : locale) + p;

  // A filter link carries data-count: it is hidden when the library has nothing for it (see wireCounts). `later` starts hidden.
  const filterLink = (href, key, en, count, later) => link(href, key, en, ` data-count="${count}"${later ? ' data-later' : ''}`);
  const items = links => links.map(l => `<li${l.includes(' data-later') ? ' hidden' : ''}>${l}</li>`).join('');
  const col = (key, en, links, cls = '') => `<div class="kh-col ${cls}">${tx(key, en, 'p', 'kh-col-head')}<ul>${items(links)}</ul></div>`;
  const card = (key, en, bodyKey, bodyEn, button = '', extra = '') => `<div class="kh-card">${tx(key, en, 'p', 'kh-card-head')}${tx(bodyKey, bodyEn, 'p')}${button}${extra}</div>`;
  const described = (href, key, en, descKey, descEn) => `<a class="kh-desc" href="${href}">${tx(key, en, 'b')}${tx(descKey, descEn)}</a>`;

  const MENUS = [
    {
      id: 'reports', en: 'Reports', pages: ['library', 'reports', 'experts'],
      html: col('nav.byTopic', 'By topic', [[TOPICS, false], [NEW_TOPICS, true]].flatMap(([list, later]) =>
          Object.entries(list).map(([k, v]) => filterLink(reportHref('analysis=' + k), 'nav.topic.' + k, v, 'analyses.' + k, later)))
          .concat(filterLink(reportHref('analysis=ai_impact'), 'nav.topic.ai_impact', 'AI impact', 'analyses.ai_impact'))) +
        col('nav.byProduct', 'By product type', [
          filterLink(countHref('product=report'), 'nav.industryReports', 'Industry reports', 'products.report'),
          filterLink(countHref('product=dataset'), 'nav.datasets', 'Datasets', 'products.market', true),
          filterLink(countHref('product=interview'), 'nav.transcripts', 'Interview transcripts', 'products.interview'),
          filterLink(libHref('status=soon'), 'nav.comingSoon', 'Coming soon', 'totalSoon')
        ]) +
        card('nav.libraryHead', 'Report library', 'nav.libraryBody', 'Executive summaries are free to read. Each report is sold on its own.',
          link(localPath('/library'), 'nav.allReports', 'Browse all reports', ' class="kh-card-btn"'))
    },
    {
      id: 'industries', en: 'Industries', pages: ['industries'],
      html: col('nav.sectors', 'Sectors', Object.entries(SECTORS).map(([k, v]) => filterLink(reportHref('sector=' + k), 'nav.sector.' + k, v, 'sectors.' + k)), 'kh-col-wide') +
        card('nav.industriesHead', 'Industry overview', 'nav.industriesBody', 'What is published today in each sector, and what is in preparation.',
          link(localPath('/industries'), 'nav.allIndustries', 'All industries', ' class="kh-card-btn"'))
    },
    {
      id: 'markets', en: 'Markets', pages: ['markets', 'data'],
      html: REGIONS.map(([key, en, list]) => col('nav.' + key, en, Object.entries(list).map(([k, v]) => filterLink(reportHref('country=' + encodeURIComponent(k)), 'nav.country.' + k.replace(' ', '_'), v, 'countries.' + k)), key === 'sea' ? 'kh-col-split' : '')).join('') +
        card('nav.marketHead', 'Market background', 'nav.marketBody', 'Facts by industry and national statistics for each market.',
          link(dataPath('/data/'), 'nav.statistics', 'Economic statistics', ' class="kh-card-btn"'),
          link(dataPath('/markets'), 'nav.marketFacts', 'Market facts', ' class="kh-card-link"'))
    },
    {
      id: 'insights', en: 'Insights', pages: ['insights'], href: localPath('/insights')
    },
    {
      id: 'who', en: 'Who we are', pages: ['about', 'methodology', 'contact'],
      html: `<div class="kh-descs">` +
        described(localPath('/about'), 'nav.about', 'About', 'nav.aboutDesc', 'The research house and the markets it covers.') +
        described(localPath('/methodology'), 'nav.methodology', 'Methodology', 'nav.methodologyDesc', 'How each report is built, and where it stops.') +
        described(localPath('/contact'), 'nav.contact', 'Contact', 'nav.contactDesc', 'Write to our research team.') +
        `</div>`
    }
  ];
  const MENU_KEY = { who: 'nav.whoWeAre', reports: 'nav.reports', industries: 'nav.industries', markets: 'nav.markets', insights: 'nav.insights' };

  const CHEVRON = '<svg class="kh-down" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  const SEARCH_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg>';
  const logo = (src, w, h, extra = '') => `<a class="logo" href="${localPath('/')}" aria-label="KIRA Research home"><span class="logo-mark"><img class="logo-img" src="${src}" alt="KIRA Research" width="${w}" height="${h}"${extra}></span></a>`;

  // ── Header HTML ────────────────────────────────────────────
  const NAV_HTML = `
<div class="kh-top">
  <div class="container kh-top-row">
    ${link(localPath('/pricing'), 'nav.pricing', 'Pricing', ' class="kh-top-link"')}
    ${link(localPath('/contact'), 'nav.contact', 'Contact', ' class="kh-top-link"')}
    ${LANG_HTML.trim()}
    <a href="${localPath('/profile')}" class="${('nav-profile' + (pageKey === 'profile' ? ' active' : ''))}" aria-label="Profile" title="Profile" data-i18n-attr="aria-label:nav.profile;title:nav.profile">
      <span class="nav-signin" hidden data-i18n="nav.signIn">Sign in</span>
      <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/></svg>
    </a>
  </div>
</div>
<div class="nav-wrap">
  <nav class="container nav" aria-label="Main">
    ${logo('/logo-nav.webp', 176, 22)}
    <ul class="nav-links">
      ${MENUS.map(m => m.href ? `<li class="kh-link"><a class="kh-btn${m.pages.includes(pageKey) ? ' active' : ''}" href="${m.href}">${tx(MENU_KEY[m.id], m.en)}</a></li>` : `<li class="kh-item">
        <button type="button" class="kh-btn${m.pages.includes(pageKey) ? ' active' : ''}" aria-expanded="false" aria-controls="kh-panel-${m.id}">${tx(MENU_KEY[m.id], m.en)}${CHEVRON}</button>
        <div class="kh-panel" id="kh-panel-${m.id}"><div class="kh-panel-in">${m.html}</div></div>
      </li>`).join('')}
    </ul>
    <div class="nav-right">
      ${link(localPath('/library'), 'nav.exploreLibrary', 'Explore the library', ' class="nav-cta"')}
      <button type="button" class="kh-search-btn" id="kira-search-btn" aria-expanded="false" aria-controls="kira-search" aria-label="Search the library" data-i18n-attr="aria-label:nav.search;title:nav.search" title="Search the library">${SEARCH_ICON}</button>
      <button type="button" class="nav-burger" id="kira-nav-burger" aria-label="Menu" data-i18n-attr="aria-label:nav.menu" aria-expanded="false" aria-controls="kira-mobile-nav"><span></span><span></span><span></span></button>
    </div>
  </nav>
  <div class="kh-search" id="kira-search">
    <div class="container">
      <form role="search" action="${localPath('/library')}" method="get">
        <input type="search" name="q" id="kira-search-input" autocomplete="off" maxlength="60" aria-label="Search the library" placeholder="Search by product, sector or country" data-i18n-attr="aria-label:nav.search;placeholder:nav.searchPlaceholder">
        <button type="submit" class="kh-search-go" data-i18n="nav.searchGo">Search</button>
      </form>
      <ul class="kh-sug" id="kira-search-sug"></ul>
      <p class="kh-sr" role="status" id="kira-search-status"></p>
    </div>
  </div>
</div>
<div class="mobile-nav" id="kira-mobile-nav">
  <nav class="mobile-nav-inner" aria-label="Main">
    ${MENUS.map(m => m.href ? `<a href="${m.href}" data-i18n="${MENU_KEY[m.id]}">${m.en}</a>` : `<div class="kh-acc">
      <button type="button" class="kh-acc-btn" aria-expanded="false" aria-controls="kh-acc-${m.id}">${tx(MENU_KEY[m.id], m.en)}${CHEVRON}</button>
      <div class="kh-acc-body" id="kh-acc-${m.id}">${m.html}</div>
    </div>`).join('')}
    <a href="${SIGNIN_HREF}" class="mobile-signin" hidden data-i18n="nav.signIn">Sign in</a>
    <a href="${localPath('/profile')}" class="mobile-profile" data-i18n="nav.profile">Profile</a>
    ${link(localPath('/pricing'), 'nav.pricing', 'Pricing', ' class="kh-narrow"')}
    ${link(localPath('/contact'), 'nav.contact', 'Contact', ' class="kh-narrow"')}
    ${link(localPath('/library'), 'nav.exploreLibrary', 'Explore the library', ' class="mobile-cta"')}
  </nav>
</div>`;

  // ── Footer HTML ────────────────────────────────────────────
  const fcol = (key, en, links, extra = '') => `<div class="footer-col">${tx(key, en, 'h2')}<ul>${items(links)}</ul>${extra}</div>`;
  const FOOTER_HTML = `
<footer class="kira-footer">
  <div class="container">
    <div class="footer-grid">
      ${fcol('footer.offerCol', 'What we offer', [
        link(localPath('/library'), 'footer.reportLibrary', 'Report library'),
        filterLink(countHref('product=dataset'), 'footer.datasets', 'Datasets', 'products.market', true),
        link(localPath('/experts/'), 'footer.transcripts', 'Interview transcripts'),
        link(libHref('status=soon'), 'footer.comingSoon', 'Reports in preparation'),
        link(localPath('/pricing'), 'footer.pricing', 'Pricing')
      ])}
      ${fcol('footer.exploreCol', 'Explore', [
        link(localPath('/industries'), 'footer.industries', 'Industries'),
        link(localPath('/insights'), 'footer.insights', 'Insights'),
        link(dataPath('/data/'), 'footer.marketData', 'Economic statistics'),
        link(dataPath('/markets'), 'footer.marketFacts', 'Market facts')
      ])}
      ${fcol('footer.companyCol', 'Company', [
        link(localPath('/about'), 'footer.about', 'About'),
        link(localPath('/methodology'), 'footer.methodology', 'Methodology'),
        link(localPath('/contact'), 'footer.contact', 'Contact')
      ])}
      ${fcol('footer.legalCol', 'Legal', [
        link(localPath('/terms'), 'footer.terms', 'Terms'),
        link(localPath('/privacy'), 'footer.privacy', 'Privacy'),
        link(localPath('/refund-policy'), 'footer.refundPolicy', 'Refund policy'),
        link(localPath('/privacy'), 'footer.cookieSettings', 'Cookie settings', ' data-kira-cookie-settings'),
        link(localPath('/site-map'), 'footer.siteMap', 'Site map')
      ])}
      ${fcol('footer.touchCol', 'Get in touch', [
        link(localPath('/contact'), 'footer.contactForm', 'Contact us'),
        '<a href="mailto:hello@kiraresearch.com">hello@kiraresearch.com</a>'
      ], logo('/logo-white.webp', 176, 22, ' loading="lazy"') + tx('footer.tagline', 'Market-entry research on Southeast Asia, Japan, South Korea, Taiwan, Australia and New Zealand.', 'p', 'footer-tag'))}
    </div>
  </div>
  <div class="footer-strip">
    <div class="container footer-bottom">
      <span>© ${new Date().getFullYear()} KIRA Research</span>
      ${tx('footer.cities', 'HO CHI MINH CITY · SINGAPORE · BANGKOK · SEOUL · TOKYO', 'span', 'footer-cities')}
      <span>Kira Tech Company Limited</span>
      <span>${tx('footer.taxCode', 'Tax code')}: 0319685414</span>
    </div>
  </div>
</footer>`;

  // ── Organization JSON-LD ───────────────────────────────────
  // Not built here any more: crawlers that do not run JavaScript never saw it. The server writes it
  // into the HTML (api/_lib/org-ld.js: SSR pages, market maps, data pages; scripts/sync-org-ld.mjs:
  // home, about and methodology in 4 languages). One source, no client copy.

  // ── Canonical injection ────────────────────────────────────
  // Tell crawlers which URL is the "real" address of this page. Pins
  // ranking signals to the prod domain even when the page is served
  // from a Vercel preview URL or hit with tracking params (?utm_*).
  //
  // Skips if a canonical link already exists on the page (e.g. a future
  // SSR build, or admin pages that explicitly set their own).
  function injectCanonical() {
    // Studio host: skip — pages are private/noindex and the path
    // ('/library', '/jobs', etc.) doesn't exist on the main domain, so
    // a naive PROD_ORIGIN+pathname canonical would mislead crawlers.
    // The per-page `<meta name="robots" content="noindex,nofollow">` is
    // the right primary signal.
    if (isStudioHost) return;
    if (document.querySelector('link[rel="canonical"]')) return;

    const PROD_ORIGIN = 'https://kiraresearch.com';
    // Strip query + hash; keep the locale-aware pathname exactly as is
    // so trailing-slash + cleanUrls quirks aren't re-normalized.
    const link = document.createElement('link');
    link.rel = 'canonical';
    link.href = PROD_ORIGIN + window.location.pathname;
    link.setAttribute('data-kira-canonical', '1');
    document.head.appendChild(link);
  }

  // ── hreflang injection ─────────────────────────────────────
  // Add <link rel="alternate" hreflang="..."> tags into <head> for each
  // supported locale + an x-default pointer. Lets Google's crawler discover
  // sibling-locale URLs even before the per-page sitemap-based hreflang
  // (in api/sitemap.js) is crawled. Belt-and-suspenders SEO.
  //
  // Idempotent: skips if a kira-hreflang link is already present (e.g.
  // from a server-side render in the future).
  function injectHreflang() {
    // Studio host: skip — Studio is English-only and pages are noindex.
    if (isStudioHost) return;
    if (document.querySelector('link[data-kira-hreflang], link[data-ssr]')) return;   // data-ssr: written by api/ssr.js
    const origin = window.location.origin;
    const sub    = subPath.join('/');                // preserves trailing-slash-less form
    const hasTrailingSlash = window.location.pathname.endsWith('/');
    const suffix = hasTrailingSlash && sub ? '/' : '';

    SUPPORTED_LOCALES.forEach(loc => {
      const link = document.createElement('link');
      link.rel = 'alternate';
      link.hreflang = HREFLANG[loc] || loc;
      link.href = `${origin}/${loc}/${sub}${suffix}`;
      link.setAttribute('data-kira-hreflang', '1');
      document.head.appendChild(link);
    });

    // x-default → EN. Convention for "no locale match" buckets (anonymous,
    // unknown Accept-Language, search engines without a regional bias).
    const xd = document.createElement('link');
    xd.rel = 'alternate';
    xd.hreflang = 'x-default';
    xd.href = `${origin}/en/${sub}${suffix}`;
    xd.setAttribute('data-kira-hreflang', '1');
    document.head.appendChild(xd);
  }

  // ── Favicon injection ──────────────────────────────────────
  // Many static HTML pages were never wired with the `<link rel="icon">`.
  // Inject from one place so every page (51+ across locales + admin + studio)
  // gets the same favicon stack. Idempotent — skip if any rel="icon" exists.
  function injectFavicon() {
    // Idempotent only across nav.js re-runs; pages that hardcoded the SVG
    // <link> in HTML still get the supplementary PNG/ICO/apple/manifest
    // links because we only short-circuit on our own data attribute.
    if (document.querySelector('link[data-kira-favicon]')) return;

    // Primary SVG favicon (modern browsers: Chrome/FF/Edge/Safari 14+).
    // Skip if a hardcoded SVG link is already in the HTML head (the 23 static
    // HTML files have `<link rel="icon" type="image/svg+xml" href="/favicon.svg">`).
    if (!document.querySelector('link[rel="icon"][type="image/svg+xml"]')) {
      const svg = document.createElement('link');
      svg.rel  = 'icon';
      svg.type = 'image/svg+xml';
      svg.href = '/favicon.svg';
      svg.setAttribute('data-kira-favicon', '1');
      document.head.appendChild(svg);
    }

    // PNG variants — crawlers + browsers that prefer raster.
    [
      { size: '32x32', href: '/favicon-32.png' },
      { size: '16x16', href: '/favicon-16.png' },
    ].forEach(p => {
      const l = document.createElement('link');
      l.rel = 'icon';
      l.type = 'image/png';
      l.sizes = p.size;
      l.href = p.href;
      l.setAttribute('data-kira-favicon', '1');
      document.head.appendChild(l);
    });

    // ICO fallback for legacy crawlers + browsers that ignore SVG icons.
    const ico = document.createElement('link');
    ico.rel  = 'icon';
    ico.type = 'image/x-icon';
    ico.href = '/favicon.ico';
    ico.setAttribute('data-kira-favicon', '1');
    document.head.appendChild(ico);

    // Apple touch icon for iOS Safari "Add to Home Screen" + share-sheet.
    const apple = document.createElement('link');
    apple.rel  = 'apple-touch-icon';
    apple.sizes = '180x180';
    apple.href = '/apple-touch-icon.png';
    apple.setAttribute('data-kira-favicon', '1');
    document.head.appendChild(apple);

    // PWA manifest — enables "Add to Home Screen" with proper name/icons.
    if (!document.querySelector('link[rel="manifest"]')) {
      const manifest = document.createElement('link');
      manifest.rel = 'manifest';
      manifest.href = '/site.webmanifest';
      manifest.setAttribute('data-kira-favicon', '1');
      document.head.appendChild(manifest);
    }

    // Theme color matches the brand-dark background of the icon — affects
    // mobile browser chrome (Android Chrome address bar, etc.).
    if (!document.querySelector('meta[name="theme-color"]')) {
      const theme = document.createElement('meta');
      theme.name = 'theme-color';
      theme.content = '#0B0D10';
      theme.setAttribute('data-kira-theme-color', '1');
      document.head.appendChild(theme);
    }
  }

  // ── Inject ─────────────────────────────────────────────────
  function inject() {
    // canonical + hreflang first so they're in <head> before <body> work begins.
    injectFavicon();
    injectCanonical();
    injectHreflang();

    // Atmosphere div (decorative background) goes first if not already present.
    if (!document.querySelector('.atmosphere')) {
      const atmo = document.createElement('div');
      atmo.className = 'atmosphere';
      document.body.insertBefore(atmo, document.body.firstChild);
    }

    // Header goes right after .atmosphere, in document order.
    const navHost = document.createElement('template');
    navHost.innerHTML = NAV_HTML;
    document.body.insertBefore(navHost.content, document.body.children[1] || null);

    // Insert footer at end of body, but before any trailing scripts.
    const footerHost = document.createElement('div');
    footerHost.innerHTML = FOOTER_HTML;
    document.body.appendChild(footerHost.firstElementChild);

    wireMenus();
    wireMobileNav();
    wireSearch();
    wireCounts();
    wireLangMenu();

    // Mark the profile icon when a session marker is present (cheap heuristic, no Supabase SDK).
    // The icon always links to /profile; a signed-out visitor gets the sign-in prompt there.
    if (isLikelyAuthenticated()) {
      document.querySelectorAll('.nav-profile').forEach(el => el.classList.add('is-auth'));
    } else {
      // Signed out: the icon and "Sign in" are one link to the sign-in page; the phone menu shows "Sign in" in place of "Profile".
      document.querySelectorAll('.nav-profile').forEach(el => {
        el.href = SIGNIN_HREF;
        ['aria-label', 'title', 'data-i18n-attr'].forEach(a => el.removeAttribute(a));
      });
      document.querySelectorAll('.nav-signin, .mobile-signin').forEach(el => { el.hidden = false; });
      document.querySelectorAll('.mobile-profile').forEach(el => el.remove());
    }

    // Notify i18n.js (if loaded) that nav DOM is ready
    document.dispatchEvent(new CustomEvent('kira:nav-ready', { detail: { locale } }));
  }

  // Menu filter links show only what the library has today, with the number. Read once and kept six hours in this browser,
  // and only when the reader reaches a menu or the footer. Without the numbers the plain list stays.
  function wireCounts() {
    const KEY = 'kira_nav_counts', TTL = 6 * 3600 * 1000;
    const apply = facets => document.querySelectorAll('a[data-count]').forEach(a => {
      const [group, key] = a.dataset.count.split('.');
      const n = Number(key ? facets[group] && facets[group][key] : facets[group]) || 0;
      a.parentElement.hidden = !n;
      let badge = a.querySelector('.kh-n');
      if (a.closest('.kira-footer')) return;
      if (!badge) {
        // i18n.js replaces a link's text, so the words move into a span of their own before the number is added.
        const words = document.createElement('span');
        words.setAttribute('data-i18n', a.getAttribute('data-i18n'));
        words.textContent = a.textContent;
        a.removeAttribute('data-i18n');
        badge = document.createElement('span');
        badge.className = 'kh-n';
        a.replaceChildren(words, badge);
        if (window.kira && window.kira.i18n) window.kira.i18n.lookup(words.getAttribute('data-i18n')).then(v => { if (v) words.textContent = v; });
      }
      badge.textContent = n.toLocaleString('en-US');
    });
    let kept = null;
    try { kept = JSON.parse(localStorage.getItem(KEY)); } catch (_e) { /* no storage */ }
    if (kept && kept.facets) apply(kept.facets);
    let asked = !!(kept && Date.now() - kept.at < TTL);
    const read = () => {
      if (asked) return;
      asked = true;
      fetch('/api/library-list?limit=1&product=any&status=published&locale=' + locale)
        .then(r => (r.ok ? r.json() : Promise.reject(new Error('counts ' + r.status))))
        .then(d => {
          if (!d.facets || !d.facets.products) return;
          apply(d.facets);
          try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), facets: d.facets })); } catch (_e) { /* no storage */ }
        })
        .catch(() => { /* the plain list stays */ });
    };
    document.querySelectorAll('.nav-links, #kira-nav-burger').forEach(el => ['pointerenter', 'focusin', 'click'].forEach(type => el.addEventListener(type, read)));
    const footer = document.querySelector('.kira-footer');
    if ('IntersectionObserver' in window) new IntersectionObserver((seen, o) => { if (seen.some(e => e.isIntersecting)) { o.disconnect(); read(); } }).observe(footer);
  }

  // Desktop drop-downs: a button and a panel of plain links. Opens on click or mouse hover; Escape and leaving it close it.
  function wireMenus() {
    const items = [...document.querySelectorAll('.kh-item')];
    const set = (item, open) => {
      item.classList.toggle('open', open);
      item.querySelector('.kh-btn').setAttribute('aria-expanded', String(open));
    };
    const only = item => items.forEach(i => set(i, i === item));
    items.forEach(item => {
      const btn = item.querySelector('.kh-btn');
      let timer = null, hovered = 0;
      item.addEventListener('pointerenter', e => {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(timer);
        if (!item.classList.contains('open')) { hovered = Date.now(); only(item); }
      });
      item.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') timer = setTimeout(() => set(item, false), 200); });
      btn.addEventListener('click', () => {
        // The pointer has just opened it: this click must not close it again.
        if (Date.now() - hovered < 500) return only(item);
        if (item.classList.contains('open')) set(item, false); else only(item);
      });
      item.addEventListener('keydown', e => {
        if (e.key === 'Escape' && item.classList.contains('open')) { e.stopPropagation(); set(item, false); btn.focus(); }
        else if (e.key === 'ArrowDown' && document.activeElement === btn) { e.preventDefault(); only(item); item.querySelector('.kh-panel a').focus(); }
      });
      item.addEventListener('focusout', e => { if (e.relatedTarget && !item.contains(e.relatedTarget)) set(item, false); });
    });
    document.addEventListener('click', e => { if (!e.target.closest('.kh-item')) only(null); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') only(null); });
  }

  // Phones: one menu button, one open section at a time.
  function wireMobileNav() {
    const burger = document.getElementById('kira-nav-burger');
    const mnav = document.getElementById('kira-mobile-nav');
    const setOpen = open => {
      // The drawer starts where the header ends, whether or not the thin bar is still on screen.
      if (open) mnav.style.top = Math.round(document.querySelector('.nav-wrap').getBoundingClientRect().bottom) + 'px';
      mnav.classList.toggle('open', open);
      burger.classList.toggle('open', open);            // the three bars turn into an X (css .nav-burger.open)
      burger.setAttribute('aria-expanded', String(open));
      document.body.style.overflow = open ? 'hidden' : '';
    };
    burger.addEventListener('click', () => setOpen(!mnav.classList.contains('open')));
    mnav.addEventListener('click', e => {
      if (e.target.closest('a')) return setOpen(false);
      const btn = e.target.closest('.kh-acc-btn');
      if (!btn) return;
      const open = btn.getAttribute('aria-expanded') !== 'true';
      mnav.querySelectorAll('.kh-acc-btn').forEach(b => {
        const on = b === btn && open;
        b.setAttribute('aria-expanded', String(on));
        b.parentElement.classList.toggle('open', on);
      });
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && mnav.classList.contains('open')) { setOpen(false); burger.focus(); } });
  }

  // Header search: the library's own suggestions (/api/library-suggest). A suggestion or Enter opens the library.
  function wireSearch() {
    const btn = document.getElementById('kira-search-btn'), panel = document.getElementById('kira-search');
    const input = document.getElementById('kira-search-input'), list = document.getElementById('kira-search-sug');
    const status = document.getElementById('kira-search-status');
    let timer = null, asked = 0;
    const text = (key, en) => {
      const i18n = window.kira.i18n;
      return i18n ? i18n.lookup(key).then(v => v || en) : Promise.resolve(en);
    };
    const clear = () => { asked++; list.textContent = ''; status.textContent = ''; };
    const setOpen = open => {
      panel.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', String(open));
      if (open) input.focus(); else { clearTimeout(timer); clear(); }
    };
    async function suggest() {
      const q = input.value.trim(), my = ++asked;
      if (q.length < 2) return clear();
      try {
        const r = await fetch('/api/library-suggest?' + new URLSearchParams({ locale, q }));
        const items = r.ok ? ((await r.json()).items || []).slice(0, 8) : [];
        const rows = await Promise.all(items.map(async o => {
          const country = k => text('nav.country.' + String(k).replace(' ', '_'), k);
          const name = o.t === 'country' ? await country(o.key) : o.label || o.key.replace(/-/g, ' ');
          const where = o.country ? await country(o.country) : '';
          const kind = await text('nav.sug_' + o.t, { product: 'Product', brand: 'Brand', country: 'Market' }[o.t] || '');
          const query = new URLSearchParams(o.t === 'country' ? { country: o.key } : o.country ? { industry: o.key, country: o.country } : { industry: o.key });
          return { name, where, kind, n: o.n, href: localPath('/library?' + query) };
        }));
        if (my !== asked) return;
        list.textContent = '';
        rows.forEach(o => {
          const a = document.createElement('a');
          a.href = o.href;
          [['k', o.kind], ['b', o.name + (o.where ? ' · ' + o.where : '')], ['n', Number(o.n).toLocaleString('en-US')]].forEach(([cls, v]) => {
            const span = document.createElement('span');
            span.className = cls; span.textContent = v; a.appendChild(span);
          });
          list.appendChild(document.createElement('li')).appendChild(a);
        });
        status.textContent = rows.length ? rows.length + ' ' + await text('nav.suggestions', 'suggestions') : '';
      } catch (_e) { if (my === asked) clear(); }
    }
    btn.addEventListener('click', () => setOpen(!panel.classList.contains('open')));
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(suggest, 300); });
    panel.addEventListener('keydown', e => {
      const links = [...list.querySelectorAll('a')], at = links.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); btn.focus(); }
      else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && links.length) {
        e.preventDefault();
        const next = at + (e.key === 'ArrowDown' ? 1 : -1);
        (next < 0 ? input : links[Math.min(next, links.length - 1)]).focus();
      }
    });
    document.addEventListener('click', e => { if (panel.classList.contains('open') && !panel.contains(e.target) && !btn.contains(e.target)) setOpen(false); });
  }

  function wireLangMenu() {
    const box = document.getElementById('kira-lang');
    if (!box) return;
    const btn = box.querySelector('button'), links = [...box.querySelectorAll('a')];
    const isOpen = () => box.classList.contains('open');
    const setOpen = open => { box.classList.toggle('open', open); btn.setAttribute('aria-expanded', String(open)); };
    const focusAt = i => links[(i + links.length) % links.length].focus();
    btn.addEventListener('click', () => setOpen(!isOpen()));
    box.addEventListener('keydown', e => {
      const at = links.indexOf(document.activeElement);
      if (e.key === 'Escape' && isOpen()) { e.stopPropagation(); setOpen(false); btn.focus(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setOpen(true);
        if (at < 0) focusAt(e.key === 'ArrowDown' ? 0 : -1); else focusAt(at + (e.key === 'ArrowDown' ? 1 : -1));
      } else if (at >= 0 && (e.key === 'Home' || e.key === 'End')) { e.preventDefault(); focusAt(e.key === 'Home' ? 0 : -1); }
    });
    box.addEventListener('focusout', e => { if (e.relatedTarget && !box.contains(e.relatedTarget)) setOpen(false); });
    document.addEventListener('click', e => { if (!box.contains(e.target)) setOpen(false); });
    // Only a real choice is remembered (read by middleware.js at the bare address "/"); opening a page writes nothing.
    links.forEach(a => a.addEventListener('click', () => {
      document.cookie = 'kira_locale=' + a.dataset.locale + '; path=/; max-age=31536000; samesite=lax' + (location.protocol === 'https:' ? '; secure' : '');
    }));
  }

  function isLikelyAuthenticated() {
    // Phase N.14: auth.js now mirrors the Supabase session to a `.kiraresearch.com`
    // cookie so it's shared across the main domain and the studio subdomain.
    // Check cookies FIRST — when arriving on a sibling subdomain for the first
    // time, localStorage is empty on that origin but the cookie carries the
    // session.
    try {
      if (document.cookie && /(?:^|;\s*)kira-auth(?:\.\d+)?=/.test(document.cookie)) {
        return true;
      }
    } catch (_) { /* document.cookie unavailable → fall through */ }
    try {
      const direct = localStorage.getItem('kira-auth');
      if (direct && direct.length > 20) return true;
      // Fallback: the default Supabase storage key shape, in case the custom
      // `storageKey` is ever removed.
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && /^sb-.+-auth-token$/.test(k)) {
          const v = localStorage.getItem(k);
          if (v && v.length > 20) return true;
        }
      }
    } catch (_) { /* localStorage blocked → assume signed out */ }
    return false;
  }

  // Expose locale + helpers for other scripts
  window.kira = window.kira || {};
  window.kira.locale = locale;
  window.kira.localPath = localPath;
  window.kira.localeHref = localeHref;

  // ── Vercel Analytics + Speed Insights ─────────────────────
  // Owner must enable Analytics + Speed Insights in the Vercel dashboard
  // for these endpoints to exist. Until then the scripts 404 silently
  // (Vercel never serves them, the browser just logs a quiet network
  // error) — no functional impact on the page.
  //
  // We skip both on localhost so dev consoles aren't polluted with 404s
  // from `/_vercel/*` paths that only exist on Vercel's edge.
  // Also skip on /en/admin/* — admin traffic isn't meaningful product
  // data and these pages are robots-noindexed anyway.
  function injectVercelScripts() {
    const host = window.location.hostname;
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local');
    if (isLocal) return;
    const isAdmin = window.location.pathname.startsWith('/en/admin/');
    if (isAdmin) return;

    // Speed Insights skipped — paid product, owner opted out Year 1.
    const src = '/_vercel/insights/script.js';
    if (document.querySelector(`script[src="${src}"]`)) return;
    const s = document.createElement('script');
    s.defer = true;
    s.src = src;
    document.head.appendChild(s);
  }
  injectVercelScripts();

  // ── Google Analytics 4 ────────────────────────────────────
  // Skip on localhost + admin pages (no point tracking internal traffic).
  // Idempotent via script id.
  function injectGA() {
    const host = window.location.hostname;
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local');
    if (isLocal) return;
    if (window.location.pathname.startsWith('/en/admin/')) return;
    if (document.getElementById('kira-ga')) return;
    const GA_ID = 'G-N1891GBDCB';
    // Consent Mode v2 (W5): /js/consent.js sets the consent defaults, then loads gtag.js, sends config + the audience
    // event and shows the cookie banner where consent is needed. Without it nothing is loaded (safe by default).
    window.dataLayer = window.dataLayer || [];
    function gtag(){ window.dataLayer.push(arguments); }
    window.gtag = window.gtag || gtag;   // /js/track.js sends the sign-up key event through it
    const c = document.createElement('script');
    c.id = 'kira-ga';
    c.defer = true;
    c.src = '/js/consent.js';
    c.onload = function () { if (window.kiraConsent) window.kiraConsent.boot(GA_ID, locale); };
    document.head.appendChild(c);
  }
  injectGA();

  // ── instant.page prefetch ──────────────────────────────────
  // Prefetches pages on hover (~65ms before click), making navigation
  // feel instant. Skip on admin pages (not useful) and Studio host
  // (private, no public nav to prefetch). Idempotent via script id.
  function injectInstantPage() {
    if (isStudioHost) return;
    if (window.location.pathname.startsWith('/en/admin/')) return;
    if (document.getElementById('kira-instant-page')) return;
    const s = document.createElement('script');
    s.id = 'kira-instant-page';
    s.type = 'module';
    s.src = 'https://cdn.jsdelivr.net/npm/instant.page@5.2.0/instantpage.js';
    s.integrity = 'sha384-+oVCYEOCpcTbL4CsQ1hK+6Prt7+Kx2+ER1RSn5iQ0Ua0B1sBuGONp1jKt8dkcd5n';
    s.crossOrigin = 'anonymous';
    document.head.appendChild(s);
  }
  injectInstantPage();

  // ── First-party funnel events (/js/track.js → /api/track → /en/admin/funnel) ──
  // Cookie-less, respects Do Not Track, skips admin / studio / previews / localhost.
  function injectTrack() {
    if (isStudioHost) return;
    if (window.location.pathname.startsWith('/en/admin/')) return;
    if (document.getElementById('kira-track')) return;
    const s = document.createElement('script');
    s.id = 'kira-track';
    s.defer = true;
    s.src = '/js/track.js';
    document.head.appendChild(s);
  }
  injectTrack();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inject);
  } else {
    inject();
  }
})();
