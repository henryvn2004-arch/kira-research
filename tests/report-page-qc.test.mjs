import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fixEyebrow } from '../api/_lib/eyebrow.js';

test('eyebrow: a generic stage label gives way to the report analysis', () => {
  assert.equal(fixEyebrow('TAIWAN · DATA CENTERS & CLOUD · MARKET SCAN', 'trends_outlook'), 'TAIWAN · DATA CENTERS & CLOUD · TRENDS & OUTLOOK');
  assert.equal(fixEyebrow('THAILAND · X · EXPANSION BRIEF', 'ai_impact'), 'THAILAND · X · AI IMPACT');
});
test('eyebrow: the year of the title is left out', () => {
  assert.equal(fixEyebrow('MALAYSIA · DATA CENTRE INFRASTRUCTURE · 2026', 'market_assessment'), 'MALAYSIA · DATA CENTRE INFRASTRUCTURE');
  assert.equal(fixEyebrow('菲律宾 · 能源 · 2027', null), '菲律宾 · 能源');
});
test('eyebrow: market overviews, matching, custom and translated eyebrows stay as stored', () => {
  assert.equal(fixEyebrow('A · B · MARKET SCAN', 'market_assessment'), 'A · B · MARKET SCAN');
  assert.equal(fixEyebrow('A · B · MARKET ENTRY BRIEF', 'market_entry'), 'A · B · MARKET ENTRY BRIEF');
  assert.equal(fixEyebrow('Digital Infrastructure · Indonesia · 2026 Outlook', 'trends_outlook'), 'Digital Infrastructure · Indonesia · 2026 Outlook');
  assert.equal(fixEyebrow('台湾 · データセンター · 市場スキャン', 'trends_outlook'), '台湾 · データセンター · 市場スキャン');
  assert.equal(fixEyebrow('', 'trends_outlook'), null);
  assert.equal(fixEyebrow('A · B · MARKET SCAN', null), 'A · B · MARKET SCAN');
});
test('report page: breadcrumb uses the report industry, empty SSR slots are hidden', () => {
  const v = readFileSync(new URL('../public/en/reports/_view.html', import.meta.url), 'utf8');
  assert.ok(!v.includes("'/library?sector='"), 'no sector crumb');
  assert.match(v, /library\?industry=/);
  const css = readFileSync(new URL('../public/css/kira.css', import.meta.url), 'utf8');
  assert.match(css, /#key-questions:empty[^{]*#companies-here:empty\{display:none\}/);
});

test('insights chips: every market with published insights has a chip, the list API matches both spellings', () => {
  const js = readFileSync(new URL('../public/js/insights.js', import.meta.url), 'utf8');
  for (const m of ['south-korea', 'taiwan', 'australia', 'new-zealand']) assert.ok(js.includes(`'${m}'`), m);
  const api = readFileSync(new URL('../api/insights-list.js', import.meta.url), 'utf8');
  assert.match(api, /category\.replace\(\/-\/g, ' '\)/);
});
