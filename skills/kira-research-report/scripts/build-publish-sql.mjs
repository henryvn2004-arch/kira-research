#!/usr/bin/env node
// Build the publish SQL (batch_runner.md 5.3a) for one report from its files:
//   outputs/batch/<id>/naming.json + <locale>.html for each locale.
// Replaces the per-topic _build_<id>_sql.mjs scripts.
//
// Usage:
//   node skills/kira-research-report/scripts/build-publish-sql.mjs --id 2026-vn-coffee-chains \
//     [--langs "en ja ko zh"] [--chart-page 18] [--price 49] > /tmp/insert.sql
//   --price: default comes from the effort rule in api/_lib/pricing.js reportPrice():
//            (18 + 0.8 x pages + 0.5 x exhibits) x rarity x freshness, $31-78, whole dollars, never ending in 9.
//            exhibits = the count in outputs/batch/<id>/exhibits.json when it exists (also stored in living_reports.exhibits),
//            otherwise estimated from the pages; --rarity 1.0-1.3 (default 1.0); a new report is fresh (freshness 1.0).
//
// - title    <- <title> of each locale's HTML
// - eyebrow  <- naming.eyebrow[locale]
// - preview  <- lede (hook page kicker + takeaway), 2 paragraphs (hook page cards),
//               optional chart from --chart-page (a 3-bar exhibit; omitted without it),
//               hook = the cover subtitle of that locale (only when naming.json has a hook)
// - toc      <- chapter rows of the Contents pages
// - living_reports fields <- naming.json
// pdf_url is computed inside the SQL as <report_id>/<locale>.pdf.
// Prints SQL on stdout and a one-line summary on stderr. Exit 2 = missing input.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reportPrice } from '../../../api/_lib/pricing.js';
import { cleanLede } from '../../../api/_lib/lede.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const id = arg('id');
if (!id) { console.error('usage: build-publish-sql.mjs --id <queue id> [--langs "en ja ko zh"] [--chart-page N]'); process.exit(2); }
const langs = (arg('langs', 'en ja ko zh')).split(/\s+/).filter(Boolean);
const chartPage = arg('chart-page') ? Number(arg('chart-page')) : null;
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../outputs/batch', id);
const need = f => { const p = path.join(dir, f); if (!fs.existsSync(p)) { console.error('missing ' + p); process.exit(2); } return fs.readFileSync(p, 'utf8'); };

const naming = JSON.parse(need('naming.json'));
// &amp; goes last so that "&amp;lt;" decodes once, to "&lt;", not twice.
const decode = s => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, "'").replace(/&amp;/g, '&');
const text = h => decode(h.replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
// Dropping source tags can leave the ";" that joined two of them ("…50 kW or faster;."): remove it.
const noTags = s => s.replace(/\s*\[[^\]]*\]/g, '').replace(/\s*[;；]\s*(?=[.,。、，；：]|$)/g, '').replace(/\s+([,.;:。、，；：])/g, '$1').trim();
// Japanese and Chinese are set without spaces next to CJK characters or punctuation.
const cjkTight = s => s.replace(/([\u3000-\u9fff\uff00-\uffef])\s+/g, '$1').replace(/\s+([\u3000-\u9fff\uff00-\uffef])/g, '$1');
const q = s => '$kbat$' + s + '$kbat$';
const splitPages = h => h.split(/(?=<div class="page[" ])/).slice(1);

