import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withTrap, TRAP_HREF } from '../api/_lib/trap.js';
import trap from '../api/trap.js';

test('withTrap adds one hidden link before the last </body>', () => {
  const out = withTrap('<html><body><p>x</p><script>"</body>"</script></body></html>');
  assert.equal(out.split(TRAP_HREF).length, 2);
  assert.ok(out.endsWith('</a></body></html>'));
  assert.match(out, /aria-hidden="true" tabindex="-1"/);
  assert.match(out, /rel="nofollow"/);
});
test('withTrap is idempotent and leaves non-HTML alone', () => {
  const once = withTrap('<body></body>');
  assert.equal(withTrap(once), once);
  assert.equal(withTrap('plain'), 'plain');
  assert.equal(withTrap(undefined), undefined);
});
test('robots.txt disallows /_t/ in every group that disallows /api/', () => {
  const r = readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8');
  assert.equal(r.split('Disallow: /_t/').length, r.split('Disallow: /api/').length);
});
test('/_t route is a bare 404 with noindex', () => {
  const h = {}; let status, body;
  const res = { setHeader: (k, v) => { h[k] = v; }, status: (s) => { status = s; return res; }, send: (b) => { body = b; } };
  trap({}, res);
  assert.equal(status, 404);
  assert.equal(body, 'Not found');
  assert.match(h['X-Robots-Tag'], /noindex/);
});
