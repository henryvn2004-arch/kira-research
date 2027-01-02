import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const json = (o) => new Response(JSON.stringify(o), { headers: { 'Content-Type': 'application/json' } });

test('relatedReports: a link only while transcripts are free and reports exist', async () => {
  process.env.SUPABASE_URL = 'http://db.test'; process.env.SUPABASE_SERVICE_KEY = 'k';
  const real = globalThis.fetch; let free = true, total = 3, asked;
  globalThis.fetch = async (url, o) => {
    if (String(url).includes('app_config')) return json([{ key: 'transcripts.public_full', value: free }]);
    asked = JSON.parse(o.body).p; return json({ total });
  };
  try {
    const { relatedReports } = await import('../api/_lib/transcripts.js');
    const base = { market: 'Vietnam', industry: 'Medical devices' };
    assert.equal(await relatedReports(base, 'ja'), '/ja/library?product=report&status=published&country=vietnam&sector=health');
    assert.deepEqual([asked.country, asked.sector, asked.kinds], ['vietnam', 'health', ['report', 'market']]);
    total = 0; assert.equal(await relatedReports(base, 'en'), null);
  } finally { globalThis.fetch = real; }
});

test('the pricing page has its free-transcript wording in every language', () => {
  const keys = ['freeLead', 'freeOffLead', 'freeNote', 'freeOffNote', 'freeFaq', 'freePrice', 'freeMeta', 'freeInc', 'freeCmp'];
  for (const l of ['en', 'ja', 'ko', 'zh', 'tw']) {
    const p = JSON.parse(fs.readFileSync(`public/locales/${l}.json`, 'utf8')).pricing;
    for (const k of keys) assert.ok(p[k], `${l} pricing.${k}`);
  }
});
