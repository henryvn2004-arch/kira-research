// ============================================================
// KIRA RESEARCH — post-deploy smoke tests
//
// These run after each Vercel production deploy. They're DELIBERATELY
// shallow — they assert that pages load, nav is injected, and key
// rewrites work. They do NOT exercise auth, purchase, or write paths.
//
// Goal: catch "everything is 404" / "nav broke" / "JS error blocked render"
// class of regressions after a deploy. Against the live site the run is slow on purpose: see tests/paced.js.
// ============================================================

import { expect } from '@playwright/test';
import { test } from './paced.js';
import { limitPreviewPages } from '../api/_lib/preview-slice.js';

// ── 1) Every static + dynamic-list page across all 3 locales ──
//
// We check that:
//   • HTTP status is < 400
//   • The shared <nav> got injected by /js/nav.js (logo mark visible)
//   • <html lang> is the locale we requested
const STATIC_PAGES = [
  '/',                                          // homepage
  '/library',
  '/about',
  '/methodology',
  '/pricing',
  '/experts/',                                  // Kira Experts (replaces Custom Research, S5)
  '/insights/'                                  // folder route
];

// <html lang> value per locale (Simplified Chinese is zh-Hans; URL prefix is /zh/).
const HTML_LANG = { en: 'en', ja: 'ja', ko: 'ko', zh: 'zh-Hans' };

for (const locale of ['en', 'ja', 'ko', 'zh']) {
  test.describe(`${locale} static pages`, () => {
    for (const path of STATIC_PAGES) {
      const url = `/${locale}${path}`;
      test(`${url} renders with shared nav`, async ({ page }) => {
        const res = await page.goto(url, { waitUntil: 'domcontentloaded' });
        expect(res, `no response for ${url}`).not.toBeNull();
        expect(res.status(), `status for ${url}`).toBeLessThan(400);

        // <html lang> must be set correctly (locale detection works).
        const lang = await page.locator('html').getAttribute('lang');
        expect(lang).toBe(HTML_LANG[locale]);

        // nav.js injects .logo-mark in BOTH the top nav and the footer.
        // We scope to .nav-wrap so the locator is unambiguous — its presence
        // means the shared chrome booted, scripts loaded, no early JS error
        // blocked render.
        await expect(page.locator('.nav-wrap .logo-mark')).toBeVisible();

        // The page must have some kind of H1.
        await expect(page.locator('h1').first()).toBeVisible();
      });
    }
  });
}

// ── 2) Slug-based rewrites: /<locale>/reports/:slug → _view.html ──
test.describe('dynamic report page (rewrite)', () => {
  // We assume vietnam-fintech-2026 is seeded via 002_library.sql.
  // The renderer either shows preview content OR a clean "Report not found"
  // message — either proves the rewrite is wired correctly.
  test('/en/reports/vietnam-fintech-2026 renders the report shell', async ({ page }) => {
    const res = await page.goto('/en/reports/vietnam-fintech-2026', { waitUntil: 'networkidle' });
    expect(res.status()).toBeLessThan(400);

    // _view.html always renders the breadcrumb container first.
    // Multi-selector matches whichever state the page is in (loaded, 404,
    // or loading). .first() avoids strict-mode if more than one is in the DOM.
    await expect(page.locator('.r-crumbs, .r-empty, .rd-loading').first()).toBeVisible();

    // Confirm we landed on _view's HTML (not a 404 page from Vercel).
    // Title casing is "KIRA Research" (mixed case) — match case-insensitively.
    const title = await page.title();
    expect(title).toMatch(/KIRA Research/i);
  });

  test('/en/insights/<seeded-slug> renders the article shell', async ({ page }) => {
    // Use a slug that's seeded by 003_insights.sql. If the DB isn't seeded yet,
    // the page should still render its 404 message (still proves rewrite works).
    const res = await page.goto('/en/insights/vietnam-sme-lending-shift', { waitUntil: 'networkidle' });
    expect(res.status()).toBeLessThan(400);
    await expect(page.locator('.r-crumbs, .r-empty, .art-loading').first()).toBeVisible();
  });

  // Dynamic templates use <script type="module"> + top-level await. A latent
  // bug shipped earlier with top-level `return;` (illegal in ES modules) that
  // initial-DOM-only checks couldn't catch — the loading shell renders, the
  // script then SyntaxErrors at parse, and updateHead/JSON-LD never run.
  // Listen for pageerror so this regression class can't sneak back in. Filter
  // by message substring so unrelated errors (e.g. third-party scripts) don't
  // break the test.
  test('/en/reports/<slug> has no fatal module parse error', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message || String(e)));
    await page.goto('/en/reports/vietnam-fintech-2026', { waitUntil: 'networkidle' });
    const fatal = errors.filter(m => /Illegal return|SyntaxError|Unexpected token/i.test(m));
    expect(fatal, fatal.join(' / ')).toEqual([]);
  });

  test('/en/insights/<slug> has no fatal module parse error', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message || String(e)));
    await page.goto('/en/insights/vietnam-sme-lending-shift', { waitUntil: 'networkidle' });
    const fatal = errors.filter(m => /Illegal return|SyntaxError|Unexpected token/i.test(m));
    expect(fatal, fatal.join(' / ')).toEqual([]);
  });

  // /auth.html ships at root (not /en/, not via cleanUrls until requested).
  // It previously referenced /nav.js instead of /js/nav.js — 404 in prod,
  // broken nav. Catch any further script path drift on the auth page by
  // requiring no failed sub-resource requests.
  test('/auth loads all sub-resources (no 404s on scripts/css)', async ({ page }) => {
    const failures = [];
    page.on('response', (r) => {
      const url = r.url();
      if (r.status() >= 400 && /\.(js|css|png|svg)(\?|$)/.test(url) && new URL(url).origin === new URL(page.url() || 'http://x').origin) {
        failures.push(`${r.status()} ${url}`);
      }
    });
    await page.goto('/auth', { waitUntil: 'networkidle' });
    expect(failures, failures.join('\n')).toEqual([]);
  });
});

// ── 3) Root redirect respects user language ──
test('root / redirects to a supported locale', async ({ page }) => {
  await page.goto('/', { waitUntil: 'load' });
  // middleware.js (or the page script, for crawlers and locally) sends the reader to a language home.
  // Give the redirect a moment to fire.
  await page.waitForURL(/\/(en|ja|ko|zh|tw)\/?$/, { timeout: 8_000 });
  const url = new URL(page.url());
  expect(url.pathname).toMatch(/^\/(en|ja|ko|zh|tw)\/?$/);
});

