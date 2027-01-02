// The language of the bare address "/" (middleware.js). Order: ?lang=, the language the reader picked in the header (cookie), the
// country, the browser's languages, English. Addresses that carry a language (/en/..., /ja/...) never come here.
// public/_home.html follows the same order without the country, for crawlers and as a fallback.
export const LOCALES = ['en', 'ja', 'ko', 'zh', 'tw'];
export const LOCALE_COOKIE = 'kira_locale';   // set by public/js/nav.js when a reader picks a language, never by a visit
const COUNTRY_LOCALE = { JP: 'ja', KR: 'ko', CN: 'zh', TW: 'tw', HK: 'tw', MO: 'tw' };
const ok = (v) => (LOCALES.includes(v) ? v : '');

export function localeOfCountry(country) { const c = String(country || '').toUpperCase(); return Object.hasOwn(COUNTRY_LOCALE, c) ? COUNTRY_LOCALE[c] : ''; }
// "zh-TW,zh;q=0.9,en;q=0.8" → tw. Chinese of Taiwan, Hong Kong and Macau, or marked Hant, is Traditional; any other Chinese is Simplified.
export function localeOfBrowser(accept) {
  const tags = String(accept || '').slice(0, 300).split(',').map((x, i) => { const [tag, ...p] = x.trim().split(';'); const q = p.map((y) => /^\s*q=([\d.]+)/.exec(y)).find(Boolean); return { tag, q: q ? Number(q[1]) : 1, i }; });
  for (const { tag, q } of tags.sort((a, b) => b.q - a.q || a.i - b.i)) {
    const l = q > 0 && (/^zh-(TW|HK|MO|Hant)/i.test(tag) ? 'tw' : ok(tag.slice(0, 2).toLowerCase()));
    if (l) return l;
  }
  return '';
}
export function pickLocale({ lang, cookie, country, accept } = {}) {
  const picked = new RegExp('(?:^|;\\s*)' + LOCALE_COOKIE + '=([a-z]{2})(?:;|$)').exec(String(cookie || ''));
  return ok(lang) || ok(picked && picked[1]) || localeOfCountry(country) || localeOfBrowser(accept) || 'en';
}
