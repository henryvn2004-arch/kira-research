// envProblems(): the owner-facing warnings follow the active payment provider (PayPal vs Paddle).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { envProblems } from '../api/_lib/env-checks.js';

const base = { SUPABASE_URL: 'u', SUPABASE_SERVICE_KEY: 'k', ADMIN_EMAILS: 'a@b.c', RESEND_API_KEY: 'r', PDF_RENDER_SECRET: 's', CRON_SECRET: 'c' };
const paypalOk = { PAYPAL_CLIENT_ID: 'i', PAYPAL_CLIENT_SECRET: 's', PAYPAL_MODE: 'live' };
const paddleOk = { PADDLE_API_KEY: 'k', PADDLE_CLIENT_TOKEN: 't', PADDLE_WEBHOOK_SECRET: 'w', PADDLE_ENV: 'live' };
const keys = (o) => o.map(p => p.key);

test('paypal provider (default): live mode is clean, sandbox warns, missing keys warn', () => {
  assert.deepEqual(envProblems({ ...base, ...paypalOk }), []);
  assert.deepEqual(keys(envProblems({ ...base, ...paypalOk, PAYPAL_MODE: 'sandbox' })), ['paypal-mode']);
  assert.deepEqual(keys(envProblems({ ...base })), ['env-missing']);
});

test('paddle provider: PayPal sandbox no longer warns, PayPal keys are not required', () => {
  const env = { ...base, ...paddleOk, PAYPAL_MODE: 'sandbox', PAYPAL_CLIENT_ID: 'i' };
  assert.deepEqual(envProblems(env, 'paddle'), []);
  assert.deepEqual(envProblems({ ...base, ...paddleOk }, 'paddle'), []);
});

test('paddle provider: anything but PADDLE_ENV=live warns; missing Paddle keys warn', () => {
  assert.deepEqual(keys(envProblems({ ...base, ...paddleOk, PADDLE_ENV: 'sandbox' }, 'paddle')), ['paddle-env']);
  assert.deepEqual(keys(envProblems({ ...base, ...paddleOk, PADDLE_ENV: '' }, 'paddle')), ['paddle-env']);
  const missing = envProblems({ ...base, PADDLE_ENV: 'live', PADDLE_API_KEY: 'k' }, 'paddle');
  assert.deepEqual(keys(missing), ['env-missing']);
  assert.match(missing[0].label, /PADDLE_CLIENT_TOKEN, PADDLE_WEBHOOK_SECRET/);
});
