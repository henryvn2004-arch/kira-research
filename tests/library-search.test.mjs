// Library search in the database (supabase/migrations/093 to 096), run for real in an in-process Postgres on a small made-up library.
// Run: npm run test:unit
import { topicOf } from '../api/_lib/report-kind.js';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { fuzzystrmatch } from '@electric-sql/pglite/contrib/fuzzystrmatch';
import { SECTORS } from '../api/_lib/sectors.js';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const L = ['en', 'ja', 'ko', 'zh', 'tw'];
// product: names in five languages, industry code, countries with a market structure report
const P = {
  coffee: [['Coffee', 'コーヒー', '커피', '咖啡', '咖啡'], 'FNB', 'vietnam japan australia taiwan'],
  'coffee machines': [['Coffee machines', 'コーヒーマシン', '커피머신', '咖啡机', '咖啡機'], 'CPG', 'vietnam japan'],
  tea: [['Tea', '茶', '차', '茶', '茶'], 'FNB', 'japan taiwan'],
  'tea bags': [['Tea bags', 'ティーバッグ', '티백', '茶包', '茶包'], 'FNB', 'japan'],
  beers: [['Beers', 'ビール', '맥주', '啤酒', '啤酒'], 'FNB', 'vietnam thailand japan'],
  'dog toys': [['Dog toys', '犬用おもちゃ', '강아지 장난감', '狗玩具', '狗玩具'], 'CPG', 'australia japan'],
  toys: [['Toys', '玩具', '장난감', '玩具', '玩具'], 'CPG', 'vietnam'],
  tyres: [['Tyres', 'タイヤ', '타이어', '轮胎', '輪胎'], 'AUT', 'thailand vietnam'],
  'auto parts': [['Auto parts', '自動車部品', '자동차 부품', '汽车零部件', '汽車零組件'], 'AUT', 'australia thailand'],
  'office furniture': [['Office furniture', 'オフィス家具', '사무용 가구', '办公家具', '辦公家具'], 'CPG', 'vietnam singapore'],
  cosmetics: [['Cosmetics', '化粧品', '화장품', '化妆品', '化妝品'], 'CPG', 'thailand vietnam japan'],
  'lighting products': [['Lighting products', '照明製品', '조명 제품', '照明产品', '照明產品'], 'MFG', 'vietnam'],
  pumps: [['Pumps', 'ポンプ', '펌프', '泵', '泵浦'], 'MFG', 'japan indonesia'],
  'pump parts': [['Pump parts', 'ポンプ部品', '펌프 부품', '泵配件', '泵浦零件'], 'MFG', 'japan'],
  knives: [['Knives', '包丁・ナイフ', '칼', '刀具', '刀具'], 'CPG', 'japan'],
  'packaging machines': [['Packaging machines', '包装機械', '포장기', '包装机械', '包裝機械'], 'MFG', 'vietnam indonesia'],
  'disposable tableware': [['Disposable tableware', '使い捨て食器', '일회용 식기', '一次性餐具', '一次性餐具'], 'CPG', 'vietnam'],
  'data centre equipment': [['Data centre equipment', 'データセンター機器', '데이터센터 장비', '数据中心设备', '資料中心設備'], 'DCT', 'singapore malaysia'],
  televisions: [['Televisions', 'テレビ', '텔레비전', '电视机', '電視機'], 'DCT', 'japan'],
  spices: [['Spices', '香辛料', '향신료', '香料', '香料'], 'FNB', 'indonesia'],
  condoms: [['Condoms', 'コンドーム', '콘돔', '避孕套', '保險套'], 'HLT', 'vietnam'],
  'distribution boxes': [['Distribution boxes', '分電盤', '분전함', '配电箱', '配電箱'], 'MFG', 'vietnam'],
};
const B = { 'trung nguyên': ['Trung Nguyên', 'FNB', 'vietnam'], toyota: ['Toyota', 'AUT', 'vietnam thailand'], panasonic: ['Panasonic', 'MFG', 'japan vietnam'] };
const COUNTRY = { vietnam: ['ベトナム', '베트남', '越南', '越南'], japan: ['日本', '일본', '日本', '日本'], australia: ['オーストラリア', '호주', '澳大利亚', '澳洲'], taiwan: ['台湾', '대만', '台湾', '台灣'], thailand: ['タイ', '태국', '泰国', '泰國'],
  singapore: ['シンガポール', '싱가포르', '新加坡', '新加坡'], indonesia: ['インドネシア', '인도네시아', '印度尼西亚', '印尼'], malaysia: ['マレーシア', '말레이시아', '马来西亚', '馬來西亞'] };
