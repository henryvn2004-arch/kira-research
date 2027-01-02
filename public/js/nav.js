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

  // ── Nav HTML ───────────────────────────────────────────────
  // active class is added to the link matching pageKey.
  function activeIf(key) { return key === pageKey ? ' active' : ''; }

  const NAV_HTML = `
<div class="nav-wrap">
  <div class="container">
    <nav class="nav">
      <a class="logo" href="${localPath('/')}" aria-label="KIRA RESEARCH home">
        <span class="logo-mark"><img class="logo-img" src="/logo-nav.webp" alt="KIRA Research" width="176" height="22"></span>
      </a>
      <div class="nav-right">
        ${LANG_HTML.trim()}
        <div class="nav-links" id="kira-nav-links">
          <a href="${localPath('/library')}" class="${('library' + activeIf('library')).trim()}" data-i18n="nav.library">Library</a>
          <a href="${localPath('/experts/')}" class="${('experts' + activeIf('experts')).trim()}" data-i18n="nav.experts">Transcripts</a>
          <a href="${localPath('/library')}" class="nav-cta" data-i18n="nav.browseCta">Explore the library →</a>
        </div>
        <a href="${SIGNIN_HREF}" class="nav-signin" hidden data-i18n="nav.signIn">Sign in</a>
        <a href="${localPath('/profile')}" class="${('nav-profile' + activeIf('profile')).trim()}" aria-label="Profile" title="Profile" data-i18n-attr="aria-label:nav.profile;title:nav.profile">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/></svg>
        </a>
        <button class="nav-burger" id="kira-nav-burger" aria-label="Toggle menu" aria-expanded="false" aria-controls="kira-mobile-nav">
          <span></span><span></span><span></span>
        </button>
      </div>
    </nav>
  </div>
</div>

<div class="mobile-nav" id="kira-mobile-nav">
  <div class="mobile-nav-inner">
    <a href="${localPath('/library')}" data-i18n="nav.library">Library</a>
    <a href="${localPath('/experts/')}" data-i18n="nav.experts">Transcripts</a>
    <a href="${localPath('/insights')}" data-i18n="nav.insights">Insights</a>
    <a href="${localPath('/pricing')}" data-i18n="nav.pricing">Pricing</a>
    <a href="${SIGNIN_HREF}" class="mobile-signin" hidden data-i18n="nav.signIn">Sign in</a>
    <a href="${localPath('/profile')}" data-i18n="nav.profile">Profile</a>
    <a href="${localPath('/library')}" class="mobile-cta" data-i18n="nav.browseCta">Explore the library →</a>
  </div>
</div>`;

  // ── Footer HTML ────────────────────────────────────────────
  // The transcript listing is EN-only, so its link is fixed to /en/ (as in js/experts-lib.js).
  const FOOTER_HTML = `
<footer class="kira-footer">
  <div class="container">
    <div class="footer-grid">
      <div class="footer-col">
        <a class="logo" href="${localPath('/')}">
          <span class="logo-mark"><img class="logo-img" src="/logo-nav.webp" alt="KIRA Research" width="176" height="22"></span>
        </a>
        <p class="footer-tag" data-i18n="footer.tagline">Market-entry research on Southeast Asia, Japan, South Korea, Taiwan, Australia and New Zealand.</p>
      </div>
      <div class="footer-col">
        <h3 data-i18n="footer.researchCol">Research</h3>
        <a href="${localPath('/library')}"                data-i18n="footer.reportLibrary">Report library</a>
        <a href="${localPath('/library?status=soon')}"    data-i18n="footer.comingSoon">Coming soon</a>
        <a href="${HOST_PREFIX}/en/experts/transcripts/"  data-i18n="footer.transcripts">Expert transcripts</a>
        <a href="${localPath('/insights')}"               data-i18n="footer.insights">Insights</a>
        <a href="${localPath('/data/')}"                  data-i18n="footer.marketData">Economic statistics</a>
      </div>
      <div class="footer-col">
        <h3 data-i18n="footer.companyCol">Company</h3>
        <a href="${localPath('/about')}"                  data-i18n="footer.about">About</a>
        <a href="${localPath('/methodology')}"            data-i18n="footer.methodology">Methodology</a>
        <a href="${localPath('/pricing')}"                data-i18n="footer.pricing">Pricing</a>
        <a href="mailto:hello@kiraresearch.com"           data-i18n="footer.contact">Contact</a>
        <a href="${localPath('/terms')}"                  data-i18n="footer.terms">Terms</a>
        <a href="${localPath('/privacy')}"                data-i18n="footer.privacy">Privacy</a>
        <a href="${localPath('/refund-policy')}"          data-i18n="footer.refundPolicy">Refund policy</a>
        <a href="${localPath('/privacy')}" data-kira-cookie-settings data-i18n="footer.cookieSettings">Cookie settings</a>
      </div>
    </div>
    <div class="footer-bottom">
      <span data-i18n="footer.copyright">© 2026 KIRA RESEARCH</span>
      <span data-i18n="footer.cities">HO CHI MINH CITY · SINGAPORE · BANGKOK · SEOUL · TOKYO</span>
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

    // Insert nav at top of body (after .atmosphere).
    const navHost = document.createElement('div');
    navHost.innerHTML = NAV_HTML;
    // The string has TWO root nodes (nav-wrap + mobile-nav). Insert both.
    while (navHost.firstChild) {
      document.body.insertBefore(navHost.firstChild, document.body.children[1] || null);
    }

    // Insert footer at end of body, but before any trailing scripts.
    const footerHost = document.createElement('div');
    footerHost.innerHTML = FOOTER_HTML;
    document.body.appendChild(footerHost.firstElementChild);

    // Burger toggle
    const burger = document.getElementById('kira-nav-burger');
    const mnav = document.getElementById('kira-mobile-nav');
    if (burger && mnav) {
      const setOpen = (open) => {
        mnav.classList.toggle('open', open);
        burger.classList.toggle('open', open);            // the three bars turn into an X (css .nav-burger.open)
        burger.setAttribute('aria-expanded', open ? 'true' : 'false');
        document.body.style.overflow = open ? 'hidden' : '';
      };
      burger.addEventListener('click', () => setOpen(!mnav.classList.contains('open')));
      mnav.addEventListener('click', e => { if (e.target.tagName === 'A') setOpen(false); });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && mnav.classList.contains('open')) setOpen(false); });
    }

    wireLangMenu();

    // Mark the profile icon when a session marker is present (cheap heuristic, no Supabase SDK).
    // The icon always links to /profile; a signed-out visitor gets the sign-in prompt there.
    if (isLikelyAuthenticated()) {
      document.querySelectorAll('.nav-profile').forEach(el => el.classList.add('is-auth'));
    } else {
      // Signed out: a plain "Sign in" link next to the icon (desktop) and in the mobile menu.
      document.querySelectorAll('.nav-signin, .mobile-signin').forEach(el => { el.hidden = false; });
    }

    // Notify i18n.js (if loaded) that nav DOM is ready
    document.dispatchEvent(new CustomEvent('kira:nav-ready', { detail: { locale } }));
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
