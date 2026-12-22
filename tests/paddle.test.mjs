import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifySignature, buildTransactionBody, paddleAccount, isOurs } from '../api/_lib/paddle.js';
import { fulfilTransaction, readPaddleOrder, markRefunded, createPaddleOrder, priceItem, isPaddleOrderId } from '../api/_lib/paddle-orders.js';
import { handleEvent } from '../api/paddle-webhook.js';

const SECRET = 'pdl_ntfset_test_secret';
const sign = (raw, ts) => `ts=${ts};h1=${createHmac('sha256', SECRET).update(`${ts}:${raw}`).digest('hex')}`;
const NOW = 1_800_000_000_000, TS = Math.floor(NOW / 1000);

test('signature: valid, tampered body, wrong secret, stale, malformed, rotation (two h1)', () => {
  const raw = '{"event_type":"transaction.completed"}';
  assert.equal(verifySignature(sign(raw, TS), raw, SECRET, { now: NOW }).ok, true);
  assert.equal(verifySignature(sign(raw, TS), raw + ' ', SECRET, { now: NOW }).reason, 'mismatch');
  assert.equal(verifySignature(sign(raw, TS), raw, 'other', { now: NOW }).ok, false);
  assert.equal(verifySignature(sign(raw, TS - 3600), raw, SECRET, { now: NOW }).reason, 'stale');
  assert.equal(verifySignature('garbage', raw, SECRET, { now: NOW }).reason, 'malformed');
  assert.equal(verifySignature('', raw, SECRET, { now: NOW }).ok, false);
  assert.equal(verifySignature(sign(raw, TS), raw, '', { now: NOW }).reason, 'no_secret');
  const rot = `${sign(raw, TS)};h1=${'0'.repeat(64)}`;   // old secret's h1 plus ours
  assert.equal(verifySignature(`ts=${TS};h1=${'0'.repeat(64)};` + sign(raw, TS).split(';')[1], raw, SECRET, { now: NOW }).ok, true);
  assert.equal(verifySignature(rot, raw, SECRET, { now: NOW }).ok, true);
});

test('account selection: env, sandbox default, second account by config', () => {
  const a = paddleAccount({ PADDLE_API_KEY: 'k', PADDLE_CLIENT_TOKEN: 't', PADDLE_WEBHOOK_SECRET: 's' });
  assert.deepEqual([a.env, a.base, a.apiKey], ['sandbox', 'https://sandbox-api.paddle.com', 'k']);
  const l = paddleAccount({ PADDLE_ENV: 'live', PADDLE_API_KEY: 'k' });
  assert.equal(l.base, 'https://api.paddle.com');
  const sg = paddleAccount({ PADDLE_ACCOUNT: 'sg', PADDLE_API_KEY: 'k', PADDLE_SG_API_KEY: 'sgk' });
  assert.equal(sg.apiKey, 'sgk');
});

test('transaction body: non-catalog inline price in cents, custom_data carries site and owner', () => {
  const b = buildTransactionBody({ kind: 'report', item: 'vn-coffee-2026', locale: 'ja', licence: 'team', amountUsd: 78, title: 'Vietnam coffee', owner: 'u1', guest: false, env: {} });
  const price = b.items[0].price;
  assert.equal(price.unit_price.amount, '7800');
  assert.equal(price.unit_price.currency_code, 'USD');
  assert.match(price.name, /Vietnam coffee .*team licence/);
  assert.ok(price.product.name && price.product.tax_category === 'standard');
  assert.equal(price.description.length >= 2, true);
  assert.deepEqual(b.custom_data, { site: 'kira', kind: 'report', item: 'vn-coffee-2026', locale: 'ja', licence: 'team', owner: 'u1', guest: false, waiver: true });
  assert.equal(b.items[0].product_id, undefined);
  assert.ok(buildTransactionBody({ kind: 'list', item: 'a/b', amountUsd: 18.5, title: 'x'.repeat(400), owner: 'n', guest: true, env: {} }).items[0].price.name.length <= 150);
});