const TYPE = { 'market-structure': ['market structure', '市場構造', '시장 구조', '市场结构', '市場結構'], 'distributor-selection-kit': ['distributor selection kit', '代理店選定キット', '유통사 선정 키트', '经销商遴选工具包', '經銷商遴選工具組'], 'brand-distribution': ['brand distribution', 'ブランド流通', '브랜드 유통', '品牌分销', '品牌經銷'] };
const cap = (s) => s.replace(/\b\w/g, (x) => x.toUpperCase());

let db;
async function report({ slug, country, industry, code, type = 'M', status = 'published', analysis = null, price = 9, rows = 40, titles, labels, reportCode = null, published = '2027-01-01' }) {
  const { rows: [r] } = await db.query(`insert into living_reports (slug,country,industry,industry_code,report_type,status,analysis,price,year,pages,code,published_at) values ($1,$2,$3,$4,$5,$6,$7,$8,2027,20,$9,$10) returning id`,
    [slug, cap(country), industry, code, type, status, analysis, price, reportCode, published]);
  for (const [i, l] of L.entries()) await db.query(`insert into report_translations (report_id,locale,status,title,preview) values ($1,$2,'published',$3,$4)`,
    [r.id, l, titles[i], JSON.stringify({ ...(labels ? { industry_label: labels[i] } : {}), data_file: { rows } })]);
  return r.id;
}
async function market(key, names, code, country, type, extra = {}) {
  const c = [cap(country), ...COUNTRY[country]], t = TYPE[type];
  return report({ slug: `${country}-${key.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ /g, '-')}-${type}-2027`, country, industry: names[0], code, labels: names,
    titles: L.map((l, i) => (i ? `${c[i]}${i === 1 ? 'の' : i === 2 ? ' ' : ''}${names[i]} 2027: ${t[i]}` : `${c[0]} ${names[0].toLowerCase()} 2027: ${t[0]}`)), ...extra });
}
const search = async (p) => (await db.query('select library_search($1::jsonb) r', [JSON.stringify({ kinds: ['report', 'market', 'interview', 'soon'], limit: 10, ...p })])).rows[0].r;
const slugs = (r) => r.items.map((i) => i.slug);