test('language menu: keyboard, outside click, only a choice is remembered', async ({ page }) => {
  await page.goto('/en/about');
  const btn = page.locator('.nav-lang-btn'), list = page.locator('.nav-lang-list');
  const remembered = async () => (await page.context().cookies()).find((c) => c.name === 'kira_locale')?.value;
  await expect(btn).toContainText('English');
  await expect(list).toBeHidden();
  await btn.press('Enter');
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
  await expect(list.locator('a')).toHaveCount(5);
  await expect(list.locator('[aria-current]')).toHaveText('English');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(list.locator('[data-locale="ja"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  await expect(btn).toBeFocused();
  await btn.click();
  await page.locator('h1').first().click();
  await expect(list).toBeHidden();
  expect(await remembered()).toBeUndefined();
  await btn.click();
  await list.locator('[data-locale="ja"]').click();
  await expect(page).toHaveURL(/\/ja\/about/);
  await expect(page.locator('.nav-lang-btn')).toContainText('日本語');
  expect(await remembered()).toBe('ja');
});

// ── 4) Legacy URL redirects ──
//
// Note: res.url() returns the URL of the LAST response in the chain — but
// can lag the browser's actual location after JS-side redirects or some
// rewrite-then-redirect sequences. We use page.url() with waitUntil:'load'
// to read the browser's final landing URL, which is the user-facing truth.
test.describe('legacy redirects (vercel.json)', () => {
  test('/report.html → /en/library', async ({ page }) => {
    // Sprint S5: Custom Research is retired; legacy /report lands on the library.
    await page.goto('/report.html', { waitUntil: 'load' });
    expect(page.url()).toContain('/en/library');
  });
  // Kira Survey and the custom expert service were withdrawn (2026-12-15).
  for (const loc of ['en', 'ja', 'ko', 'zh']) {
    test(`/${loc}/survey → /${loc}/library`, async ({ page }) => {
      await page.goto(`/${loc}/survey`);
      expect(page.url()).toMatch(new RegExp(`/${loc}/library`));
    });
  }
  test('/strategy-builder.html → /en/experts/', async ({ page }) => {
    await page.goto('/strategy-builder.html', { waitUntil: 'load' });
    expect(page.url()).toContain('/en/experts');
  });
  // Sprint S5: Custom Research pages (all locales, all subpages) → Kira Experts.
  for (const path of ['/en/custom-research/', '/ja/custom-research/market-analysis/', '/ko/custom-research/strategy-builder']) {
    test(`${path} → Kira Experts`, async ({ page }) => {
      await page.goto(path, { waitUntil: 'load' });
      expect(page.url()).toMatch(/\/(en|ja|ko|zh)\/experts\/?/);
    });
  }
  test('addresses of one page with a slash at the end → the page without it', async ({ request }) => {
    for (const path of ['/en/markets', '/ja/markets/vietnam', '/en/reports/vietnam-fintech-2026', '/ko/experts/transcripts/x', '/zh/market-maps/vietnam', '/en/trade/x/y']) {
      const r = await request.get(path + '/', { maxRedirects: 0 });
      expect(r.status()).toBe(308);
      expect(new URL(r.headers().location, 'https://x').pathname).toBe(path);
    }
  });

  test('/library.html → /en/library', async ({ page }) => {
    await page.goto('/library.html', { waitUntil: 'load' });
    expect(page.url()).toContain('/en/library');
  });
  test('/insights.html → /en/insights/', async ({ page }) => {
    await page.goto('/insights.html', { waitUntil: 'load' });
    expect(page.url()).toContain('/en/insights');
  });
});

// ── 4b) Branded 404 page — Sprint 9 ──
//
// Vercel serves /404.html when no route matches. We assert:
//  • HTTP status is 404 (not 200 — important so SEO crawlers don't index)
//  • Branded chrome (nav.js logo) renders — proves the page isn't generic
//  • Locale auto-detect swaps the title for the path's prefix
test.describe('branded 404', () => {
  test('/some-page-that-does-not-exist returns 404 with branded chrome', async ({ page }) => {
    const res = await page.goto('/some-page-that-does-not-exist', { waitUntil: 'load' });
    expect(res.status()).toBe(404);
    await expect(page.locator('.nav-wrap .logo-mark')).toBeVisible();
    // EN copy is the default when no locale prefix in path.
    await expect(page.locator('#err-title')).toHaveText("This page doesn't exist.");
  });

  test('/ja/missing-page swaps title to Japanese', async ({ page }) => {
    await page.goto('/ja/missing-page', { waitUntil: 'load' });
    await expect(page.locator('#err-title')).toHaveText('ページが見つかりません。');
  });

  test('/zh/missing-page swaps title to Simplified Chinese', async ({ page }) => {
    await page.goto('/zh/missing-page', { waitUntil: 'load' });
    await expect(page.locator('#err-title')).toHaveText('页面不存在。');
  });
});

// ── 5) Admin pages require auth ──
test.describe('admin auth gate', () => {
  // Each admin page checks for a logged-in user on load and redirects to /auth.html
  // if missing. We don't have a test user — we just verify the redirect happens.
  const ADMIN_PAGES = ['/en/admin/', '/en/admin/leads', '/en/admin/reports', '/en/admin/insights', '/en/admin/transactions', '/en/admin/users', '/en/admin/aggregators', '/en/admin/companies', '/en/admin/audit', '/en/admin/waitlist', '/en/admin/pipeline', '/en/admin/health', '/en/admin/config', '/en/admin/funnel', '/en/admin/crm', '/en/admin/chains', '/en/admin/transcripts', '/en/admin/geo', '/en/admin/access'];
  for (const path of ADMIN_PAGES) {
    test(`${path} redirects unauthenticated users`, async ({ page }) => {
      await page.goto(path, { waitUntil: 'load' });
      // Allow up to 6s for kiraAuth to boot + redirect. Admin JS sets
      // window.location.href = '/auth.html' — but cleanUrls:true in vercel.json
      // strips the .html, so the final URL is /auth (no extension). Accept both.
      await page.waitForURL(/\/auth(\.html)?(\?|$|\/)/, { timeout: 6_000 }).catch(() => {});
      // Pass condition: either redirected, OR we're still on the admin page
      // but the gate hasn't fired yet (false positive risk is low — the gate is
      // synchronous after kiraAuth resolves).
      const url = page.url();
      const onAuth  = /\/auth(\.html)?(\?|$|\/)/.test(url);
      const onAdmin = url.includes(path);
      expect(onAuth || onAdmin, `unexpected URL ${url}`).toBe(true);

      // Critically: if we're still on /admin, the page must NOT have rendered
      // any actual lead/report/insight data (that would mean the gate failed).
      if (onAdmin) {
        // Wait briefly to make sure no data leaks in.
        await page.waitForTimeout(800);
        const hasTable = await page.locator('.admin-table').count();
        expect(hasTable).toBe(0);
      }
    });
  }
});

// ── 6) Public APIs return JSON, not HTML 404 ──
// /api/preview-html must never serve a whole report, even if the bucket holds one. These made-up pages have no executive
// summary, so the picker falls back to the first 5 (the curated choice: tests/preview-pages.test.mjs). Pure function, no network.
test.describe('report preview slicing', () => {
  const doc = (n, tag = 'div') => '<html><head><style>.page{}</style></head><body>\n' +
    Array.from({ length: n }, (_, i) => `<${tag} class="page"><div class="page-inner">PAGE-${i + 1}</div></${tag}>`).join('\n') +
    '\n</body></html>';

  test('keeps the first 5 pages and drops the rest', () => {
    const out = limitPreviewPages(doc(9));
    expect(out).toContain('PAGE-5');
    expect(out).not.toContain('PAGE-6');
    expect(out).toContain('<style>');
    expect(out.trim().endsWith('</html>')).toBe(true);
  });

  test('keeps every page of a preview of 5 pages or fewer', () => {
    for (const n of [5, 2]) expect(limitPreviewPages(doc(n)).match(/PAGE-\d/g)).toEqual(Array.from({ length: n }, (_, i) => `PAGE-${i + 1}`));
  });

  test('counts <section> pages and divider pages too', () => {
    expect(limitPreviewPages(doc(7, 'section'))).not.toContain('PAGE-6');
    const divider = doc(7).replace('class="page"', 'class="page divider-page"');
    expect(limitPreviewPages(divider)).not.toContain('PAGE-6');
  });

  test('does not mistake page-inner or page-header for a page', () => {
    const one = '<div class="page-inner"><div class="page-header">x</div></div>';
    const out = limitPreviewPages('<body>' + `<div class="page">${one}</div>`.repeat(5) + '</body>');
    expect(out.split(one).length - 1).toBe(5);   // counted as 5 pages, not 15
  });
});

test.describe('public APIs', () => {
  test('/api/library-list returns JSON', async ({ request }) => {
    const r = await request.get('/api/library-list?locale=en&limit=4');
    // 200 if DB is migrated; 500 if not — both are valid "API exists" outcomes.
    expect(r.status()).toBeLessThan(600);
    const ct = r.headers()['content-type'] || '';
    expect(ct).toContain('application/json');
  });

  test('/api/library-list?q= finds reports by code prefix', async ({ request }) => {
    const r = await request.get('/api/library-list?locale=en&q=VN&limit=4');
    expect(r.status()).toBe(200);
    const { items } = await r.json();
    expect(items.length).toBeGreaterThan(0);
    for (const it of items) expect(it.code).toMatch(/^VN-/);
  });

  // Sprint S5 — library filters by investor stage + report type.
  test('/api/library-list accepts ?stage=ENT', async ({ request }) => {
    const r = await request.get('/api/library-list?locale=en&stage=ENT&limit=4');
    expect(r.status()).toBe(200);
    expect(r.headers()['content-type'] || '').toContain('application/json');
    const body = await r.json();
    expect(Array.isArray(body.items)).toBe(true);
    for (const it of body.items) expect(it.stage).toBe('ENT');
  });

  test('/api/library-list accepts ?analysis=market_assessment', async ({ request }) => {
    const r = await request.get('/api/library-list?locale=en&analysis=market_assessment&status=all&limit=4');
    expect(r.status()).toBe(200);
    const body = await r.json();
    expect(Array.isArray(body.items)).toBe(true);
    for (const it of body.items) expect(it.analysis).toBe('market_assessment');
    expect(typeof body.facets.analyses).toBe('object');
  });

  test('/api/library-list accepts ?type=D', async ({ request }) => {
    const r = await request.get('/api/library-list?locale=en&type=D&limit=4');
    expect(r.status()).toBe(200);
    expect(r.headers()['content-type'] || '').toContain('application/json');
    const body = await r.json();
    expect(Array.isArray(body.items)).toBe(true);
    for (const it of body.items) expect(it.type).toBe('D');
  });

  test('/api/insights-list returns JSON', async ({ request }) => {
    const r = await request.get('/api/insights-list?locale=en&limit=4');
    expect(r.status()).toBeLessThan(600);
    const ct = r.headers()['content-type'] || '';
    expect(ct).toContain('application/json');
  });

  test('/api/leads rejects GET (POST only)', async ({ request }) => {
    const r = await request.get('/api/leads');
    expect(r.status()).toBe(405);
  });

  // Sprint S5 — subscription waitlist.
  test('/api/waitlist rejects GET (POST only)', async ({ request }) => {
    const r = await request.get('/api/waitlist');
    expect(r.status()).toBe(405);
  });

  // Honeypot path: exercises the handler + email-helper import without writing a row.
  test('/api/waitlist POST honeypot path returns 200 JSON', async ({ request }) => {
    const r = await request.post('/api/waitlist', {
      data: { email: 'ci@example.com', plan: 'month', hp: 'bot' },
      headers: { 'Content-Type': 'application/json' }
    });
    expect(r.status()).toBe(200);
    const body = await r.json();
    expect(body.ok).toBe(true);
  });

  test('/api/admin-waitlist rejects unauthenticated', async ({ request }) => {
    const r = await request.get('/api/admin-waitlist');
    expect(r.status()).toBe(401);
  });

  // Coming-soon topics (migration 027): search fallback, request form, topic page.
  test('/api/topic-request rejects GET and accepts the honeypot path', async ({ request }) => {
    expect((await request.get('/api/topic-request')).status()).toBe(405);
    const r = await request.post('/api/topic-request', {
      data: { email: 'ci@example.com', keyword: 'ci probe', hp: 'bot' },
      headers: { 'Content-Type': 'application/json' }
    });
    expect(r.status()).toBe(200);
    expect((await r.json()).ok).toBe(true);
  });

  // S16: Resend bounce/complaint webhook. Unsigned calls must be refused before anything is stored.
  test('/api/email-webhook rejects GET and unsigned POST', async ({ request }) => {
    expect((await request.get('/api/email-webhook')).status()).toBe(405);
    const r = await request.post('/api/email-webhook', {
      data: { type: 'email.bounced', data: { to: ['ci@example.com'] } },
      headers: { 'Content-Type': 'application/json' }
    });
    expect(r.status()).toBe(400);
  });

  // S17: ad attribution export is admin-only; the privacy notice the footer links to must exist in every locale.
  test('/api/admin-ads-conversions requires admin auth', async ({ request }) => {
    expect((await request.get('/api/admin-ads-conversions')).status()).toBe(401);
  });

  for (const loc of ['en', 'ja', 'ko', 'zh']) {
    test(`/${loc}/privacy loads`, async ({ page }) => {
      const r = await page.goto(`/${loc}/privacy`);
      expect(r.status()).toBe(200);
      await expect(page.locator('h1')).toHaveText({ en: 'Privacy', ja: 'プライバシー', ko: '개인정보', zh: '隐私' }[loc]);
    });
  }

  // S21: the Google Ads Editor file is admin-only.
  test('/api/admin-ads-campaign requires admin auth', async ({ request }) => {
    expect((await request.get('/api/admin-ads-campaign')).status()).toBe(401);
  });

  // S19: terms of sale exist in every locale; checkout is closed by default (config checkout.single_report_enabled).
  for (const loc of ['en', 'ja', 'ko', 'zh']) {
    test(`/${loc}/terms loads`, async ({ page }) => {
      const r = await page.goto(`/${loc}/terms`);
      expect(r.status()).toBe(200);
      await expect(page.locator('h1')).toHaveText({ en: 'Terms', ja: '利用規約', ko: '이용약관', zh: '服务条款' }[loc]);
    });
  }

  // S19 follow-up: transcript checkout + the public "what can be bought" switch.
  test('/api/checkout-status reports what can be bought', async ({ request }) => {
    const r = await request.get('/api/checkout-status');
    expect(r.status()).toBe(200);
    const b = await r.json();
    expect(typeof b.report.enabled).toBe('boolean');
    // Each item has its own price (api/_lib/pricing.js): the lowest and highest on sale, and "from–to" as text.
    expect(b.report.from).toBeGreaterThan(0);
    expect(b.report.to).toBeGreaterThanOrEqual(b.report.from);
    expect(b.report.price).toBe(`${b.report.from}–${b.report.to}`);
    expect(typeof b.transcript.enabled).toBe('boolean');
    expect(b.transcript.price).toBe(b.transcript.from);
    expect(b.transcript.from).toBeGreaterThan(0);
  });

  test('/api/transcript-buy answers 405 to GET and refuses create for an unknown transcript', async ({ request }) => {
    expect((await request.get('/api/transcript-buy')).status()).toBe(405);
    const r = await request.post('/api/transcript-buy?action=create', { data: { slug: 'no-such-transcript', locale: 'en' } });
    expect([403, 404]).toContain(r.status());
  });

  test('/api/transcript-content refuses a reader who is not signed in', async ({ request }) => {
    expect((await request.get('/api/transcript-content?slug=anything-here')).status()).toBe(401);
  });

  // S7: the Month subscription.
  test('/api/subscription needs a signed-in reader', async ({ request }) => {
    expect((await request.get('/api/subscription')).status()).toBe(401);
    expect((await request.post('/api/subscription?action=create', { data: { locale: 'en' } })).status()).toBe(401);
    expect((await request.post('/api/subscription?action=cancel')).status()).toBe(401);
  });

  test('/api/library-pdf needs a signed-in reader', async ({ request }) => {
    expect((await request.get('/api/library-pdf?slug=anything-here')).status()).toBe(401);
  });

  test('/api/library-exhibits needs a signed-in reader', async ({ request }) => {
    expect((await request.get('/api/library-exhibits?slug=anything-here&format=xlsx')).status()).toBe(401);
  });

  test('/api/checkout-status includes the Month plan', async ({ request }) => {
    const b = await (await request.get('/api/checkout-status')).json();
    expect(typeof b.subscription.enabled).toBe('boolean');
    expect(b.subscription.price).toBe(149);
    expect(typeof b.annual.enabled).toBe('boolean');
    expect(b.annual.price).toBe(1190);
  });

  for (const loc of ['en', 'ja', 'ko', 'zh']) {
    test(`/${loc}/subscription loads`, async ({ page }) => {
      const r = await page.goto(`/${loc}/subscription`);
      expect(r.status()).toBe(200);
      await expect(page).toHaveTitle(/Subscription/);
    });
  }

  test('/api/library-buy create is refused without the buyer\'s consent, or while checkout is off', async ({ request }) => {
    const r = await request.post('/api/library-buy?action=create', { data: { slug: 'no-such-report', locale: 'en' } });
    expect([400, 403]).toContain(r.status());
    expect(['consent_required', 'checkout_closed']).toContain((await r.json()).error);
  });

  test('/api/topic-search returns an items array; short queries are empty', async ({ request }) => {
    const short = await request.get('/api/topic-search?q=ab');
    expect(short.status()).toBe(200);
    expect((await short.json()).items).toEqual([]);
    const r = await request.get('/api/topic-search?q=vietnam%20retail');
    expect(r.status()).toBe(200);
    expect(Array.isArray((await r.json()).items)).toBe(true);
  });

  // unmet:false never writes; nonsense matches nothing, so this leaves no row behind.
  test('/api/library-list: default is published only; status=all appends coming-soon topics', async ({ request }) => {
    const d = await (await request.get('/api/library-list?limit=3')).json();
    expect(d.items.every((i) => !i.soon)).toBe(true);
    expect(d.facets.totalSoon).toBeUndefined();   // the insights page relies on the published-only default
    const a = await (await request.get('/api/library-list?status=all&limit=3')).json();
    expect(a.total).toBeGreaterThanOrEqual(d.total);
    expect(a.facets.totalPublished).toBe(d.total);
    test.skip(!a.facets.totalSoon, 'no queued topics');
    expect(a.total).toBe(d.total + a.facets.totalSoon);
    const s = await (await request.get('/api/library-list?status=soon&limit=3')).json();
    expect(s.items.length).toBeGreaterThan(0);
    expect(s.items.every((i) => i.soon === true && i.slug && i.title)).toBe(true);
  });

  test('library lists coming-soon topics under their own availability; the All view shows a few of each kind', async ({ page, request }) => {
    const a = await (await request.get('/api/library-list?status=all&limit=1')).json();
    test.skip(!a.facets.totalSoon, 'no queued topics');
    await page.goto('/en/library?status=soon');
    await expect(page.locator('.soonrow').first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('.lrow:not(.soonrow)')).toHaveCount(0);
    await page.goto('/en/library');
    await expect(page.locator('.lrow:not(.soonrow)').first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('.lib2-sec[data-kind="report"]')).toBeVisible();
    await page.locator('.lib2-side input[data-filter="status"][value="soon"]').click();
    await expect(page).toHaveURL(/status=soon/);
    await expect(page.locator('.lib2-active button')).toHaveText('Coming soon');
    await expect(page.locator('.lrow:not(.soonrow)')).toHaveCount(0);
  });

  test('library search box: suggestions, a pick sets exact filters, back returns', async ({ page }) => {
    await page.goto('/en/library');
    await expect(page.locator('.lrow').first()).toBeVisible({ timeout: 15000 });
    await page.locator('#lib-search').pressSequentially('viet', { delay: 40 });
    await page.locator('.r-suggest [role="option"]', { hasText: 'Vietnam' }).first().click();
    await expect(page).toHaveURL(/country=vietnam/);
    await expect(page.locator('.lib2-active button').first()).toContainText('Vietnam');
    await page.goBack();
    await expect(page).not.toHaveURL(/country=/);
    await expect(page.locator('.lib2-active button')).toHaveCount(0);
  });

  // The firewall allows a limited number of /api calls a minute per visitor, so the page must be sparing and must survive a 429. Answers are made up here.
  async function fakeLibrary(page) {
    const calls = { list: 0, suggest: 0, block: 0 };
    const item = (i) => ({ kind: 'report', slug: 'r' + i, title: 'Report ' + i, country: 'Vietnam', industry: 'Coffee', year: 2026, cover: {} });
    await page.route('**/api/library-list?*', (r) => {
      calls.list++;
      if (calls.block > 0) { calls.block--; return r.fulfill({ status: 429, headers: { 'retry-after': '1' }, body: 'Too Many Requests' }); }
      return r.fulfill({ json: { items: [1, 2, 3].map(item), total: 50, facets: { products: { report: 50, interview: 9 }, countries: { vietnam: 50 } }, fixed: {}, nearest: [] } });
    });
    await page.route('**/api/library-suggest?*', (r) => { calls.suggest++; return r.fulfill({ json: { items: [{ t: 'product', key: 'coffee', label: 'Coffee', n: 9 }, { t: 'product', key: 'coffee machines', label: 'Coffee machines', n: 4 }] } }); });
    await page.goto('/en/library');
    await expect(page.locator('.lrow')).toHaveCount(3);
    return calls;
  }
  test('library page: typing on, back and a product choice reuse the answers it has', async ({ page }) => {
    const calls = await fakeLibrary(page);
    const input = page.locator('#lib-search'), opt = page.locator('.r-suggest [role="option"]');
    await input.pressSequentially('cof', { delay: 20 });
    await expect(opt).toHaveCount(2);
    await input.pressSequentially('fee', { delay: 400 });
    await expect(opt).toHaveCount(2);
    expect(calls.suggest).toBe(1);
    await page.keyboard.press('Escape');
    await page.locator('.lib2-side input[data-filter="product"][value="report"]').click();
    await expect(page).toHaveURL(/product=report/);
    await expect.poll(() => calls.list).toBe(2);
    await page.goBack();
    await expect(page).not.toHaveURL(/product=/);
    await page.goForward();
    await expect(page.locator('.lrow')).toHaveCount(3);
    expect(calls.list).toBe(2);
  });
  test('library page: when the site asks to slow down the rows stay and the list comes by itself', async ({ page }) => {
    const calls = await fakeLibrary(page);
    calls.block = 1;
    await page.locator('.lib2-side input[data-filter="product"][value="report"]').click();
    await expect(page.locator('.lib2-wait')).toHaveText('One moment, loading more results.');
    await expect(page.locator('.lrow')).toHaveCount(3);
    await expect(page.locator('.lib2-wait')).toBeHidden({ timeout: 5000 });
    expect(calls.list).toBe(3);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);   // choosing a product does not move the page
    await page.locator('.lib2-side input[data-filter="product"][value="report"]').click();   // unticking it is "All" again
    await expect(page).not.toHaveURL(/product=/);
    await expect(page.locator('.lib2-active button')).toHaveCount(0);
  });

  test('/api/library-list: word order does not matter and a typing mistake is corrected', async ({ request }) => {
    const get = async (q) => (await request.get('/api/library-list?q=' + encodeURIComponent(q))).json();
    const a = await get('vietnam coffee'), b = await get('coffee vietnam'), c = await get('vietnam cofee');
    expect(a.total).toBeGreaterThan(0);
    expect(b.total).toBe(a.total);
    expect(c.total).toBe(a.total);
    expect(c.fixed).toEqual({ cofee: 'coffee' });
    expect((await get('コーヒー')).total).toBeGreaterThan(0);
  });

  test('/api/topic-search POST answers, and a nonsense query yields no topic', async ({ request }) => {
    const r = await request.post('/api/topic-search', {
      data: { q: 'zzqx wvkp', unmet: false }, headers: { 'Content-Type': 'application/json' }
    });
    expect(r.status()).toBe(200);
    expect((await r.json()).items).toEqual([]);
  });

  // S18: a coming-soon topic carries the "ready by" date (eta may be null if it can not be worked out, but the key is there).
  test('/api/topic returns an eta field for a coming-soon topic', async ({ request }) => {
    const found = await (await request.get('/api/topic-search?q=indonesia%20ev%20charging')).json();
    const item = (found.items || [])[0];
    test.skip(!item, 'no coming-soon topic matched the probe query');
    const d = await (await request.get('/api/topic?slug=' + encodeURIComponent(item.slug))).json();
    if (!d.published) expect(d).toHaveProperty('eta');
  });

  test('/api/topic 404s for an unknown slug', async ({ request }) => {
    expect((await request.get('/api/topic?slug=no-such-topic-xyz')).status()).toBe(404);
  });

  test('a coming-soon topic renders as a placeholder report page', async ({ page, request }) => {
    const found = await (await request.get('/api/topic-search?q=convenience%20stores')).json();
    test.skip(!found.items.length, 'no unpublished convenience-store topic left');
    await page.goto('/en/reports/' + found.items[0].slug);
    await expect(page.locator('.cs-cover')).toBeVisible();
    await expect(page.locator('#cs-req form[data-cs-form]')).toHaveCount(1);
    await expect(page.locator('meta[name="robots"][content^="noindex"]')).toHaveCount(1);
  });

  test('/en/pricing has the waitlist form and no per-report price', async ({ page }) => {
    await page.goto('/en/pricing', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#waitlist form#wl-form')).toHaveCount(1);
    await expect(page.locator('#wl-form input[name="email"]')).toHaveCount(1);
    await expect(page.locator('#wl-form input[name="hp"]')).toHaveCount(1);
    // Items are sold one by one (2026-11-27): no plan to pick, only the report code and the licence.
    await expect(page.locator('#wl-form input[name="plan"]')).toHaveCount(0);
    await expect(page.locator('#wl-form input[name="report"]')).toHaveCount(1);
    await expect(page.locator('#wl-form input[name="licence"]')).toHaveCount(3);
    const html = await page.content();
    expect(html).not.toContain('$39');
    expect(html).not.toContain('$149');
    expect(html).not.toContain('1,190');
    await expect(page.locator('#compare table.cmp')).toHaveCount(1);
  });

  test('/api/admin-leads rejects unauthenticated', async ({ request }) => {
    const r = await request.get('/api/admin-leads');
    expect(r.status()).toBe(401);
  });

  test('/api/admin-upload-pdf rejects unauthenticated', async ({ request }) => {
    // POST so the method gate doesn't fire first.
    const r = await request.post('/api/admin-upload-pdf', {
      data: { report_id: '00000000-0000-0000-0000-000000000000', locale: 'en', fileBase64: '' }
    });
    expect(r.status()).toBe(401);
  });

  test('/api/admin-upload-pdf rejects GET', async ({ request }) => {
    const r = await request.get('/api/admin-upload-pdf');
    expect(r.status()).toBe(405);
  });

  test('/api/admin-transactions rejects unauthenticated', async ({ request }) => {
    const r = await request.get('/api/admin-transactions');
    expect(r.status()).toBe(401);
  });

  test('/api/admin-users rejects unauthenticated', async ({ request }) => {
    const r = await request.get('/api/admin-users');
    expect(r.status()).toBe(401);
  });

  test('/api/admin-users and /api/admin-access reject unauthenticated', async ({ request }) => {
    expect((await request.get('/api/admin-users')).status()).toBe(401);
    expect((await request.get('/api/admin-users?page=2&filter=buyers')).status()).toBe(401);
    expect((await request.get('/api/admin-access')).status()).toBe(401);
    expect((await request.get('/api/admin-stats')).status()).toBe(401);
  });

  test('admin API reads and writes all reject unauthenticated', async ({ request }) => {
    test.slow();   // 22 functions one after the other, most of them started cold right after a release
    const gets = ['ads-campaign', 'ads-conversions', 'chains', 'companies', 'config', 'crm', 'funnel', 'geo', 'geo-hits', 'health',
      'insights', 'moves', 'ops', 'prices', 'queue', 'reports', 'topics', 'transactions', 'transcripts'];
    for (const n of gets) expect((await request.get(`/api/admin-${n}`)).status(), n).toBe(401);
    expect((await request.post('/api/admin-access', { data: {} })).status()).toBe(401);
    expect((await request.patch('/api/admin-access', { data: {} })).status()).toBe(401);
    expect((await request.post('/api/admin-wikidata-seed', { data: {} })).status()).toBe(401);
  });

  test('/api/admin-aggregators rejects unauthenticated', async ({ request }) => {
    const r = await request.get('/api/admin-aggregators?kind=submissions');
    expect(r.status()).toBe(401);
  });

  test('/api/admin-audit rejects unauthenticated', async ({ request }) => {
    const r = await request.get('/api/admin-audit');
    expect(r.status()).toBe(401);
  });

  test('/api/admin-companies rejects unauthenticated', async ({ request }) => {
    const r = await request.get('/api/admin-companies');
    expect(r.status()).toBe(401);
  });

  test('/api/admin-config rejects unauthenticated (GET and PATCH)', async ({ request }) => {
    expect((await request.get('/api/admin-config')).status()).toBe(401);
    expect((await request.patch('/api/admin-config', { data: { key: 'search.daily_model_limit', value: 1 } })).status()).toBe(401);
  });

  test('/api/admin-funnel rejects unauthenticated', async ({ request }) => {
    expect((await request.get('/api/admin-funnel')).status()).toBe(401);
  });

  test('/api/notify-chain-published accepts GET/POST only', async ({ request }) => {
    expect((await request.put('/api/notify-chain-published')).status()).toBe(405);
  });

  test('/api/cron-pipeline-watch accepts GET/POST only', async ({ request }) => {
    expect((await request.put('/api/cron-pipeline-watch')).status()).toBe(405);
  });

  test('/api/cron-site-events-retention accepts GET/POST only', async ({ request }) => {
    expect((await request.put('/api/cron-site-events-retention')).status()).toBe(405);
  });

  test('/api/admin-crm rejects unauthenticated', async ({ request }) => {
    expect((await request.get('/api/admin-crm')).status()).toBe(401);
    expect((await request.patch('/api/admin-crm', { data: { email: 'a@b.co', stage: 'won' } })).status()).toBe(401);
    expect((await request.post('/api/admin-crm', { data: { email: 'a@b.co', subject: 's', body: 'b' } })).status()).toBe(401);
  });

  test('/api/track accepts POST only and always answers quietly', async ({ request }) => {
    expect((await request.get('/api/track')).status()).toBe(405);
    expect((await request.post('/api/track', { data: { e: 'pageview', s: 'smoketest01', p: '/en/' } })).status()).toBe(204);
  });

  test('/api/admin-health rejects unauthenticated', async ({ request }) => {
    expect((await request.get('/api/admin-health')).status()).toBe(401);
  });

  test('/api/admin-transcripts rejects unauthenticated (GET and PATCH)', async ({ request }) => {
    expect((await request.get('/api/admin-transcripts')).status()).toBe(401);
    expect((await request.patch('/api/admin-transcripts', { data: { slug: 'x', status: 'retired' } })).status()).toBe(401);
  });

  test('/api/admin-chains rejects unauthenticated (GET and PATCH)', async ({ request }) => {
    expect((await request.get('/api/admin-chains')).status()).toBe(401);
    expect((await request.patch('/api/admin-chains', { data: { country: 'VN', slug: 'x', status: 'draft' } })).status()).toBe(401);
  });

  test('/api/admin-queue rejects unauthenticated (GET and PATCH)', async ({ request }) => {
    expect((await request.get('/api/admin-queue')).status()).toBe(401);
    expect((await request.patch('/api/admin-queue', { data: { id: 'x', action: 'hold' } })).status()).toBe(401);
  });

  // Sprint 8 — internal linking: API must echo relatedInsights[] so the
  // report _view template can render the bottom block.
  test('/api/library-report returns relatedInsights array', async ({ request }) => {
    const r = await request.get('/api/library-report?slug=vietnam-fintech-2026&locale=en');
    expect(r.status()).toBeLessThan(600);
    if (r.ok()) {
      const data = await r.json();
      expect(Array.isArray(data.relatedInsights),
        `relatedInsights should be an array, got ${typeof data.relatedInsights}`
      ).toBe(true);
    }
  });

  // Email helper lives in /api/_lib/. Vercel excludes underscore-prefixed
  // dirs from routing — verify it stays non-public so the import path can
  // never be hit from outside.
  test('/api/_lib/email is NOT a public route', async ({ request }) => {
    const r = await request.get('/api/_lib/email');
    expect(r.status()).toBe(404);
  });

  // /api/leads handles the email side-effect as fire-and-forget — verify the
  // honeypot path (which bots/CI hit) still returns 200 JSON. Using the
  // honeypot field avoids polluting the leads table with CI-generated rows.
  // This also exercises the lead handler's full code path before the insert
  // branch, catching import-time errors in the email helper.
  test('/api/leads POST honeypot path returns 200 JSON', async ({ request }) => {
    const r = await request.post('/api/leads', {
      data: {
        name:  'CI smoke',
        email: 'ci@example.com',
        brief: 'Honeypot — bot filling, not a real lead.',
        hp:    'bot'
      },
      headers: { 'Content-Type': 'application/json' }
    });
    expect(r.status()).toBe(200);
    const ct = r.headers()['content-type'] || '';
    expect(ct).toContain('application/json');
    const body = await r.json();
    expect(body.ok).toBe(true);
    expect(body.id).toBeNull();
  });
});

// ── 6b) Insights pagination — sanity for Sprint 7.1 ──
//
// The /en/insights/ list page now honors ?page=N. We don't assert the pager
// is *visible* (depends on seed-data count vs PAGE_SIZE=12), but we do assert
// the page survives ?page=2 cold-load without crashing, and the API exposes
// `total` so the UI can decide whether to render the pager.
test.describe('insights pagination', () => {
  test('/en/insights/?page=2 loads without JS errors', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const res = await page.goto('/en/insights/?page=2', { waitUntil: 'networkidle' });
    expect(res.status()).toBeLessThan(400);
    await expect(page.locator('.nav-wrap .logo-mark')).toBeVisible();
    expect(errors, `pageerror on ?page=2: ${errors.join(' | ')}`).toEqual([]);
  });

  test('/api/insights-list returns numeric total + accepts offset', async ({ request }) => {
    const r = await request.get('/api/insights-list?locale=en&limit=12&offset=0');
    expect(r.status()).toBeLessThan(600);
    const ct = r.headers()['content-type'] || '';
    expect(ct).toContain('application/json');
    if (r.ok()) {
      const data = await r.json();
      expect(typeof data.total).toBe('number');
      expect(data).toHaveProperty('limit');
      expect(data).toHaveProperty('offset');
    }
  });
});

// ── 7) SEO surface: sitemaps + robots.txt + hreflang ──
//
// These check the SEO entry points crawlers hit on every site discovery.
// If any of them silently breaks, organic traffic collapses without a peep.
test.describe('SEO surface', () => {
  test('/robots.txt is served and points to sitemap', async ({ request }) => {
    const r = await request.get('/robots.txt');
    expect(r.status()).toBe(200);
    const body = await r.text();
    expect(body).toMatch(/User-agent:\s*\*/i);
    expect(body).toMatch(/Sitemap:\s*https?:\/\/[^\s]*sitemap/i);
  });

  test('/sitemap.xml returns a sitemap index', async ({ request }) => {
    const r = await request.get('/sitemap.xml');
    expect(r.status()).toBe(200);
    const ct = r.headers()['content-type'] || '';
    expect(ct).toMatch(/xml/i);
    const body = await r.text();
    expect(body).toContain('<sitemapindex');
    // Must reference all 4 per-locale sitemaps.
    expect(body).toContain('sitemap-en.xml');
    expect(body).toContain('sitemap-ja.xml');
    expect(body).toContain('sitemap-ko.xml');
    expect(body).toContain('sitemap-zh.xml');
  });

  for (const locale of ['en', 'ja', 'ko', 'zh']) {
    test(`/sitemap-${locale}.xml returns a urlset with hreflang annotations`, async ({ request }) => {
      const r = await request.get(`/sitemap-${locale}.xml`);
      expect(r.status()).toBe(200);
      const body = await r.text();
      expect(body).toContain('<urlset');
      // Static pages always present even when DB is empty/unmigrated.
      expect(body).toContain(`/${locale}/library`);
      // Kira Experts landing (S5, replaces the custom-research pages).
      expect(body).toContain(`/${locale}/experts/`);
      expect(body).not.toContain('/custom-research/');
      // hreflang alternates must be declared inline for every URL.
      expect(body).toMatch(/xhtml:link[^>]*hreflang=/);
    });
  }

  test('/en/ has hreflang <link> tags injected by nav.js', async ({ page }) => {
    await page.goto('/en/', { waitUntil: 'domcontentloaded' });
    // <link> tags in <head> are never "visible" (zero rendered size), so
    // wait for 'attached' state instead of the default 'visible'. nav.js
    // injects on DOMContentLoaded, so the element appears in the DOM
    // within a few hundred ms of navigation.
    await page.waitForSelector(
      'link[data-kira-hreflang][hreflang="x-default"]',
      { state: 'attached', timeout: 5_000 }
    );
    const count = await page.locator('link[data-kira-hreflang]').count();
    // 3 locales + 1 x-default = 4 minimum.
    expect(count).toBeGreaterThanOrEqual(4);
  });

  test('/en/ has canonical <link> pointing to prod origin', async ({ page }) => {
    // Tracking params should NOT bleed into canonical — that's the whole
    // point of having one. Hit the page with a utm_source query and
    // assert the canonical strips it.
    await page.goto('/en/?utm_source=smoke-test', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('link[rel="canonical"]', { state: 'attached', timeout: 5_000 });
    const href = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(href).toBe('https://kiraresearch.com/en/');
  });

  test('/en/ has Organization JSON-LD in the served HTML', async ({ page }) => {
    await page.goto('/en/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('script#ld-organization', { state: 'attached', timeout: 5_000 });
    const text = await page.locator('script#ld-organization').textContent();
    expect(text).toBeTruthy();
    const data = JSON.parse(text);
    expect(data['@type']).toBe('Organization');
    expect(data.name).toMatch(/KIRA/i);
  });

  test('/en/reports/<slug> injects OG + Product JSON-LD when data loads', async ({ page }) => {
    // Seeded slug from 002_library.sql. If DB is empty the API 404s and the
    // page enters the 404 branch — in that case the schema injection never
    // runs, so we condition the assertions on the loaded-state breadcrumb.
    await page.goto('/en/reports/vietnam-fintech-2026', { waitUntil: 'networkidle' });
    const loaded = await page.locator('.rd-main').count();
    test.skip(loaded === 0, 'report data not available in this environment');

    // OG tags filled by updateHead()
    const ogUrl = await page.locator('meta[property="og:url"]').getAttribute('content');
    expect(ogUrl).toContain('/en/reports/vietnam-fintech-2026');

    // Product JSON-LD
    await page.waitForSelector('script#ld-product', { state: 'attached', timeout: 5_000 });
    const productText = await page.locator('script#ld-product').textContent();
    const productLd = JSON.parse(productText);
    // The page emits a @graph (Product + Dataset); older shape was a bare Product.
    const product = productLd['@graph'] ? productLd['@graph'].find(n => n['@type'] === 'Product') : productLd;
    expect(product['@type']).toBe('Product');
    // Sprint S5: the single-report Offer is only emitted while
    // PER_REPORT_PURCHASE is on in _view.html (subscription model hides it).
    if (product.offers) expect(product.offers.priceCurrency).toBe('USD');

    // BreadcrumbList JSON-LD
    await page.waitForSelector('script#ld-breadcrumb', { state: 'attached', timeout: 5_000 });
    const crumbText = await page.locator('script#ld-breadcrumb').textContent();
    const crumb = JSON.parse(crumbText);
    expect(crumb['@type']).toBe('BreadcrumbList');
    expect(Array.isArray(crumb.itemListElement)).toBe(true);
  });

  test('/en/insights/<slug> injects OG + Article JSON-LD when data loads', async ({ page }) => {
    await page.goto('/en/insights/vietnam-sme-lending-shift', { waitUntil: 'networkidle' });
    const loaded = await page.locator('.art-hero').count();
    test.skip(loaded === 0, 'insight data not available in this environment');

    const ogType = await page.locator('meta[property="og:type"]').getAttribute('content');
    expect(ogType).toBe('article');

    await page.waitForSelector('script#ld-article', { state: 'attached', timeout: 5_000 });
    const articleText = await page.locator('script#ld-article').textContent();
    const article = JSON.parse(articleText);
    expect(article['@type']).toBe('Article');
    expect(article.headline).toBeTruthy();
  });
});

// ── 9) Company directory — taken off the site (2026-12-17, COMPANY_PAGES_PUBLIC unset) ──
// Pages and APIs answer 410 (noindex) while the switch is off.
test.describe('company directory removed', () => {
  for (const path of ['/en/companies/', '/en/companies/vn/', '/en/companies/jp/', '/en/companies/vn/vn-vingroup-0101231488', '/ja/companies/']) {
    test(`${path} is gone (410)`, async ({ request }) => {
      const r = await request.get(path, { maxRedirects: 0 });
      expect(r.status()).toBe(410);
    });
  }
  for (const path of ['/api/company-list?country=VN&page=1', '/api/company-report?slug=vn-vingroup-0101231488', '/api/company-search-live?q=vingroup&country=VN']) {
    test(`${path} is gone (410)`, async ({ request }) => {
      expect((await request.get(path)).status()).toBe(410);
    });
  }
});

// ── 10) Mobile viewport sanity — Phase 10.1 ──
//
// We don't replace Lighthouse here — that's an owner-run audit step. These
// tests catch regressions that ONLY surface at narrow viewports: horizontal
// scroll bleed-through, mobile nav not booting, key elements clipped off.
// Width 375px = iPhone 12 mini / iPhone SE2 = the standard "small modern
// phone" baseline we target.
test.describe('mobile viewport sanity (375×667)', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  const MOBILE_PAGES = [
    '/en/',
    '/en/library',
    '/en/insights/',
    '/en/about',
    '/en/methodology',
    '/en/pricing',
  ];

  for (const url of MOBILE_PAGES) {
    test(`${url} has no horizontal scroll at 375px`, async ({ page }) => {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      // Allow a tiny rounding tolerance — sub-pixel reflow can lie by 1-2px.
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        overflow.scrollWidth - overflow.clientWidth,
        `horizontal overflow on ${url}: scrollWidth=${overflow.scrollWidth} > clientWidth=${overflow.clientWidth}`
      ).toBeLessThanOrEqual(2);
    });
  }

  test('mobile burger menu appears at 375px on /en/', async ({ page }) => {
    await page.goto('/en/', { waitUntil: 'domcontentloaded' });
    // .nav-burger is display:flex below 1180px per kira.css.
    await expect(page.locator('.nav-burger')).toBeVisible();
    // Desktop .nav-links is display:none at this width.
    await expect(page.locator('.nav-wrap .nav-links')).toBeHidden();
  });
});

// ── Library + insights redesign (covers, compact rows) ──
test.describe('library and insights pages', () => {
  for (const locale of ['en', 'ja', 'ko', 'zh']) {
    test(`/${locale}/library renders report rows`, async ({ page }) => {
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(`/${locale}/library`, { waitUntil: 'networkidle' });
      await expect(page.locator('.lrow, .r-empty').first()).toBeVisible();
      expect(errors, errors.join(' | ')).toEqual([]);
    });
    test(`/${locale}/insights/ renders article cards`, async ({ page }) => {
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(`/${locale}/insights/`, { waitUntil: 'networkidle' });
      await expect(page.locator('.ins-feature, .rcard, .r-empty').first()).toBeVisible();
      expect(errors, errors.join(' | ')).toEqual([]);
    });
  }

  test('library filter sheet opens on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/en/library', { waitUntil: 'networkidle' });
    await page.click('[data-open="filters"]');
    await expect(page.locator('.sheet.open .sheet-panel')).toBeVisible();
  });

  test('/api/library-list filters by sector group', async ({ request }) => {
    const r = await request.get('/api/library-list?locale=en&sector=finance&limit=6');
    const body = await r.json();
    expect(typeof body.facets.sectors).toBe('object');
    for (const it of body.items) expect(it.sector).toBe('finance');
  });

  test('/api/library-list items carry a cover field', async ({ request }) => {
    const r = await request.get('/api/library-list?locale=en&limit=4');
    const body = await r.json();
    expect(body.items.length).toBeGreaterThan(0);
    expect('cover' in body.items[0]).toBe(true);
  });

  test('homepage headline numbers come from the live library', async ({ page, request }) => {
    // published reports only: coming-soon topics are not reports yet
    const body = await (await request.get('/api/library-list?locale=en&limit=24&sort=recent&status=published')).json();
    await page.goto('/en/');
    await expect(page.locator('[data-stat="reports"]')).toHaveText(String(body.facets.totalPublished), { timeout: 10000 });
  });

  test('homepage use-case slider renders in every locale', async ({ page }) => {
    for (const locale of ['en', 'ja', 'ko', 'zh']) {
      await page.goto('/' + locale + '/');
      await expect(page.locator('#home-stories .st-card')).toHaveCount(5, { timeout: 10000 });
    }
  });

  test('use-case slider on the library page shows only library cases', async ({ page }) => {
    const want = { library: ['library.html', 15] };
    for (const locale of ['en', 'ja', 'ko', 'zh']) {
      for (const [prod, [path, n]] of Object.entries(want)) {
        await page.goto('/' + locale + '/' + path.replace('.html', ''));
        await expect(page.locator('#home-stories[data-product="' + prod + '"] .st-card')).toHaveCount(n, { timeout: 10000 });
      }
    }
  });

  test('/api/transcript-list returns published transcripts', async ({ request }) => {
    const body = await (await request.get('/api/transcript-list?locale=en')).json();
    expect(Array.isArray(body.items)).toBe(true);
    expect(body.items.length).toBeGreaterThan(0);
    for (const k of ['slug', 'title', 'interview_type', 'market']) expect(k in body.items[0]).toBe(true);
  });

  test('transcript page follows the switch: whole interview when free, opening only when locked', async ({ page, request }) => {
    const { transcript } = await (await request.get('/api/checkout-status')).json();
    const { items } = await (await request.get('/api/transcript-list?locale=en')).json();
    const t = await (await request.get('/api/transcript?slug=' + items[0].slug + '&locale=en')).json();
    expect(t.lockedTurns > 0).toBe(!transcript.free);
    expect(t.sections.reduce((n, s) => n + s.turns.length, 0)).toBe(t.totalTurns - t.lockedTurns);
    await page.goto('/en/experts/transcripts/' + items[0].slug);
    await expect(page.locator('.tv-head h1')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#tv-locked')).toHaveCount(transcript.free ? 0 : 1);
    await expect(page.locator('#tv-buy')).toHaveCount(0);
  });

  test('/api/transcript-content needs a signed-in reader', async ({ request }) => {
    const r = await request.get('/api/transcript-content?slug=vn-auto-battery-channel-2026');
    expect(r.status()).toBe(401);
  });

  test('/en/experts/transcripts/ lists transcripts', async ({ page }) => {
    await page.goto('/en/experts/transcripts/');
    await expect(page.locator('.lrow').first()).toBeVisible({ timeout: 10000 });
  });
});

