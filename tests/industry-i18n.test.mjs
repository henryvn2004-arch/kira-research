import test from 'node:test';
import assert from 'node:assert/strict';
import { industryLabel } from '../api/_lib/industry-i18n.js';

// SELECT DISTINCT industry FROM living_reports WHERE status = 'published' (2026-12-22)
const PUBLISHED = [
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

test('English and unknown labels get no translation', () => {
  assert.equal(industryLabel('Banking', 'en'), null);
  assert.equal(industryLabel('Something new', 'ja'), null);
  assert.equal(industryLabel(null, 'ko'), null);
});