before(async () => {
  db = new PGlite({ extensions: { pg_trgm, unaccent, fuzzystrmatch } });
  await db.exec(read('./fixtures/library-schema.sql'));
  await db.exec(read('../supabase/migrations/093_library_search.sql'));   // on an empty library: everything below arrives through the triggers
  await db.exec(read('../supabase/migrations/094_library_search_type_only.sql'));
  await db.exec(read('../supabase/migrations/095_library_suggest_counts.sql'));
  for (const [key, [names, code, where]] of Object.entries(P)) for (const c of where.split(' ')) await market(key, names, code, c, 'market-structure', { rows: 30 + key.length * 10 });
  await market('coffee', P.coffee[0], 'FNB', 'vietnam', 'distributor-selection-kit', { rows: 600, price: 25 });
  await market('cosmetics', P.cosmetics[0], 'CPG', 'thailand', 'distributor-selection-kit');
  for (const [key, [name, code, where]] of Object.entries(B)) for (const c of where.split(' ')) await market(key, L.map(() => name), code, c, 'brand-distribution', { price: 29 });
  await market('drones', ['Drones', 'ドローン', '드론', '无人机', '無人機'], 'DCT', 'japan', 'market-structure', { status: 'draft' });
  await report({ slug: 'vietnam-specialty-coffee-2026', country: 'vietnam', industry: 'Coffee', code: 'FNB', type: 'D', analysis: 'market_assessment', price: 58, reportCode: 'VN-FNB-XPL-D26-01',
    titles: ['Vietnam specialty coffee 2026: cafe chains', 'ベトナムのスペシャルティコーヒー2026', '베트남 스페셜티 커피 2026', '越南精品咖啡2026', '越南精品咖啡2026'] });
  await report({ slug: 'vietnam-banking-2026', country: 'vietnam', industry: 'Banking', code: 'FSV', type: 'D', analysis: 'regulatory_climate', price: 62, reportCode: 'VN-FSV-XPL-D26-02',
    titles: ['Vietnam banking 2026: regulatory landscape', 'ベトナムの銀行2026：規制環境', '베트남 은행 2026: 규제 환경', '越南银行业2026：监管环境', '越南銀行業2026：監管環境'] });
  const { rows: [x] } = await db.query(`insert into expert_transcripts (slug,market,industry,status,published_at,price) values ('hotel-buyer-jakarta','Indonesia','Hotels','published','2026-12-01',19) returning id`);
  await db.query(`insert into expert_transcript_translations values ($1,'en','published','What a Jakarta hotel buyer checks first','Hotels'),($1,'ja','published','ジャカルタのホテル購買担当者が最初に確認すること','ホテル')`, [x.id]);
  await db.query(`insert into tax_countries values ('TH','Thailand')`);
  await db.query(`insert into tax_competencies values ('market_assessment','XPL')`);
  const { rows: [i] } = await db.query(`insert into tax_industries (name,sector) values ('Pet care','Consumer & retail') returning id`);
  await db.query(`insert into topics (slug,title,year,country_code,industry_id,competency_key,priority_score,status) values ('thailand-pet-food-2027','Thailand pet food market overview',2027,'TH',$1,'market_assessment',80,'queued')`, [i.id]);
  await db.exec(read('../supabase/migrations/096_library_published_year.sql'));   // last: it has to put right the rows that are there
});
after(() => db.close());

