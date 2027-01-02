// Header and footer (public/js/nav.js): every text key exists in every language, and the new pages exist everywhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

const LOCALES = ['en', 'ja', 'ko', 'zh', 'tw'];
const nav = readFileSync('public/js/nav.js', 'utf8');
const keys = [...new Set([...nav.matchAll(/['":](nav|footer)\.([A-Za-z0-9_.]*[A-Za-z0-9])(?=['";])/g)].map((m) => `${m[1]}.${m[2]}`))];
const has = (obj, key) => typeof key.split('.').reduce((o, k) => o?.[k], obj) === 'string';

test('every fixed nav and footer key is translated in all languages', () => {
  assert.ok(keys.length > 30, `only ${keys.length} keys found`);
  for (const loc of LOCALES) {
    const t = JSON.parse(readFileSync(`public/locales/${loc}.json`, 'utf8'));
    assert.deepEqual(keys.filter((k) => !has(t, k) && !has(t.nav || {}, k.slice(4))), [], loc);
  }
});

test('contact, industries and site map exist in all languages', () => {
  for (const loc of LOCALES) {
    for (const page of ['contact', 'industries', 'site-map', 'about', 'methodology', 'terms', 'privacy', 'refund-policy']) {
      const own = existsSync(`public/${loc}/${page}.html`);
      const rewritten = ['terms', 'privacy', 'refund-policy'].includes(page) && existsSync(`public/en/${page}.html`);
      assert.ok(own || rewritten, `${loc}/${page}`);
    }
  }
});

// Runs nav.js against a minimal document and returns the header and footer HTML it builds.
function markup() {
  const built = [];
  const el = () => ({ content: {}, style: {}, dataset: {}, classList: { add() {}, toggle() {} }, setAttribute() {}, appendChild() {},
    set innerHTML(v) { built.push(v); this.firstElementChild = {}; } });
  const document = { readyState: 'complete', cookie: '', documentElement: el(), head: el(), body: { ...el(), children: [], insertBefore() {} },
    createElement: el, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, dispatchEvent() {} };
  const window = { location: { hostname: 'kiraresearch.com', pathname: '/en/', search: '', origin: 'https://kiraresearch.com' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
  try { vm.runInNewContext(nav, { window, document, localStorage: { getItem: () => null, setItem() {} }, CustomEvent: class {}, URLSearchParams }); }
  catch (e) { if (built.length < 2) throw e; }   // the wiring after the insert needs a real page
  return built.join('');
}

const PRODUCT = { 'products.report': 'report', 'products.market': 'dataset', 'products.interview': 'interview' };
const FILTER = { analyses: 'analysis', sectors: 'sector', countries: 'country' };
// The filters that give exactly the number shown beside a link.
function wanted(count) {
  const [group, key] = count.split('.');
  if (count === 'totalSoon') return { status: 'soon' };
  if (PRODUCT[count]) return { product: PRODUCT[count], status: 'published' };
  return { product: 'report', status: 'published', [FILTER[group]]: key };
}

test('a menu link with a number opens the filters that were counted', () => {
  // The numbers are counted over published reports of both kinds; the library asks for the same kinds for product=report.
  assert.ok(nav.includes("/api/library-list?limit=1&product=any&status=published&locale="));
  assert.ok(readFileSync('public/js/library.js', 'utf8').includes("report: 'any', dataset: 'market', interview: 'interview'"));
  const links = [...markup().matchAll(/<a href="([^"]+)"[^>]*? data-count="([^"]+)"/g)];
  assert.ok(links.length > 30, `only ${links.length} counted links found`);
  for (const [, href, count] of links) assert.deepEqual(Object.fromEntries(new URL(href, 'https://x').searchParams), wanted(count), href);
});

test('industries page links and counts use the same filters', () => {
  assert.ok(readFileSync('public/js/industries.js', 'utf8').includes('/api/library-list?limit=1&product=any&status=published&locale='));
  for (const loc of LOCALES) {
    const html = readFileSync(`public/${loc}/industries.html`, 'utf8');
    const links = [...html.matchAll(/<li data-sector="(\w+)">[\s\S]*?href="([^"]+)" data-view/g)];
    assert.equal(links.length, 12, loc);
    for (const [, sector, href] of links) assert.deepEqual(Object.fromEntries(new URL(href.replaceAll('&amp;', '&'), 'https://x').searchParams), wanted('sectors.' + sector), href);
  }
});
