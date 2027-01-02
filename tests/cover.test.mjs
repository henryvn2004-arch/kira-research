import test from 'node:test';
import assert from 'node:assert/strict';
import { coverUrls } from '../api/_lib/cover.js';

const row = { cover_url: 'https://x/covers/reports/a.jpg?v=1', cover_thumb_url: 'https://x/covers/reports/a-thumb.jpg?v=1' };
test('a /tw/ page never shows a slide with the Simplified title', () => {
  const c = coverUrls(row, 'zh', 'tw');
  assert.equal(c.slide, 'https://x/covers/reports/a-wide.jpg?v=1');
  assert.ok(!/-zh/.test(JSON.stringify(c)));
});
test('every other page, and a report with its own Traditional edition, keeps its slide', () => {
  assert.match(coverUrls(row, 'zh', 'zh').slide, /-slide-zh\.jpg/);
  assert.match(coverUrls(row, 'en', 'tw').slide, /-slide-en\.jpg/);
  assert.match(coverUrls(row, 'tw', 'tw').slide, /-slide-tw\.jpg/);
});
