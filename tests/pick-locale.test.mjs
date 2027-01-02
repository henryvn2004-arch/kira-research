// The language of the bare address "/": order, country map, and that no answer can be stored and served to another reader.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickLocale, localeOfBrowser, localeOfCountry } from '../api/_lib/pick-locale.js';
import middleware from '../middleware.js';

test('order: ?lang=, the reader\'s choice, the country, the browser, English', () => {
  const all = { lang: 'ko', cookie: 'a=1; kira_locale=zh; b=2', country: 'JP', accept: 'fr,tw;q=0.5,en;q=0.4' };
  assert.equal(pickLocale(all), 'ko');
  assert.equal(pickLocale({ ...all, lang: 'xx' }), 'zh');
  assert.equal(pickLocale({ ...all, lang: null, cookie: 'kira_locale=xx; not_kira_locale=ko' }), 'ja');
  assert.equal(pickLocale({ country: 'SG', accept: 'ko-KR,ko;q=0.9,en;q=0.8' }), 'ko');
  assert.equal(pickLocale({ country: 'DE', accept: 'de-DE,de;q=0.9' }), 'en');
  assert.equal(pickLocale(), 'en');
});
test('country map', () => {
  assert.deepEqual(['JP', 'KR', 'CN', 'TW', 'HK', 'MO', 'jp'].map(localeOfCountry), ['ja', 'ko', 'zh', 'tw', 'tw', 'tw', 'ja']);
  assert.deepEqual(['US', 'VN', 'SG', '', null, 'constructor'].map(localeOfCountry), ['', '', '', '', '', '']);
});
test('browser languages: weights count, Traditional and Simplified Chinese are told apart', () => {
  assert.deepEqual(['zh-TW,zh;q=0.9', 'zh-Hant-HK', 'zh-CN', 'zh', 'en;q=0.5,ja;q=0.9', 'fr,ja;q=0', '*'].map(localeOfBrowser), ['tw', 'tw', 'zh', 'zh', 'ja', '', '']);
});
const ask = (url, headers = {}) => middleware(new Request(url, { headers: { host: new URL(url).host, ...headers } }));
test('"/" redirects by country and the answer is never stored; campaign tags stay', () => {
  const r = ask('https://kiraresearch.com/?utm_source=x&lang=', { 'x-vercel-ip-country': 'HK', 'accept-language': 'en' });
  assert.equal(r.status, 307);
  assert.equal(r.headers.get('location'), '/tw/?utm_source=x');
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.equal(ask('https://kiraresearch.com/', { 'x-vercel-ip-country': 'HK', cookie: 'kira_locale=en' }).headers.get('location'), '/en/');
});
test('addresses with a language and crawlers are not redirected', () => {
  for (const p of ['/en/', '/ja/library?product=report', '/en/reports/x']) assert.equal(ask('https://kiraresearch.com' + p, { 'x-vercel-ip-country': 'KR' }).headers.get('location'), null);
  for (const ua of ['Mozilla/5.0 (compatible; Googlebot/2.1)', 'Mozilla/5.0 (compatible; Yeti/1.1)']) assert.equal(ask('https://kiraresearch.com/', { 'x-vercel-ip-country': 'JP', 'user-agent': ua }).headers.get('location'), null);
  assert.ok(ask('https://kiraresearch.com/', { 'x-vercel-ip-country': 'KR', 'user-agent': 'Mozilla/5.0 (Linux; Android 14) NAVER(inapp; search; 2000)' }).headers.get('location') === '/ko/');
});
