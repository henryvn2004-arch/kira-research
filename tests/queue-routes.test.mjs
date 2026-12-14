// queue.mjs needs Supabase env and exits on import, so check the routing tables in its source.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../skills/kira-research-report/scripts/queue.mjs', import.meta.url), 'utf8');
const admin = fs.readFileSync(new URL('../api/admin-queue.js', import.meta.url), 'utf8');

test('en_done, ja_done and ko_done all claim the parallel translation stage', () => {
  for (const s of ['en_done', 'ja_done', 'ko_done']) {
    assert.match(src, new RegExp(`\\['${s}',\\s+'tr_in_progress', 'tr'\\]`));
  }
});

test('a stale tr_in_progress goes back to en_done (queue.mjs and admin unstick agree)', () => {
  assert.match(src, /PRIOR = \{[^}]*tr_in_progress: 'en_done'/);
  assert.match(admin, /PRIOR = \{[^}]*tr_in_progress: 'en_done'/);
  assert.match(src, /status=in\.\([^)]*tr_in_progress/);
  assert.match(admin, /IN_PROGRESS = \[[^\]]*'tr_in_progress'/);
});
