import test from 'node:test';
import assert from 'node:assert/strict';
import { tocRows } from '../skills/kira-research-report/scripts/toc-rows.mjs';

const text = h => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const spaced = `<div style="display: grid; grid-template-columns: 60px 1fr 80px; gap: 16px; padding: 12px 0;">
  <div class="mono" style="font-size: 11px;">01</div>
  <div><div style="font-family: 'Satoshi', sans-serif; font-weight: 700;">Market size</div>
  <div style="font-size: 11px;">Subtitle</div></div>
  <div class="mono" style="font-size: 11px;">PG 4</div></div>
<div style="display: grid; grid-template-columns: 60px 1fr 80px; gap: 16px;">
  <div class="mono">02</div><div><div style="font-family: x;">Competitors</div></div><div class="mono">PG 9</div></div>`;

const compact = `<div style="display:grid;grid-template-columns:60px 1fr 80px;gap:16px"><div class="mono" style="font-size:11px">01</div><div><div style="font-family:'Satoshi',sans-serif;font-weight:700">Market size</div></div><div class="mono" style="font-size:11px">PG 4</div></div>` +
  `<div class='x' style='gap:16px;display:grid;grid-template-columns:60px  1fr  80px'><div class='mono'>02</div><div><div style='font-family:x'>Competitors</div></div><div class='mono'>PG 9</div></div>`;

for (const [label, html] of [['spaced', spaced], ['compact', compact]]) {
  test('toc rows: ' + label, () => {
    assert.deepEqual(tocRows(html, text), [
      { num: '01', name: 'Market size', pages: 'PG 4' },
      { num: '02', name: 'Competitors', pages: 'PG 9' },
    ]);
  });
}

test('toc rows: no grid rows -> empty', () => assert.deepEqual(tocRows('<div>x</div>', text), []));
