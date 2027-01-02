import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { industryLabel, industryTextLabel, insightIndustryLabel } from '../api/_lib/industry-i18n.js';

// SELECT DISTINCT industry FROM living_reports WHERE status = 'published' (2027-01-02)
const PUBLISHED = [
  'Construction & materials', 'Eldercare & childcare',
  'Agriculture & agribusiness', 'AI Services', 'Anime IP', 'Apparel', 'Aquaculture', 'Automotive & mobility',
  'Automotive Parts', 'Aviation', 'Bakery', 'Banking', 'Beauty & personal care', 'Business Process Outsourcing',
  'Cannabis', 'Cement', 'Coffee', 'Cold Chain', 'Condominium', 'Construction', 'Coworking', 'Cross-border Payments',
  'Cybersecurity', 'Dairy', 'Data centers & cloud', 'Defense', 'Digital Assets', 'Digital Banking', 'E-commerce',
  'Edtech', 'Education', 'Eldercare', 'Energy', 'EV', 'Family Office', 'Fintech & payments', 'FMCG',
  'Food & beverage', 'Food Manufacturing', 'Food service', 'Green Finance', 'Halal Beauty', 'Halal Food',
  'Healthcare', 'Hospitals', 'Insurance', 'Legal Services', 'Logistics', 'M&A', 'Medical devices',
  'Medical Tourism', 'Mining', 'Mining Services', 'Mobile Gaming', 'Nickel-Battery', 'Palm Oil', 'Petrochemicals',
  'Pharmaceuticals', 'Private Credit', 'Private Equity', 'Property Development', 'Quick Service Restaurants',
  'Real estate', 'Renewable Energy', 'Retail', 'Rice', 'Rubber', 'SaaS', 'Sake', 'Semiconductor HBM',
  'Semiconductors', 'Shipbuilding', 'Snack Foods', 'Software & IT services', 'Solar', 'Streaming', 'Telemedicine',
  'Textile', 'Tourism & hospitality', 'Wealth Management', 'Wellness', 'Wine',
];

test('every published industry label has ja, ko and zh names', () => {
  const missing = PUBLISHED.flatMap(name => ['ja', 'ko', 'zh'].filter(l => !industryLabel(name, l)).map(l => `${l}: ${name}`));
  assert.deepEqual(missing, []);
});

// SELECTed 2026-12-22: tax_industries.name of every non-rejected topic (topic_names), the active top-level
// parents reader placeholders use (covered_top_only), expert_transcripts.industry of published transcripts (tr).
const MORE_NAMES = Object.values(JSON.parse(readFileSync(new URL('./fixtures/industry-names.json', import.meta.url)))).flat();

test('every topic and transcript industry name has ja, ko and zh names', () => {
  const missing = MORE_NAMES.flatMap(name => ['ja', 'ko', 'zh'].filter(l => !industryLabel(name, l)).map(l => `${l}: ${name}`));
  assert.deepEqual(missing, []);
});

test('insight industries, often written as a slug, get a translated name', () => {
  assert.equal(insightIndustryLabel('food-and-beverage', 'ja'), '食品・飲料');
  assert.equal(insightIndustryLabel('anime-ip', 'ko'), '애니메이션 IP');
  for (const n of ['banks', 'm-and-a', 'battery storage', 'oil and gas', 'state enterprises', 'e-commerce']) for (const l of ['ja', 'ko', 'zh', 'tw']) assert.ok(insightIndustryLabel(n, l), `${l}: ${n}`);
  assert.equal(insightIndustryLabel('banks', 'en'), undefined);
});

test('English and unknown labels get no translation', () => {
  assert.equal(industryLabel('Banking', 'en'), null);
  assert.equal(industryLabel('Something new', 'ja'), null);
  assert.equal(industryLabel(null, 'ko'), null);
});

test('a transcript industry missing from the list falls back to its translated sector, English stays null', () => {
  assert.equal(industryTextLabel('Online travel', 'ja'), '観光・ホスピタリティ');
  assert.equal(industryTextLabel('Street lighting', 'ja'), industryLabel('Street lighting', 'ja'));
  assert.equal(industryTextLabel('Online travel', 'en'), null);
  assert.equal(industryTextLabel('', 'ja'), null);
});
