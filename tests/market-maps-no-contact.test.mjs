// Map pages carry no contact routes and no named-company list (Paddle review, 2026-12-17).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scrubCommentary } from '../api/_lib/market-map/render.js';

test('commentary loses contact-route sentences, the channels slot and contact bullets', () => {
  const C = {
    takeaway: 'Distributors lead with 75.5% of firms. Distributors are the easiest first contact, and WhatsApp (10) is named most.',
    implications: ['Approach distributors first.', 'First contact by phone works best.', 'Use LINE to reach owners.', 'A broad product line helps.'],
    so_what: { channels: 'Phone leads.', region: 'Most sit in Bangkok. Call them early.' },
  };
  const out = scrubCommentary(C);
  assert.equal(out.takeaway, 'Distributors lead with 75.5% of firms.');
  assert.deepEqual(out.implications, ['Approach distributors first.', 'A broad product line helps.']);
  assert.deepEqual(out.so_what, { region: 'Most sit in Bangkok.' });
});

test('ja/ko/zh contact words are dropped too', () => {
  const out = scrubCommentary({ implications: ['電話で連絡する。', '전화로 연락.', '通过电话联系。', '流通業者が多い。'] });
  assert.deepEqual(out.implications, ['流通業者が多い。']);
});

test('no commentary stays no commentary', () => { assert.equal(scrubCommentary(null), null); });
