// hookParagraphs(): the preview paragraphs of the hook page, for the three layouts build-publish-sql.mjs reads.
// HTML here is made up to show the structure only; no report text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hookParagraphs } from '../skills/kira-research-report/scripts/hook-paragraphs.mjs';

const text = h => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const noTags = s => s.trim();

test('classic big-number page: value, label and context', () => {
  const hook = '<div class="page exhibit-page"><div class="big-number"><div class="value">42%</div><div class="label">of buyers</div><div class="context">Short context.</div></div>' +
    '<div class="exhibit"><div class="exhibit-body"></div></div></div>';
  assert.deepEqual(hookParagraphs(hook, text, noTags), ['42%: of buyers. Short context.']);
});

test('hero layout: big-number and commentary carry a style attribute, the first two <p> are used', () => {
  const hook = '<div class="page exhibit-page"><div class="layout layout-hero"><div style="display:flex">' +
    '<div class="big-number" style="margin:0"><div class="value" style="font-size:40px">7</div><div class="label">a label</div></div>' +
    '<div class="commentary" style="padding:0"><h3>Head</h3><p><strong>One</strong> first.</p><p><strong>Two</strong> second.</p><p><strong>Three</strong> third.</p></div>' +
    '</div><div class="exhibit"><div class="exhibit-body"></div></div></div></div>';
  assert.deepEqual(hookParagraphs(hook, text, noTags), ['One first.', 'Two second.']);
});

test('hero layout without commentary: the big number is read although it is followed by something else', () => {
  const hook = '<div class="page exhibit-page"><div class="big-number" style="x:y"><div class="value" style="a:b">9</div><div class="label" style="c:d">units</div></div>' +
    '<div class="commentary" style="e:f"></div></div>';
  assert.deepEqual(hookParagraphs(hook, text, noTags), ['9: units.']);
});

test('commentary column without a style attribute still works', () => {
  const hook = '<div class="page exhibit-page"><div class="commentary"><p>Alpha.</p><p>Beta.</p></div></div>';
  assert.deepEqual(hookParagraphs(hook, text, noTags), ['Alpha.', 'Beta.']);
});

test('cards: three or more take cards 2 and 3, fewer take the first two', () => {
  const card = t => `<div style="font-size: 12.5px; line-height:1.5">${t}</div>`;
  assert.deepEqual(hookParagraphs('<div>' + [1, 2, 3, 4].map(i => card('c' + i)).join('') + '</div>', text, noTags), ['c2', 'c3']);
  assert.deepEqual(hookParagraphs('<div>' + card('only') + '</div>', text, noTags), ['only']);
});

test('nothing readable gives no paragraphs (the caller reports the error)', () => {
  assert.deepEqual(hookParagraphs('<div class="page exhibit-page"><h1>x</h1></div>', text, noTags), []);
});