// ── fake world ───────────────────────────────────────────
function world({ price = 45, existing = [] } = {}) {
  const tables = { purchases: [...existing], transcript_purchases: [], list_purchases: [] };
  const calls = { receipts: [], builds: [], accounts: [] };
  const deps = {
    async sb(path, method = 'GET', body = null) {
      if (path.startsWith('living_reports?')) return [{ id: 'r1', price }];
      if (path.startsWith('report_translations?')) return [{ title: 'Vietnam coffee' }];
      if (path.startsWith('expert_transcripts?')) return [{ id: 't1', price: 20 }];
      if (path.startsWith('expert_transcript_translations?')) return [{ title: 'T' }];
      if (path.startsWith('market_maps?')) return [{ id: 'm1', title: 'Map', n_companies: 120, definition: { x: 1 } }];
      const table = path.split('?')[0];
      if (method === 'POST') {
        if (tables[table].some((r) => r.paypal_order_id === body.paypal_order_id)) throw new Error('Supabase 409: duplicate');
        const row = { id: 'p' + (tables[table].length + 1), ...body }; tables[table].push(row); return [row];
      }
      if (method === 'PATCH') {
        const id = /paypal_order_id=eq\.([^&]+)/.exec(path)[1];
        const hit = tables[table].filter((r) => r.paypal_order_id === id && r.status === 'completed');
        hit.forEach((r) => Object.assign(r, body)); return hit;
      }
      const id = /paypal_order_id=eq\.([^&]+)/.exec(path);
      if (id) return tables[table].filter((r) => r.paypal_order_id === id[1]).slice(0, 1);
      const uid = /user_id=eq\.([^&]+)/.exec(path);
      return uid ? tables[table].filter((r) => r.user_id === uid[1] && r.status === 'completed') : [];
    },
    customerEmail: async () => 'buyer@example.com',
    userEmail: async () => 'member@example.com',
    ensureGuestAccount: async (email) => { calls.accounts.push(email); return { userId: 'guest-user', email, signInUrl: 'https://x/signin' }; },
    sendReceipt: async (r) => { calls.receipts.push(r); },
    finishBuild: async (...a) => { calls.builds.push(a); },
    getTransaction: async () => { throw new Error('unused'); },
    createTransaction: async (a) => ({ id: 'txn_01hxxxxxxxxxxxxxxxxxxxxxxx', ...a }),
    handoff: (id) => ({ provider: 'paddle', transactionId: id, clientToken: 'ct', env: 'sandbox' })
  };
  return { tables, calls, deps };
}
const txn = (over = {}) => ({
  id: 'txn_01hyyyyyyyyyyyyyyyyyyyyyyy', status: 'completed', currency_code: 'USD', customer_id: 'ctm_1',
  custom_data: { site: 'kira', kind: 'report', item: 'vn-coffee', locale: 'en', licence: 'single', owner: 'nonce-1', guest: true, waiver: true },
  items: [{ quantity: 1, price: { unit_price: { amount: '4500', currency_code: 'USD' } } }], ...over
});

test('site filter: events of another site or without custom_data are ignored, nothing written', async () => {
  const w = world();
  for (const cdata of [{ site: 'bizdirect', kind: 'report', item: 'x', owner: 'u' }, null, {}]) {
    const out = await fulfilTransaction(txn({ custom_data: cdata }), w.deps);
    assert.deepEqual([out.result, out.reason], ['ignored', 'other_site']);
  }
  assert.equal(w.tables.purchases.length, 0);
  assert.equal(isOurs({ site: 'kira' }), true);
  assert.equal(isOurs({ site: 'bizdirectasia' }), false);
});

test('fulfil: guest purchase filed once, receipt once; repeated event is a no-op (idempotent)', async () => {
  const w = world();
  const a = await fulfilTransaction(txn(), w.deps);
  assert.equal(a.result, 'fulfilled');
  assert.equal(w.tables.purchases.length, 1);
  const row = w.tables.purchases[0];
  assert.deepEqual([row.user_id, row.paypal_order_id, row.amount, row.licence, row.guest, row.status], ['guest-user', 'txn_01hyyyyyyyyyyyyyyyyyyyyyyy', 45, 'single', true, 'completed']);
  assert.deepEqual(w.calls.accounts, ['buyer@example.com']);
  assert.equal(w.calls.receipts.length, 1);
  assert.equal(w.calls.receipts[0].signInUrl, 'https://x/signin');
  const b = await fulfilTransaction(txn(), w.deps);
  assert.equal(b.result, 'duplicate');
  assert.equal(w.tables.purchases.length, 1);
  assert.equal(w.calls.receipts.length, 1);
});

test('fulfil: signed-in buyer uses the user id from custom_data, no guest account', async () => {
  const w = world();
  const t = txn({ custom_data: { ...txn().custom_data, owner: '123e4567-e89b-12d3-a456-426614174000', guest: false } });
  assert.equal((await fulfilTransaction(t, w.deps)).result, 'fulfilled');
  assert.equal(w.tables.purchases[0].user_id, '123e4567-e89b-12d3-a456-426614174000');
  assert.equal(w.calls.accounts.length, 0);
  assert.equal(w.calls.receipts[0].buyerEmail, 'member@example.com');
});

test('fulfil: price is re-derived on the server; mismatch, wrong currency, unpaid, unknown item are not fulfilled', async () => {
  const w = world();
  const bad = txn({ items: [{ quantity: 1, price: { unit_price: { amount: '100', currency_code: 'USD' } } }] });
  assert.deepEqual([(await fulfilTransaction(bad, w.deps)).result, w.tables.purchases.length], ['rejected', 0]);
  const eur = txn({ items: [{ quantity: 1, price: { unit_price: { amount: '4500', currency_code: 'EUR' } } }] });
  assert.equal((await fulfilTransaction(eur, w.deps)).result, 'rejected');
  assert.equal((await fulfilTransaction(txn({ status: 'billed' }), w.deps)).result, 'ignored');
  assert.equal((await fulfilTransaction(txn({ custom_data: { ...txn().custom_data, kind: 'bogus' } }), w.deps)).result, 'rejected');
  assert.equal(w.tables.purchases.length, 0);
  // licence multiplier: team of a $45 report = 81
  const team = txn({ custom_data: { ...txn().custom_data, licence: 'team' }, items: [{ quantity: 1, price: { unit_price: { amount: '8100', currency_code: 'USD' } } }] });
  assert.equal((await fulfilTransaction(team, w.deps)).result, 'fulfilled');
});