// ── Kira Chain: taken off the site (2026-12-17, COMPANY_PAGES_PUBLIC unset) ──
test.describe('Kira Chain removed', () => {
  for (const path of ['/en/chain/', '/en/chain/vn/coffee']) {
    test(`${path} is gone (410)`, async ({ request }) => {
      expect((await request.get(path, { maxRedirects: 0 })).status()).toBe(410);
    });
  }
  test('chain APIs are gone (410)', async ({ request }) => {
    expect((await request.get('/api/chain-search')).status()).toBe(410);
    expect((await request.get('/api/chain?country=vn&slug=coffee')).status()).toBe(410);
  });
});

test.describe('Kira Data (D1)', () => {
  test('/api/econ serves only public sources', async ({ request }) => {
    const body = await (await request.get('/api/econ?country=vietnam')).json();
    expect(body.country.code).toBe('VN');
    expect(body.indicators.length).toBeGreaterThan(5);
    for (const i of body.indicators) expect(body.sources.map((s) => s.key)).toContain(i.source_key);
    expect(body.indicators.some((i) => i.source_key === 'imf_weo')).toBe(false);
  });

  test('/api/econ links come only from public sources (D2)', async ({ request }) => {
    const body = await (await request.get('/api/econ?country=vietnam')).json();
    expect(Array.isArray(body.flows)).toBe(true);
    for (const f of body.flows) {
      expect(body.sources.map((s) => s.key)).toContain(f.source_key);
      expect([f.reporter, f.partner]).toContain('VN');
    }
  });

  test('/api/market-data: segment trade from public sources only (D3)', async ({ request }) => {
    const body = await (await request.get('/api/market-data?report=vietnam-coffee-chains-2026')).json();
    expect(body.country.code).toBe('VN');
    expect(body.profile).toBe('coffee');
    const keys = body.sources.map((s) => s.key);
    for (const t of body.trade) for (const r of t.rows) expect(keys).toContain(r.source_key);
    expect((await request.get('/api/market-data?report=no-such-report-xyz')).status()).toBe(404);
  });

  test('report page shows the economic statistics panel (D3)', async ({ page }) => {
    await page.goto('/en/reports/vietnam-coffee-chains-2026');
    await expect(page.locator('#market-data h2')).toBeVisible({ timeout: 15000 });
  });

  test('company moves are off the site: API, feed and corridor pages answer 410 (2026-12-17)', async ({ request }) => {
    expect((await request.get('/api/moves?host=VN&investor=JP&limit=20')).status()).toBe(410);
    for (const u of ['/en/data/moves', '/ja/data/japan-in-vietnam']) {
      const r = await request.get(u);
      expect(r.status(), u).toBe(410);
      expect(await r.text()).toContain('noindex');
    }
    expect((await request.get('/api/admin-moves')).status()).toBe(401);
  });

  test('/api/econ: file sources add Vietnam trade and FDI by partner (D6)', async ({ request }) => {
    const body = await (await request.get('/api/econ?country=vietnam')).json();
    const sources = new Set(body.flows.map((f) => f.source_key));
    expect(sources.has('vn_customs')).toBe(true);
    const ytd = body.flows.filter((f) => f.product === 'FDI_REG_YTD');
    expect(ytd.length).toBeGreaterThan(0);
    // Year-to-date links all end in the same, latest month.
    expect(new Set(ytd.map((f) => f.period)).size).toBe(1);
  });

  test('moves alerts: sign-up validation, bad link, paid export needs sign-in (D7)', async ({ request }) => {
    expect((await request.get('/api/moves-alert')).status()).toBe(405);
    expect((await request.post('/api/moves-alert', { data: { email: 'not-an-email', host: 'VN' } })).status()).toBe(400);
    expect((await request.post('/api/moves-alert', { data: { email: 'a@example.com' } })).status()).toBe(400);
    const bad = await request.get('/api/moves-alert?t=deadbeefdeadbeefdeadbeef&a=confirm', { maxRedirects: 0 });
    expect(bad.status()).toBe(302);
    expect(bad.headers()['location']).toContain('alert=unknown');
    expect((await request.get('/api/econ-export?country=vietnam')).status()).toBe(401);
  });

  test('data pages that pass the data check are in the sitemap and indexable (D7)', async ({ request }) => {
    const xml = await (await request.get('/sitemap-en.xml')).text();
    expect(xml).toContain('https://kiraresearch.com/en/data/vietnam');
    expect((await (await request.get('/api/econ?country=vietnam')).json()).indexable).toBe(true);
  });

  test('/api/econ rejects an unknown market', async ({ request }) => {
    expect((await request.get('/api/econ?country=atlantis')).status()).toBe(404);
  });

  test('data index and country page render; indexed only when the data check passes (D7)', async ({ page }) => {
    await page.goto('/en/data/');
    await expect(page.locator('#dd-bubble')).toBeVisible({ timeout: 15000 });
    await page.goto('/ja/data/vietnam');
    await expect(page.locator('.ed-head h1')).toContainText('ベトナム', { timeout: 10000 });
    await expect(page.locator('.ed-tile').first()).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index, follow');
    await page.goto('/en/data/taiwan');   // no public indicators for Taiwan yet
    await expect(page.locator('.ed-head h1')).toBeVisible({ timeout: 10000 });
    expect(await page.locator('meta[name="robots"]').getAttribute('content')).toContain('noindex');
  });

  test('/api/econ-dash: dashboard data from public sources, with daily exchange rates', async ({ request }) => {
    const body = await (await request.get('/api/econ-dash')).json();
    expect(body.countries.length).toBe(15);
    expect(body.compare.VN.gdp_growth.length).toBeGreaterThan(5);
    expect(body.invest.some((s) => s.src === 'aseanstats')).toBe(true);
    expect(body.trade.some((s) => s.reporter === 'VN' && s.partner === 'CN')).toBe(true);
    expect(body.fx.find((f) => f.code === 'JP').last[0]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const s of body.sources) expect(s.key).not.toBe('imf_weo');
  });

  test('data dashboard: one tab per market and the "Investing from" filter', async ({ page }) => {
    await page.goto('/en/data/vietnam?from=CN');
    await expect(page.locator('.dd-tab')).toHaveCount(16, { timeout: 15000 });
    await expect(page.locator('.dd-tab.on')).toHaveText('Vietnam');
    await expect(page.locator('#dd-lens')).toHaveValue('CN');
    await expect(page.locator('#dd-tm')).toBeVisible();
    await expect(page.locator('.dd-tab').first()).toHaveAttribute('href', '/en/data/?from=CN');
  });
});