function extract(loc) {
  // Drop HTML comments: the page template's layout comment holds sample markup (<div class="commentary"><p>…</p>)
  // that would otherwise be read as the preview paragraphs.
  // Repeat until nothing changes, so a nested comment cannot leave a new "<!--" behind.
  let html = need(loc + '.html');
  for (let prev; prev !== html;) { prev = html; html = html.replace(/<!--[\s\S]*?-->/g, ''); }
  const pages = splitPages(html);
  const title = text((html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
  if (!title) throw new Error(loc + ': empty <title>');

  // hook page = first exhibit page (executive summary p1)
  const hook = pages.find(p => /^<div class="page exhibit-page/.test(p));
  if (!hook) throw new Error(loc + ': no exhibit page for the hook');
  const kicker = text((hook.match(/<p class="page-kicker">([\s\S]*?)<\/p>/) || [])[1] || '');
  const take = text((hook.match(/<div class="takeaway">([\s\S]*?)<\/div>/) || [])[1] || '');
  const lede = cleanLede(noTags([kicker, take].filter(Boolean).join(' ')));   // no 'The tension:' kicker label on cards
  const cards = [...hook.matchAll(/<div style="font-size:\s*12\.5px[^"]*">([\s\S]*?)<\/div>/g)].map(m => noTags(text(m[1])));
  // Hook pages with a commentary column instead of cards: take its first two paragraphs.
  const commentary = (hook.match(/<div class="commentary">([\s\S]*?)<\/div>/) || [])[1] || '';
  const paras = [...commentary.matchAll(/<p>([\s\S]*?)<\/p>/g)].map(m => noTags(text(m[1])));
  // Big-number hook pages (no cards, no commentary): the number, its label and its context.
  const bn = (hook.match(/<div class="big-number">([\s\S]*?)<\/div>\s*(?=<div class="exhibit")/) || [])[1] || '';
  const bnPart = c => noTags(text((bn.match(new RegExp(`<div class="${c}">([\\s\\S]*?)</div>`)) || [])[1] || ''));
  const bnPara = [bnPart('value') && bnPart('label') ? `${bnPart('value')}: ${bnPart('label')}.` : '', bnPart('context')].filter(Boolean).join(' ');
  const paragraphs = (cards.length >= 3 ? cards.slice(1, 3) : cards.length ? cards.slice(0, 2) : paras.length ? paras.slice(0, 2) : [bnPara]).filter(Boolean);
  if (!paragraphs.length) throw new Error(loc + ': no preview paragraphs on the hook page (cards, commentary or big number)');

  // contents: every 60px/1fr/80px grid row on the first pages = number / bold title (optional subtitle) / page ref
  const toc = [];
  for (const p of pages.slice(0, 8)) {
    for (const row of p.split(/(?=<div style="display: grid; grid-template-columns: 60px 1fr 80px)/).slice(1)) {
      const mono = [...row.matchAll(/<div class="mono"[^>]*>([^<]*)<\/div>/g)].map(m => text(m[1]));
      const name = (row.match(/<div style="font-family[^>]*>([\s\S]*?)<\/div>/) || [])[1];
      if (mono.length >= 2 && name) toc.push({ num: mono[0], name: text(name), pages: mono[mono.length - 1] });
    }
  }
  if (!toc.length) throw new Error(loc + ': no contents rows found');
  const firstHook = toc.findIndex(r => parseInt(r.pages.replace(/\D/g, ''), 10) >= pages.indexOf(hook) + 1);
  toc.forEach((r, i) => { r.locked = firstHook >= 0 ? i > firstHook : true; });
  if (firstHook >= 0) for (let i = 0; i < firstHook; i++) toc[i].locked = false;

  let chart = null;
  if (chartPage) {
    const p = pages[chartPage - 1];
    if (!p) throw new Error(loc + ': no page ' + chartPage);
    const svg = (p.match(/<svg[\s\S]*?<\/svg>/) || [''])[0];
    const t = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(m => decode(m[1]).trim());
    // bar triples: value, label, share line
    const bars = [];
    for (let i = 0; i + 1 < t.length; i++) {
      const num = parseFloat(t[i].replace(/[^\d.]/g, ''));
      if (/^[\d.,]+\s*[kKmM]?$/.test(t[i]) && !isNaN(num) && t[i + 1] && !/^[\d.,]+\s*[kKmM]?$/.test(t[i + 1])) { bars.push({ value: t[i], label: t[i + 1], n: num }); i++; }
    }
    if (bars.length < 2) throw new Error(loc + ': could not read bars on page ' + chartPage);
    const max = Math.max(...bars.map(b => b.n));
    chart = {
      title: text((p.match(/<div class="exhibit-title">([\s\S]*?)<\/div>/) || [])[1] || ''),
      subtitle: text((p.match(/<div class="exhibit-sub">([\s\S]*?)<\/div>/) || [])[1] || ''),
      bars: bars.map(b => ({ pct: Math.round(100 * b.n / max), label: b.label, value: b.value })),
    };
  }
  const tight = /^(ja|zh)/.test(loc) ? cjkTight : x => x;
  // The one-line hook question is the cover subtitle, so the translators' cover translation is also the hook's.
  let hookLine = null;
  if (naming.hook) {
    hookLine = text((pages[0].match(/<p class="cv-sub">([\s\S]*?)<\/p>/) || [])[1] || '');
    if (!hookLine) throw new Error(loc + ': naming.json has a hook but the cover has no subtitle (cv-sub)');
  }
  return { title, eyebrow: naming.eyebrow[loc], preview: { lede: tight(lede), paragraphs: paragraphs.map(tight), ...(chart ? { chart } : {}), ...(hookLine ? { hook: tight(hookLine) } : {}) }, toc, pageCount: pages.length };
}

const loc = Object.fromEntries(langs.map(l => [l, extract(l)]));
const pageCount = loc.en ? loc.en.pageCount : Object.values(loc)[0].pageCount;
for (const l of langs) if (loc[l].pageCount !== pageCount) { console.error(`${l}: ${loc[l].pageCount} pages vs ${pageCount}`); process.exit(2); }
// Exhibit count: the report's own exhibit data when it exists, else null (the price then uses an estimate, the column stays empty).
let exhibitCount = null;
try {
  const ex = JSON.parse(fs.readFileSync(path.join(dir, 'exhibits.json'), 'utf8'));
  if (Array.isArray(ex.exhibits) && ex.exhibits.length) exhibitCount = ex.exhibits.length;
} catch (_e) { /* no exhibit data for this report */ }
const rarity = arg('rarity') ? Number(arg('rarity')) : 1.0;
const price = arg('price') ? Number(arg('price')) : reportPrice({ pages: pageCount, exhibits: exhibitCount, rarity });

const kw = '[' + naming.keywords.map(q).join(',') + ']';
const tuples = langs.map(l => `(${q(l)}, ${q(loc[l].title)}, ${q(loc[l].eyebrow)}, ${q(JSON.stringify(loc[l].preview))}, ${q(JSON.stringify(loc[l].toc))})`).join(',\n  ');
console.log(`WITH new_report AS (
  INSERT INTO living_reports (slug, code, country, industry, industry_code, stage, report_type, segment, keywords, year, pages, exhibits, rarity, price, currency, status, published_at)
  VALUES (${q(naming.slug)}, ${q(naming.code)}, ${q(naming.country)}, ${q(naming.industry)}, ${q(naming.industry_code)}, ${q(naming.stage)}, ${q(naming.type)}, ${q(naming.segment)}, ARRAY${kw}::text[], ${naming.year}, ${pageCount}, ${exhibitCount == null ? 'NULL' : exhibitCount}, ${rarity}, ${price}, 'USD', 'published', now())
  ON CONFLICT (slug) DO UPDATE SET
    updated_at = now(), published_at = now(), pages = EXCLUDED.pages, exhibits = coalesce(EXCLUDED.exhibits, living_reports.exhibits), status = 'published',
    code = coalesce(living_reports.code, EXCLUDED.code), keywords = EXCLUDED.keywords
  RETURNING id
)
INSERT INTO report_translations (report_id, locale, title, eyebrow, preview, toc, pdf_url, status, published_at)
SELECT new_report.id, t.locale, t.title, t.eyebrow, t.preview::jsonb, t.toc::jsonb,
       new_report.id::text || '/' || t.locale || '.pdf', 'published', now()
FROM new_report
CROSS JOIN (VALUES
  ${tuples}
) AS t(locale, title, eyebrow, preview, toc)
ON CONFLICT (report_id, locale) DO UPDATE SET
  title = EXCLUDED.title, eyebrow = EXCLUDED.eyebrow, preview = EXCLUDED.preview, toc = EXCLUDED.toc,
  pdf_url = EXCLUDED.pdf_url, status = 'published', published_at = now()
RETURNING report_id, locale, title;`);
console.error(`build-publish-sql: ${naming.slug} (${naming.code}) ${pageCount} pages, ${exhibitCount == null ? 'no' : exhibitCount} exhibits, $${price}, locales ${langs.join(',')}, toc ${loc[langs[0]].toc.length} rows${chartPage ? ', chart from page ' + chartPage : ''}`);