// [what a reader types, slug expected first ('' = nothing exact), slug expected first among the close matches]
const QUERIES = [
  // the searches that failed before
  ['coffee vietnam', 'vietnam-specialty-coffee-2026|vietnam-coffee-'], ['vietnam cofee', 'vietnam-specialty-coffee-2026|vietnam-coffee-'], ['コーヒー', 'vietnam-coffee-|japan-coffee-|australia-coffee-|taiwan-coffee-|vietnam-specialty'],
  // English: word order, plurals, typos, short forms, filler words, other spellings
  ['vn coffee', 'vietnam-specialty-coffee-2026|vietnam-coffee-'], ['coffee market in vietnam', 'vietnam-specialty-coffee-2026|vietnam-coffee-'], ['coffee machine japan', 'japan-coffee-machines-'], ['machine coffee japan', 'japan-coffee-machines-'],
  ['beer', 'vietnam-beers-|thailand-beers-|japan-beers-'], ['thailnad beer', 'thailand-beers-'], ['dog toy', 'australia-dog-toys-|japan-dog-toys-'], ['tires thailand', 'thailand-tyres-'], ['australian automotive parts', 'australia-auto-parts-'],
  ['pump', 'japan-pumps-|indonesia-pumps-'], ['pump parts', 'japan-pump-parts-'], ['knife', 'japan-knives-'], ['tv', 'japan-televisions-'], ['datacenter', 'singapore-data-centre-equipment-|malaysia-data-centre-equipment-'],
  ['distributors of coffee in vietnam', 'vietnam-coffee-distributor-selection-kit-'], ['cosmetics thailand distributor', 'thailand-cosmetics-distributor-selection-kit-'], ['distribution boxes', 'vietnam-distribution-boxes-'],
  ['trung nguyen', 'vietnam-trung-nguyen-'], ['toyota thailand', 'thailand-toyota-'], ['panasonc', 'japan-panasonic-|vietnam-panasonic-'], ['VN-FSV', 'vietnam-banking-2026'], ['banking regulation vietnam', 'vietnam-banking-2026'], ['coff', 'vietnam-|japan-coffee-|australia-coffee-|taiwan-coffee-'],
  ['hotel buyer', 'hotel-buyer-jakarta'], ['pet food thailand', 'thailand-pet-food-2027'],
  // Japanese
  ['ベトナムのコーヒー市場', 'vietnam-specialty-coffee-2026|vietnam-coffee-'], ['ベトナム コーヒー', 'vietnam-specialty-coffee-2026|vietnam-coffee-'], ['タイの化粧品 代理店', 'thailand-cosmetics-distributor-selection-kit-'], ['茶', 'japan-tea-|taiwan-tea-'], ['自動車部品 タイ', 'thailand-auto-parts-'], ['ホテル', 'hotel-buyer-jakarta'],
  // Korean
  ['베트남 커피', 'vietnam-specialty-coffee-2026|vietnam-coffee-'], ['일본 맥주', 'japan-beers-'], ['포장기', 'vietnam-packaging-machines-|indonesia-packaging-machines-'], ['태국 타이어 시장', 'thailand-tyres-'],
  // Chinese, both scripts
  ['越南咖啡', 'vietnam-specialty-coffee-2026|vietnam-coffee-'], ['办公家具', 'vietnam-office-furniture-|singapore-office-furniture-'], ['越南照明市场', 'vietnam-lighting-products-'], ['越南一次性餐具', 'vietnam-disposable-tableware-'], ['泰国汽配', 'thailand-auto-parts-'],
  ['越南 咖啡', 'vietnam-specialty-coffee-2026|vietnam-coffee-'], ['台灣咖啡', 'taiwan-coffee-'], ['汽車零組件', 'australia-auto-parts-|thailand-auto-parts-'], ['日本電視機', 'japan-televisions-'],
  // nothing exact: the nearest items are offered
  ['condom market in australia', '', 'vietnam-condoms-'], ['日本 香辛料', '', 'indonesia-spices-'], ['xyzzyplugh', ''],
];
test(`${QUERIES.length} searches readers make, in five languages`, async (t) => {
  for (const [q, want, near] of QUERIES) await t.test(q, async () => {
    const r = await search({ q }), first = slugs(r)[0] || '';
    if (!want) assert.equal(r.total, 0, `got ${slugs(r)}`);
    else assert.ok(want.split('|').some((w) => first.startsWith(w)), `first is "${first}" of ${slugs(r)}`);
    if (near) assert.ok(r.nearest[0]?.slug.startsWith(near), `nearest: ${r.nearest.map((x) => x.slug)}`);
  });
});
// Only a report type and a country, and no such report is published: the library's items on that country are offered.
const TYPE_ONLY = [
  'distributors vietnam', 'market structure vietnam', 'route to market vietnam', 'country of origin vietnam', 'brand distribution vietnam',
  'ベトナム 代理店', 'ベトナムの市場構造', 'ベトナムの流通ルート', 'ベトナム 原産国', 'ベトナムのブランド流通',
  '베트남 유통사', '베트남 시장 구조', '베트남 유통 경로', '베트남 원산지', '베트남 브랜드 유통',
  '越南经销商', '越南市场结构', '越南 渠道', '越南原产地', '越南品牌分销', '越南經銷商', '越南市場結構', '越南通路', '越南原產地', '越南品牌經銷',
];
test(`${TYPE_ONLY.length} searches for a report type only, before any market report is published`, async (t) => {
  await db.exec("begin; update living_reports set status = 'draft' where report_type = 'M'");
  try {
    for (const q of TYPE_ONLY) await t.test(q, async () => {
      const r = await search({ q });
      assert.equal(r.total, 0, `got ${slugs(r)}`);
      assert.ok(r.nearest.length > 0, 'nothing offered');
      assert.ok(r.nearest.every((i) => i.country.toLowerCase() === 'vietnam'), `nearest: ${r.nearest.map((i) => i.slug)}`);
    });
    for (const q of ['distributors', '代理店', '유통사', '经销商', '經銷商', 'distributors australia']) await t.test(`${q}: no country, or nothing there`, async () => assert.ok((await search({ q })).nearest.length > 0));
  } finally { await db.exec('rollback'); }
});
test('a search for a report type only that finds one report offers the country\'s other items, never the same one twice', async () => {
  const r = await search({ q: 'distributors thailand' });
  assert.deepEqual(slugs(r), ['thailand-cosmetics-distributor-selection-kit-2027']);
  assert.ok(r.nearest.length > 0 && r.nearest.every((i) => i.country.toLowerCase() === 'thailand' && i.slug !== slugs(r)[0]));
});
test('a corrected typing mistake is reported', async () => {
  assert.deepEqual((await search({ q: 'vietnam cofee' })).fixed, { cofee: 'coffee' });
  assert.deepEqual((await search({ q: 'vietnam coffee' })).fixed, {});
});
test('a search for one market holds only that market', async () => {
  for (const i of (await search({ q: 'coffee vietnam' })).items) assert.equal(i.country.toLowerCase(), 'vietnam');
});
test('filters combine with the search; each group is counted under the other filters', async () => {
  const all = await search({ q: 'coffee' }), vn = await search({ q: 'coffee', country: 'vietnam' });
  assert.equal(vn.total, all.facets.countries.vietnam);
  assert.equal(vn.facets.countries.japan, all.facets.countries.japan);   // the market group still offers the other markets
  const kit = await search({ rtype: 'distributor_selection' });
  assert.equal(kit.total, 2);
  assert.equal((await search({ kinds: ['market'], size: '500' })).total, 1);
  assert.equal((await search({ kinds: ['market'], price: '20-39' })).total, 6);
  assert.equal((await search({ industry: 'coffee', country: 'vietnam', kinds: ['market'] })).total, 2);
  assert.ok((await search({ sector: 'auto' })).items.every((i) => /tyres|auto-parts|toyota/.test(i.slug)));
});
test('pages do not overlap and add up to the total', async () => {
  const seen = new Set(); let total;
  for (let offset = 0; ; offset += 10) { const r = await search({ kinds: ['market'], offset }); total = r.total; if (!r.items.length) break; slugs(r).forEach((s) => seen.add(s)); }
  assert.equal(seen.size, total);
});
test('suggestions: products, brands and markets with counts', async () => {
  const s = async (q, loc) => (await db.query('select library_suggest($1,$2) r', [q, loc])).rows[0].r;
  const a = await s('cof', 'en'); assert.equal(a[0].label, 'Coffee'); assert.equal(a[0].t, 'product'); assert.ok(a[0].n >= 5);
  assert.equal((await s('コーヒ', 'ja'))[0].label, 'コーヒー');
  const b = await s('coffee vietnam', 'en'); assert.equal(b[0].country, 'vietnam');
  assert.equal((await s('toyo', 'en')).find((x) => x.label === 'Toyota').t, 'brand');
  assert.equal((await s('viet', 'en'))[0].t, 'country');
  assert.deepEqual(await s('drone', 'en'), []);
});
test('the number beside a suggestion is what a click on it shows, in every language', async () => {
  const seen = { country: 0, product: 0, brand: 0, more: 0 };
  for (const loc of ['en', 'ja', 'ko', 'zh', 'tw']) for (const q of ['viet', 'japan', 'タイ', 'ベトナム', '베트남', '越南', 'cof', 'coffee vietnam', 'コーヒー', '咖啡', '커피', 'toyo', 'ca', 's']) {
    for (const o of (await db.query('select library_suggest($1,$2,40) r', [q, loc])).rows[0].r) {
      const r = await search({ kinds: ['report', 'market', 'interview', 'soon'], sections: 6, locale: loc, ...(o.t === 'country' ? { country: o.key } : { industry: o.key, country: o.country || '' }) });
      assert.equal(o.n, r.total, `${loc} "${q}": ${JSON.stringify(o)}`);
      seen[o.t]++; if ((r.facets.kinds.interview || 0) + (r.facets.kinds.soon || 0)) seen.more++;
    }
  }
  assert.ok(seen.country && seen.product && seen.brand && seen.more, JSON.stringify(seen));
});
test('the year filter is the year of publication, also for rows indexed before; coming soon has none', async () => {
  const years = async (p = {}) => (await search(p)).facets.years;
  const all = (await search({})).facets.kinds, y = await years();
  assert.equal(y['2026'], 1);                                     // the interview of December 2026
  assert.equal(y['2027'], all.report + all.market);               // "... 2026" reports published on 1 January 2027 count as 2027
  assert.ok(slugs(await search({ year: '2027', kinds: ['report'] })).includes('vietnam-banking-2026'));
  assert.equal((await search({ year: '2027', kinds: ['soon'] })).total, 0);
  // titled 2027, published in 2026; and without a publication date: the day it was created
  const a = await report({ slug: 'japan-robots-2027', country: 'japan', industry: 'Robots', code: 'MFG', type: 'D', analysis: 'market_entry', titles: L.map(() => 'Japan robots 2027'), published: '2026-11-05' });
  const b = await report({ slug: 'japan-drums-2027', country: 'japan', industry: 'Drums', code: 'MFG', type: 'D', titles: L.map(() => 'Japan drums 2027'), published: null });
  await db.query(`update living_reports set created_at = '2025-05-13', status = 'published' where id = $1`, [b]); await db.query(`select library_index_put('report', $1)`, [b]);
  assert.deepEqual(slugs(await search({ year: '2026', kinds: ['report'] })), ['japan-robots-2027']);
  assert.deepEqual(slugs(await search({ year: '2025' })), ['japan-drums-2027']);
  await db.query(`update living_reports set published_at = '2027-01-02' where id = $1`, [a]);
  assert.deepEqual(slugs(await search({ year: '2026', kinds: ['report'] })), []);
  await db.query(`update topics set title = title || ' (new)' where slug = 'thailand-pet-food-2027'`);
  assert.equal(await years({ kinds: ['soon'] }), undefined);
  await db.query(`delete from living_reports where id = any($1)`, [[a, b]]);
});
test('a market report is filed under its own topic, whatever its analysis column holds', async () => {
  const want = { 'market-structure': ['market_structure', 'value_chain'], 'distributor-selection-kit': ['distributor_selection', 'partner_search'], 'route-to-market': ['route_to_market', 'distribution_channel'], 'country-of-origin': ['country_of_origin', null], 'brand-distribution': ['brand_distribution', null] };
  for (const [end, [topic, analysis]] of Object.entries(want)) {
    const r = { slug: `japan-lamps-${end}-2027`, report_type: 'M', analysis };
    await report({ slug: r.slug, country: 'japan', industry: 'Lamps', code: 'MFG', analysis, titles: L.map(() => 'Japan lamps'), labels: L.map(() => 'Lamps') });
    const found = await search({ country: 'japan', industry: 'lamps', rtype: topic });
    assert.deepEqual(slugs(found), [r.slug]);
    assert.equal(found.items[0].rtype, topic);
    assert.equal(topicOf(r), topic);                              // the report page says the same
  }
  assert.deepEqual((await search({ industry: 'lamps' })).facets.analyses, Object.fromEntries(Object.values(want).map(([t]) => [t, 1])));
  assert.equal(topicOf({ slug: 'japan-lamps-market-structure-2027', report_type: 'D', analysis: 'market_entry' }), 'market_entry');
  await db.query(`delete from living_reports where slug like 'japan-lamps-%'`);
});
test('drafts never show; publishing, editing and taking down show at once', async () => {
  assert.equal((await search({ q: 'drones' })).total, 0);
  assert.equal((await db.query(`select count(*)::int n from library_names where norm like 'drone%'`)).rows[0].n, 0);
  await db.query(`update living_reports set status = 'published', published_at = now() where slug like 'japan-drones%'`);
  assert.equal((await search({ q: 'drones japan' })).total, 1);
  assert.equal((await search({ q: 'ドローン' })).total, 1);
  await db.query(`update living_reports set price = 31 where slug like 'japan-drones%'`);
  assert.equal((await search({ q: 'drones', price: '20-39' })).total, 1);
  await db.query(`update living_reports set status = 'retired' where slug like 'japan-drones%'`);
  assert.equal((await search({ q: 'drones' })).total, 0);
  await db.query(`update living_reports set status = 'published' where slug like 'japan-drones%'`);
  await db.query(`delete from living_reports where slug like 'japan-drones%'`);
  assert.equal((await search({ q: 'drones' })).total, 0);
});
test('an index error never stops a publish, and the repair job puts it right', async () => {
  const one = async (q) => (await db.query(q)).rows[0];
  const repair = async () => (await one('select library_index_repair() r')).r;
  assert.deepEqual(await repair(), { repaired: 0, failed: 0 });          // nothing wrong, nothing touched
  const body = (await one(`select pg_get_functiondef('library_index_put(text,uuid)'::regprocedure) d`)).d;
  await market('kites', ['Kites', '凧', '연', '风筝', '風箏'], 'CPG', 'japan', 'market-structure', { status: 'draft' });
  await db.exec(`create or replace function library_index_put(p_kind text, p_ref uuid) returns void language plpgsql as $f$ begin raise exception 'broken on purpose'; end $f$`);
  try {
    await db.query(`update living_reports set status = 'published' where slug like 'japan-kites%'`);
    await db.query(`update living_reports set price = 49 where slug = 'japan-beers-market-structure-2027'`);
    await db.query(`update living_reports set status = 'retired' where slug = 'japan-knives-market-structure-2027'`);
    await db.query(`update report_translations set title = title || ' (kites)' where locale = 'en' and report_id = (select id from living_reports where slug like 'japan-kites%')`);
    assert.equal((await one(`select status from living_reports where slug like 'japan-kites%'`)).status, 'published');
    assert.equal((await one(`select price from living_reports where slug = 'japan-beers-market-structure-2027'`)).price, 49);
    assert.equal((await search({ q: 'kites' })).total, 0);
    assert.deepEqual(await repair(), { repaired: 0, failed: 3 });
    assert.match((await one('select error from library_index_todo limit 1')).error, /broken on purpose/);
  } finally { await db.exec(body); }
  assert.deepEqual(await repair(), { repaired: 3, failed: 0 });
  assert.equal((await search({ q: 'kites' })).total, 1);
  assert.equal((await search({ q: 'beers japan', price: '40-59' })).items[0].slug, 'japan-beers-market-structure-2027');
  assert.ok(!slugs(await search({ q: 'knives' })).includes('japan-knives-market-structure-2027'));
  // a row lost, or left behind, without any note
  await db.query(`delete from library_index where slug like 'japan-kites%'`); await db.query(`insert into library_index (kind, ref, slug, vec) values ('market', gen_random_uuid(), 'left-behind', '')`);
  assert.deepEqual(await repair(), { repaired: 2, failed: 0 }); assert.deepEqual(await repair(), { repaired: 0, failed: 0 });
  await db.query(`delete from living_reports where slug like 'japan-kites%'`);
});
test('a brand report is recognised by its address', async () => {
  for (const s of ['colorbond-australia-brand-distribution-2027', '3m-hong-kong-brand-distribution-2027']) assert.equal((await db.query('select library_market_type($1) t', [s])).rows[0].t, 'brand_distribution', s);
  assert.equal((await db.query(`select library_market_type('hong-kong-brandies-and-cognacs-distributor-selection-kit-2027') t`)).rows[0].t, 'distributor_selection');
});
test('visitors cannot read the tables or call the functions directly', async () => {
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`);
    try {
      for (const q of ['select * from library_index', 'select * from library_names', 'select * from library_words', 'select * from library_synonyms', 'select * from library_index_todo', 'select library_index_repair()', `select library_search('{}')`, `select library_suggest('a','en')`, `select library_index_rebuild()`, `select library_index_put('report', gen_random_uuid())`])
        await assert.rejects(db.query(q), /permission denied/, `${role}: ${q}`);
    } finally { await db.exec('reset role'); }
  }
  await db.exec('set role service_role');
  try { assert.ok((await search({ q: 'coffee' })).total > 0); } finally { await db.exec('reset role'); }
});
test('the sector groups are those of api/_lib/sectors.js', async () => {
  for (const [group, codes] of Object.entries(SECTORS)) for (const c of codes) assert.equal((await db.query('select library_sector($1) s', [c])).rows[0].s, group, c);
});
test('odd input is harmless', async () => {
  for (const q of ["'); drop table topics; --", '&|!():*', '%%%', '\\', "l'oréal", '  ', 'a'.repeat(500), '<b>', '"coffee" & | !tea', '市場', 'market', '🙂']) assert.ok(Number.isInteger((await search({ q })).total), q);
});