test('fulfil: company list builds the file instead of mailing a plain receipt', async () => {
  const w = world();
  const t = txn({ custom_data: { site: 'kira', kind: 'list', item: 'vietnam/coffee', locale: 'en', licence: 'single', owner: 'n', guest: true, waiver: true } });
  const price = (await priceItem('list', 'vietnam/coffee', 'en', 'single', w.deps)).amount;
  t.items[0].price.unit_price.amount = String(price * 100);
  assert.equal((await fulfilTransaction(t, w.deps)).result, 'fulfilled');
  assert.equal(w.tables.list_purchases.length, 1);
  assert.equal(w.calls.builds.length, 1);
  assert.equal(w.calls.receipts.length, 0);
});

test('create: server decides the price, guest nonce is returned and bound as owner', async () => {
  const w = world({ price: 52 });
  let sent;
  w.deps.createTransaction = async (a) => { sent = a; return { id: 'txn_01hzzzzzzzzzzzzzzzzzzzzzzz' }; };
  const out = await createPaddleOrder({ kind: 'report', slug: 'vn-coffee', locale: 'en', licence: 'company', buyer: { guest: { nonce: 'n1' }, ownerId: 'n1' } }, w.deps);
  assert.equal(out.status, 200);
  assert.equal(sent.amountUsd, 135);   // 52 x 2.6 = 135.2 -> 135 (does not end in 9)
  assert.equal(sent.owner, 'n1'); assert.equal(sent.guest, true);
  assert.deepEqual([out.body.provider, out.body.transactionId, out.body.nonce, out.body.amount], ['paddle', 'txn_01hzzzzzzzzzzzzzzzzzzzzzzz', 'n1', 135]);
  assert.equal((await createPaddleOrder({ kind: 'report', slug: 'BAD SLUG', locale: 'en', licence: 'single', buyer: { ownerId: 'u' } }, w.deps)).status, 404);
});

test('polling: owner only, pending until the webhook filed the purchase', async () => {
  const w = world();
  const t = txn();
  w.deps.getTransaction = async () => t;
  const buyer = { ownerId: 'nonce-1' };
  assert.equal((await readPaddleOrder('report', { ownerId: 'someone-else' }, t.id, w.deps)).status, 403);
  assert.equal((await readPaddleOrder('transcript', buyer, t.id, w.deps)).status, 400);
  assert.equal((await readPaddleOrder('report', buyer, t.id, w.deps)).status, 202);   // paid, not filed yet
  await fulfilTransaction(t, w.deps);
  const r = await readPaddleOrder('report', buyer, t.id, w.deps);
  assert.deepEqual([r.status, r.guestEmail, r.row.slug], [200, 'buyer@example.com', 'vn-coffee']);
  t.status = 'ready';
  assert.equal((await readPaddleOrder('report', buyer, t.id, w.deps)).status, 202);
  t.custom_data = { site: 'bizdirect', owner: 'nonce-1' };
  assert.equal((await readPaddleOrder('report', buyer, t.id, w.deps)).status, 400);
});

test('refund: only an approved full refund marks the purchase refunded', async () => {
  const w = world();
  const t = txn(); await fulfilTransaction(t, w.deps);
  const adj = { id: 'adj_1', action: 'refund', status: 'approved', type: 'full', transaction_id: t.id };
  assert.equal((await markRefunded({ ...adj, status: 'pending_approval' }, w.deps)).result, 'ignored');
  assert.equal((await markRefunded({ ...adj, action: 'credit' }, w.deps)).result, 'ignored');
  w.deps.getTransaction = async () => ({ details: { totals: { grand_total: '3100' } } });
  assert.equal((await markRefunded({ ...adj, type: 'partial', totals: { total: '1000' } }, w.deps)).result, 'partial_logged');
  assert.equal(w.tables.purchases[0].status, 'completed');
  assert.equal((await markRefunded(adj, w.deps)).result, 'refunded');
  assert.equal(w.tables.purchases[0].status, 'refunded');
  assert.equal((await markRefunded(adj, w.deps)).result, 'no_purchase');
  w.tables.purchases[0].status = 'completed';
  assert.equal((await markRefunded({ ...adj, type: 'partial', totals: { total: '3100' } }, w.deps)).result, 'refunded');
});

test('webhook router: event types, and transaction ids are recognised', async () => {
  const w = world();
  assert.equal((await handleEvent({ event_type: 'subscription.created', data: {} }, w.deps)).result, 'ignored');
  assert.equal((await handleEvent({ event_type: 'transaction.completed', data: txn() }, w.deps)).result, 'fulfilled');
  assert.equal(isPaddleOrderId('txn_01hyyyyyyyyyyyyyyyyyyyyyyy'), true);
  assert.equal(isPaddleOrderId('5O190127TN364715T'), false);
});
