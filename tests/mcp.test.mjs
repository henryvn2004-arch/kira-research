// api/mcp.js — read-only MCP server: protocol replies and tool shaping (no network).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleRpc, runTool, TOOLS } from '../api/mcp.js';

test('initialize, tools/list, unknown method, notification', async () => {
  const init = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } });
  assert.equal(init.result.protocolVersion, '2025-03-26');
  assert.equal(init.result.serverInfo.name, 'kira-research');
  const list = await handleRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(list.result.tools.map((t) => t.name), ['search_reports', 'get_report', 'search_company_lists']);
  assert.ok(TOOLS.every((t) => t.annotations.readOnlyHint));
  assert.equal((await handleRpc({ jsonrpc: '2.0', id: 3, method: 'nope' })).error.code, -32601);
  assert.equal(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  const batch = await handleRpc([{ jsonrpc: '2.0', id: 4, method: 'ping' }, { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'x' } }]);
  assert.equal(batch.length, 2);
  assert.equal(batch[1].error.code, -32602);
});

test('a failing tool gives isError, not a crash', async () => {
  const r = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_report', arguments: { slug: 'a' } } },
    async () => { throw new Error('boom'); });
  assert.equal(r.result.isError, true);
});

test('search_reports drops coming-soon rows and caps the limit', async () => {
  let asked = '';
  const fake = async (p) => { asked = p; return { publishedTotal: 2, items: [{ slug: 'vn-a', title: 'A', price: 66, excerpt: 'x' }, { slug: 'soon-b', soon: true }] }; };
  const r = await runTool('search_reports', { query: 'coffee', country: 'Vietnam', limit: 99 }, fake);
  assert.match(asked, /country=vietnam/);
  assert.match(asked, /limit=20/);
  assert.match(asked, /status=published/);
  assert.equal(r.structuredContent.items.length, 1);
  assert.equal(r.structuredContent.items[0].url, 'https://kiraresearch.com/en/reports/vn-a');
});

test('get_report shows only published reports and never the full content', async () => {
  const draft = await runTool('get_report', { slug: 'x' }, async () => ({ slug: 'x', status: 'draft' }));
  assert.equal(draft.isError, true);
  const ok = await runTool('get_report', { slug: 'x', locale: 'ja' }, async () => ({
    slug: 'x', status: 'published', title: 'T', abstract: 'Ab', locale: 'ja', toc_json: [{ section: 'One' }], full_content: 'SECRET',
  }));
  assert.equal(ok.structuredContent.url, 'https://kiraresearch.com/ja/reports/x');
  assert.deepEqual(ok.structuredContent.contents, ['One']);
  assert.ok(!JSON.stringify(ok).includes('SECRET'));
  assert.equal((await runTool('get_report', {}, async () => null)).isError, true);
});

test('search_company_lists links the market-map page', async () => {
  const r = await runTool('search_company_lists', { country: 'thailand' }, async () => ({ total: 1, items: [{ slug: 'thailand/soft-drinks', title: 'Soft drinks', companies: 120, price: 36 }] }));
  assert.equal(r.structuredContent.items[0].url, 'https://kiraresearch.com/en/market-maps/thailand/soft-drinks');
});
