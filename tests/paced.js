// The live site lets one visitor make about 30 /api calls a minute; past that it answers 429 and every later test fails for that reason alone.
// With SMOKE_API_PER_MIN set (the post-deploy workflow, one worker) the tests wait for room instead. Nothing is skipped or checked less.
// The calls of the last minute are kept in a file, because Playwright starts a new process after a failed test.
import { test as base } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const MAX = Number(process.env.SMOKE_API_PER_MIN) || 0;
const RESERVE = 12;              // room a page needs for the calls it makes by itself
const DIR = 'test-results';      // Playwright's own output folder: emptied when a run starts, not in git
const FILE = DIR + '/api-calls.json';

/** Milliseconds to wait until fewer than `limit` of `calls` (ascending times) are less than a minute old. */
export function waitFor(calls, limit, now) {
  const last = calls.filter((t) => now - t < 60_000);
  return last.length < limit ? 0 : last[last.length - limit] + 60_000 - now + 250;
}

const isApi = (url) => /^(https?:\/\/[^/]+)?\/api\//.test(url);
const read = () => { try { return JSON.parse(readFileSync(FILE, 'utf8')); } catch { return []; } };
const note = () => {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(FILE, JSON.stringify([...read().filter((t) => Date.now() - t < 60_000), Date.now()]));
};
async function room(limit) {
  const ms = waitFor(read(), limit, Date.now());
  if (ms) await new Promise((r) => setTimeout(r, ms));
  return ms;
}

export const test = !MAX ? base : base.extend({
  // Before each test. The fixture has its own time limit, so waiting does not use up the test's.
  paced: [async ({}, use) => { await room(MAX - RESERVE); await use(); }, { auto: true, timeout: 90_000 }],
  context: async ({ context, paced: _ }, use) => {
    context.on('request', (r) => { if (isApi(r.url())) note(); });
    await use(context);
  },
  request: async ({ request, paced: _ }, use, info) => {
    const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'fetch'];
    await use(new Proxy(request, {
      get(target, key) {
        const v = target[key];
        if (typeof v !== 'function') return v;
        if (!METHODS.includes(key)) return v.bind(target);
        return async (url, options) => {
          if (isApi(String(url))) {
            const ms = await room(MAX);
            if (ms) info.setTimeout(info.timeout + ms);
            note();
          }
          return v.call(target, url, options);
        };
      }
    }));
  }
});
