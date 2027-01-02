// Header and footer (public/js/nav.js): every text key exists in every language, and the new pages exist everywhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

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