// ── GEO G0: content pages answer with real HTML, no JavaScript needed ──
// A bot that does not run JS (GPTBot, ClaudeBot, PerplexityBot) must see the title and the text.
test.describe('Server-rendered content pages (raw HTML, bot user agent)', () => {
  const BOT = { 'user-agent': 'GPTBot/1.2 (+https://openai.com/gptbot)' };
  const htmlOf = async (request, path) => {
    const r = await request.get(path, { headers: BOT });
    expect(r.status()).toBe(200);
    return r.text();
  };
  const titleOf = (h) => (h.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
  const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');   // &amp; last, so "&amp;lt;" is not unescaped twice

  test('transcript: title, basis line, dialogue and JSON-LD in the first response', async ({ request }) => {
    const list = await (await request.get('/api/transcript-list?locale=en')).json();
    test.skip(!list.items.length, 'no published transcripts');
    const it = list.items[0];
    const h = await htmlOf(request, `/en/experts/transcripts/${it.slug}`);
    expect(unesc(titleOf(h))).toContain(it.title);
    expect(h).toContain('tv-turn q');
    expect(h).toContain(`<b>${it.format.replace(/&/g, '&amp;')}.</b>`);   // "Modelled interview" label stays visible
    expect(h).toContain(`rel="canonical" id="meta-canonical" href="https://kiraresearch.com/en/experts/transcripts/${it.slug}"`);
    expect(h).toContain('"@type":"Article"');
    expect(h).toContain('"@type":"BreadcrumbList"');
    // The rest is locked: the page says so and holds no more turns than the public API gives.
    const t = await (await request.get(`/api/transcript?slug=${it.slug}&locale=en`)).json();
    expect(h.includes('id="tv-locked"')).toBe(t.lockedTurns > 0);
    expect((h.match(/class="tv-turn q"/g) || []).length).toBe(t.sections.reduce((n, s) => n + s.turns.filter((x) => x.who === 'Q').length, 0));
    const ja = await htmlOf(request, `/ja/experts/transcripts/${it.slug}`);   // falls back to EN text when no JA edition
    expect(ja).toContain('tv-turn q');
  });

  test('insight: full body in the first response', async ({ request }) => {
    const list = await (await request.get('/api/insights-list?locale=en&limit=3')).json();
    test.skip(!list.items.length, 'no published insights');
    const it = list.items[0];
    const h = await htmlOf(request, `/en/insights/${it.slug}`);
    expect(unesc(titleOf(h))).toContain(it.title);
    expect(h).toContain('class="article-body"');
    expect(h).toContain('"@type":"Article"');
    const ja = await htmlOf(request, `/ja/insights/${it.slug}`);
    expect(ja).toContain('class="article-body"');
  });

  test('report: title, summary and key-questions container, no paid text', async ({ request }) => {
    const list = await (await request.get('/api/library-list?locale=en&limit=3')).json();
    const it = list.items[0];
    const h = await htmlOf(request, `/en/reports/${it.slug}`);
    expect(unesc(titleOf(h))).toContain(it.title);
    expect(h).toContain('id="overview"');
    expect(h).toContain('id="key-questions"');
    expect(h).toContain('"@type":"Product"');
    const body = h.split('<!--SSR-->')[1].split('<!--/SSR-->')[0];   // what the server wrote; the page script and the JSON-LD name the class
    expect(body).toContain('id="overview"');
    expect(body).not.toContain('report-full-content');
    const ja = await htmlOf(request, `/ja/reports/${it.slug}`);
    expect(ja).toContain('id="overview"');
  });

  test('coming-soon: title in the first response, noindex unless it is an SEO-test topic', async ({ request }) => {
    const list = await (await request.get('/api/library-list?locale=en&status=soon&limit=3')).json();
    test.skip(!list.items.length, 'no coming-soon topics');
    const it = list.items[0];
    const h = await htmlOf(request, `/en/reports/${it.slug}`);
    expect(unesc(titleOf(h))).toContain(it.title);
    const topic = await (await request.get(`/api/topic?slug=${it.slug}`)).json();
    if (topic.index) expect(h).not.toContain('content="noindex');
    else expect(h).toContain('name="robots" content="noindex,follow"');
  });

  test('unknown slugs are a real 404 (noindex) that still reaches the page script (client shows not found)', async ({ request }) => {
    const r = await request.get('/en/reports/this-report-does-not-exist-xyz', { headers: BOT });
    expect(r.status()).toBe(404);
    expect(r.headers()['x-robots-tag']).toContain('noindex');
    expect(await r.text()).toContain('id="rpt-root"');
  });
});

// ── GEO G4: market hubs + trade pages render real Q&A / practitioner text in the first response ──
test.describe('GEO hubs (raw HTML, bot user agent)', () => {
  const BOT = { 'user-agent': 'GPTBot/1.2 (+https://openai.com/gptbot)' };
  const hubPath = '/en/markets/thailand/data-centres-cloud--data-centres';

  test('segment hub: questions, answers, sources, FAQ JSON-LD, index rule', async ({ request }) => {
    const r = await request.get(hubPath, { headers: BOT });
    test.skip(r.status() === 404, 'hub data not in this environment');
    expect(r.status()).toBe(200);
    const h = await r.text();
    expect(h).toContain('<h1>Thailand Data centres');
    expect(h).toMatch(/<h3>[^<]+\?<\/h3><p>[^<]{40,}/);        // a real question + answer
    expect(h).toContain('Source:');
    expect(h).toContain('"@type":"FAQPage"');
    expect(h).toContain('rel="canonical" id="meta-canonical" href="https://kiraresearch.com' + hubPath + '"');
    expect(h).not.toContain('name="robots" content="noindex');  // >= 1 source and >= 5 answers
    const ja = await (await request.get('/ja/markets/thailand/data-centres-cloud--data-centres', { headers: BOT })).text();
    // Either translated rows qualify (own canonical, indexable) or the URL serves English text out of the index.
    if (/rel="canonical"[^>]*href="https:\/\/kiraresearch\.com\/ja\//.test(ja)) {
      expect(ja).not.toContain('name="robots" content="noindex');
      expect(ja).toContain('<html lang="ja"');
      expect(ja).toContain('hreflang="ja"');
    } else {
      expect(ja).toContain('name="robots" content="noindex,follow"');
      expect(ja).toContain('href="https://kiraresearch.com' + hubPath + '"');
    }
  });

  test('trade page: practitioner claims always carry their basis label', async ({ request }) => {
    const sm = await (await request.get('/sitemap-en.xml')).text();
    const m = sm.match(/<loc>(https:\/\/kiraresearch\.com\/en\/trade\/[a-z0-9-]+\/[a-z0-9-]+)<\/loc>/);
    test.skip(!m, 'no indexable trade page yet');
    const h = await (await request.get(new URL(m[1]).pathname, { headers: BOT })).text();
    expect(h).toContain('geo-claims');
    expect((h.match(/<li>[^<]{30,}<span class="geo-basis">/g) || []).length).toBeGreaterThan(2);
    expect(h).toContain('KIRA field research');
  });
});

test('GEO feed: public JSON with crosswalk, answers and claims (only the agreed columns)', async ({ request }) => {
  const r = await request.get('/api/geo-feed?country=TH');
  expect(r.status()).toBe(200);
  expect(r.headers()['cache-control']).toContain('public');   // Vercel keeps s-maxage for its own cache and does not send it on
  const j = await r.json();
  expect(Array.isArray(j.crosswalk) && Array.isArray(j.answers) && Array.isArray(j.claims)).toBe(true);
  expect(j.generated_at).toBeTruthy();
  expect(j.answers.every((a) => a.country_code === 'TH')).toBe(true);
  if (j.answers.length) expect(Object.keys(j.answers[0]).sort()).toEqual(['answer_short', 'country_code', 'i18n', 'id', 'intent', 'own', 'primary_source', 'question', 'segment_key', 'source_kind', 'source_ref', 'updated_at']);
  if (j.claims.length) expect(j.claims[0].basis_label).toBeTruthy();
  expect((await request.get('/api/geo-feed?country=thailand')).status()).toBe(400);
});

test('GEO measurement: admin AI-visibility endpoint rejects unauthenticated', async ({ request }) => {
  expect((await request.get('/api/admin-geo-hits')).status()).toBe(401);
});

test.describe('GEO admin', () => {
  test('/api/admin-geo requires admin auth', async ({ request }) => {
    expect((await request.get('/api/admin-geo')).status()).toBe(401);
    expect((await request.post('/api/admin-geo', { data: { transcript_slug: 'x-y', posted: true } })).status()).toBe(401);
  });
});

// ── GEO hub v2: index pages, who-decides, llms.txt ──
test.describe('GEO hub v2 (raw HTML, bot user agent)', () => {
  const BOT = { 'user-agent': 'GPTBot/1.2 (+https://openai.com/gptbot)' };

  test('/en/markets and a country page list hubs in the first response', async ({ request }) => {
    const r = await request.get('/en/markets', { headers: BOT });
    expect(r.status()).toBe(200);
    const h = await r.text();
    test.skip(!/<h1>Market facts by country/.test(h) || !/href="\/en\/markets\/[a-z-]+"/.test(h), 'no indexable hubs yet');
    expect(h).toContain('rel="canonical" id="meta-canonical" href="https://kiraresearch.com/en/markets"');
    const m = h.match(/href="(\/en\/markets\/[a-z-]+)"/);
    const c = await (await request.get(m[1], { headers: BOT })).text();
    expect(c).toContain('/markets/');
    expect(c).toMatch(/<h2>[^<]+<\/h2><ul class="geo-list"><li><a href="\/en\/markets\/[a-z-]+\/[a-z0-9-]+"/);
    expect(c).not.toContain('name="robots" content="noindex');
  });

  test('footer links to Market facts; llms.txt points at the hubs', async ({ request }) => {
    const l = await (await request.get('/llms.txt')).text();
    expect(l).toContain('https://kiraresearch.com/en/markets');
    expect(l.split(/\s+/)).not.toContain('https://kiraresearch.com/en/trade');   // there is no trade overview page
    expect(l).toContain('https://kiraresearch.com/en/methodology');
    expect(l).toContain('How to cite');
  });
});

test('top nav has five menus and Contact us; footer has five columns', async ({ page }) => {
  await page.goto('/en/');
  await expect(page.locator('.nav-wrap .kh-btn')).toHaveText(['Reports', 'Industries', 'Markets', 'Insights', 'Who we are']);
  await expect(page.locator('.nav-wrap .nav-cta')).toHaveAttribute('href', '/en/library');
  await expect(page.locator('.kh-top a.kh-top-link')).toHaveText(['Pricing', 'Contact']);
  await expect(page.locator('.kh-top a.nav-profile')).toHaveText('Sign in');   // signed out: words and icon are one link
  await expect(page.locator('.kh-top a.nav-profile')).toHaveAttribute('href', /^\/auth\.html/);
  await expect(page.locator('.kira-footer .footer-col h2')).toHaveCount(5);
  await expect(page.locator('a[href="/en/market-maps"]')).toHaveCount(0);   // market maps removed 2026-12-17
  await expect(page.locator('a[href="/en/data/moves"]')).toHaveCount(0);   // company moves removed 2026-12-17
  for (const h of ['/en/insights', '/en/data/', '/en/markets', '/en/pricing', '/en/terms', '/en/privacy', '/en/refund-policy', '/en/site-map']) {
    expect(await page.locator(`.kira-footer a[href="${h}"]`).count(), h).toBeGreaterThan(0);
  }
});

test('header menu: opens by keyboard, one at a time, Escape closes; search suggests', async ({ page }) => {
  await page.goto('/en/');
  const reports = page.locator('[aria-controls="kh-panel-reports"]'), markets = page.locator('[aria-controls="kh-panel-markets"]');
  await expect(page.locator('#kh-panel-reports')).toBeHidden();
  await reports.press('Enter');
  await expect(reports).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#kh-panel-reports')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#kh-panel-reports')).toBeHidden();
  await expect(reports).toBeFocused();
  await markets.press('Enter');
  await expect(page.locator('#kh-panel-markets')).toBeVisible();
  await expect(page.locator('#kh-panel-reports')).toBeHidden();
  await page.keyboard.press('Escape');
  await page.locator('#kira-search-btn').click();
  await expect(page.locator('#kira-search-input')).toBeFocused();
  await page.locator('#kira-search-input').fill('coffee');
  await expect(page.locator('#kira-search-sug a').first()).toBeVisible();
  await page.locator('#kira-search-input').press('Enter');
  await expect(page).toHaveURL(/\/en\/library\?q=coffee/);
});

test('menu filter links show only what the library has today', async ({ page }) => {
  const facets = { products: { report: 3, market: 2, interview: 0 }, totalSoon: 0, analyses: { route_to_market: 1 }, sectors: { food: 3 }, countries: { vietnam: 3 } };
  await page.route('**/api/library-list?*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], total: 0, facets }) }));
  await page.goto('/en/about');
  const dataset = page.locator('.nav-wrap a[href="/en/library?product=dataset&status=published"]');
  await expect(dataset).toBeHidden();
  await page.locator('[aria-controls="kh-panel-reports"]').click();
  await expect(dataset).toHaveText('Datasets2');
  await expect(page.locator('.nav-wrap a[href="/en/library?product=report&analysis=route_to_market&status=published"]')).toBeVisible();
  await expect(page.locator('.nav-wrap a[href="/en/library?product=interview&status=published"]')).toBeHidden();
  await expect(page.locator('.kira-footer a[href="/en/library?product=dataset&status=published"]')).toHaveText('Datasets');
});

// Every link the header and footer print must answer 200, in each language.
test.describe('header and footer links', () => {
  for (const locale of ['en', 'ja', 'ko', 'zh', 'tw']) {
    test(`/${locale}/ header and footer links answer 200`, async ({ page, request }) => {
      test.setTimeout(120_000);
      await page.goto(`/${locale}/about`);
      await page.locator('.kira-footer').waitFor();
      const hrefs = await page.locator('.kh-top a[href], .nav-wrap a[href], #kira-mobile-nav a[href], .kira-footer a[href]')
        .evaluateAll((els) => els.map((a) => a.getAttribute('href')));
      const urls = [...new Set(hrefs.filter((h) => h.startsWith('/')).map((h) => h.split('#')[0]))];
      expect(urls.length).toBeGreaterThan(20);
      const bad = [];
      for (const url of urls) {
        const status = (await request.get(url)).status();
        if (status !== 200) bad.push(`${status} ${url}`);
      }
      expect(bad).toEqual([]);
    });
  }
});

test('contact form sends to /api/leads', async ({ page }) => {
  let sent;
  await page.route('**/api/leads', async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  await page.goto('/en/contact');
  await page.locator('#contact-form [name="name"]').fill('Smoke Test');
  await page.locator('#contact-form [name="email"]').fill('smoke@example.com');
  await page.locator('#contact-form [name="brief"]').fill('Test message, not sent.');
  await page.locator('#contact-form button').click();
  await expect.poll(() => sent && sent.source).toBe('contact');
  await expect(page.locator('#contact-form .pg-status')).toContainText('has been sent');
});

// ── Market maps: removed from kiraresearch.com (2026-12-17, Paddle review); every URL answers 410 ──
test.describe('market maps', () => {
  test('hub, country hub, map page and list JSON answer 410 Gone with noindex', async ({ request }) => {
    for (const u of ['/en/market-maps', '/en/market-maps/vietnam', '/en/market-maps/vietnam/coffee', '/api/market-maps?type=list']) {
      const r = await request.get(u);
      expect(r.status(), u).toBe(410);
    }
    expect(await (await request.get('/en/market-maps')).text()).toContain('noindex');
  });

  test('buying a list is closed for good', async ({ request }) => {
    const r = await request.post('/api/list-buy?action=create', { data: { slug: 'vietnam/soft-drinks' } });
    expect(r.status()).toBe(410);
    expect((await r.json()).error).toBe('not_available');
  });

  test('download needs a valid token', async ({ request }) => {
    expect((await request.get('/api/list-download?token=nope')).status()).toBe(404);
  });

  test('market-map modules load without parse errors', async () => {
    for (const f of ['market-maps', 'list-buy', 'list-download', 'library-my-purchases', '_lib/market-map/render', '_lib/market-map/gate', '_lib/lists', '_lib/list-source']) {
      await import(`../api/${f}.js`);
    }
  });
});

// ── Admin sidebar + Users page render (auth and API are stubbed in the browser; no secrets needed) ──
test.describe('admin sidebar and users page', () => {
  const stub = async (page) => {
    await page.route('**/auth.js', r => r.fulfill({ contentType: 'text/javascript', body:
      "window.kiraAuth={getUser:async()=>({email:'boss@kira.test'}),signOut(){}};" +
      "window.db={auth:{getSession:async()=>({data:{session:{access_token:'t'}}})}};" }));
    await page.route('**/cdn.jsdelivr.net/**', r => r.fulfill({ contentType: 'text/javascript', body: '' }));
    await page.route('**/api/admin-users*', r => r.fulfill({ json: {
      total: 51, page: 1, per_page: 25, pages: 3, truncated: false, filter: 'all', sort: 'created',
      users: [{ id: 'u1', email: 'a@x.test', created_at: '2026-11-01T00:00:00Z', last_sign_in_at: null, provider: 'google', reports: 1, transcripts: 0, lists: 0,
        purchase_count: 1, refunded_count: 0, total_spend: 31, currency: 'USD', locales_bought: ['en'], guest: false, source: 'google ads' }] } }));
  };

  test('sidebar is grouped, marks the current page and collapses on mobile', async ({ page }) => {
    await stub(page);
    await page.goto('/en/admin/users');
    const side = page.locator('.admin-side');
    await expect(side.locator('.admin-side-title')).toHaveText(['Overview', 'Customers', 'Revenue', 'Content', 'Operations']);
    await expect(side.locator('a.active')).toHaveText('Users');
    await expect(side.locator('#admin-me')).toContainText('boss@kira.test');
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(side.locator('.admin-side-menu')).toBeHidden();
    await side.locator('.admin-side-toggle').click();
    await expect(side.locator('.admin-side-menu')).toBeVisible();
  });

  test('users page lists accounts with server-side paging', async ({ page }) => {
    await stub(page);
    await page.goto('/en/admin/users');
    await expect(page.locator('.adm-table tbody tr')).toHaveCount(1);
    await expect(page.locator('.adm-table')).toContainText('a@x.test');
    await expect(page.locator('#count')).toHaveText(/51 ACCOUNTS/);
    await expect(page.locator('.adm-pager')).toContainText('Page 1 / 3');
  });
});

// ── Mobile header: the burger must stay on screen and the page must not scroll sideways ──
// (the language row used to push the burger out of view below ~500px)
test.describe('mobile header fits the viewport', () => {
  for (const w of [360, 390, 430, 768]) {
    for (const url of ['/en/', '/ja/']) {
      test(`${url} at ${w}px: burger visible, no horizontal scroll`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: 800 });
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        const burger = page.locator('#kira-nav-burger');
        await expect(burger).toBeVisible();
        const box = await burger.boundingBox();
        expect(box.x + box.width).toBeLessThanOrEqual(w);
        await burger.click();
        await expect(page.locator('#kira-mobile-nav')).toHaveClass(/open/);
        const widths = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
        expect(widths.sw).toBeLessThanOrEqual(widths.iw);
      });
    }
  }
});

// /auth: Back returns to the reader's language home (not the site root)
test('/auth?lang=ja Back goes to /ja/', async ({ page }) => {
  await page.goto('/auth.html?lang=ja', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.footer-note a')).toHaveAttribute('href', '/ja/');
});
