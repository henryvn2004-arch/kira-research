import test from 'node:test';
import assert from 'node:assert/strict';
import { naverTokens, injectNaver } from '../api/_lib/naver.js';

const HTML = '<html><head><title>x</title></head><body></body></html>';

test('no env or a malformed value gives no tag', () => {
  assert.deepEqual(naverTokens({}), []);
  assert.deepEqual(naverTokens({ NAVER_SITE_VERIFICATION: 'short' }), []);
  assert.deepEqual(naverTokens({ NAVER_SITE_VERIFICATION: '"><script>' }), []);
  assert.equal(injectNaver(HTML, []), HTML);
});

test('one code gives one tag before </head>', () => {
  const t = naverTokens({ NAVER_SITE_VERIFICATION: ' abcdef0123456789 ' });
  assert.deepEqual(t, ['abcdef0123456789']);
  const out = injectNaver(HTML, t);
  assert.ok(out.includes('<meta name="naver-site-verification" content="abcdef0123456789" />'));
  assert.ok(out.indexOf('naver-site-verification') < out.indexOf('</head>'));
});

test('several codes (comma or space) give one tag each, duplicates and bad parts dropped', () => {
  const t = naverTokens({ NAVER_SITE_VERIFICATION: 'aaaaaaaa11111111, bbbbbbbb22222222 aaaaaaaa11111111 bad<tag>' });
  assert.deepEqual(t, ['aaaaaaaa11111111', 'bbbbbbbb22222222']);
  const out = injectNaver(HTML, t);
  assert.equal(out.split('naver-site-verification').length - 1, 2);
});

test('a page that already has the tag is left alone; a single string still works', () => {
  const has = HTML.replace('</head>', '<meta name="naver-site-verification" content="x" /></head>');
  assert.equal(injectNaver(has, ['aaaaaaaa11111111']), has);
  assert.ok(injectNaver(HTML, 'aaaaaaaa11111111').includes('aaaaaaaa11111111'));
});
