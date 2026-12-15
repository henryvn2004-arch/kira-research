# Paddle checkout: owner steps (click-through)

Paddle Billing is built next to PayPal and is OFF until you switch it. Nothing changes for buyers until step 8.
Paddle is the "merchant of record": it charges the buyer, handles sales tax/VAT and sends the invoice. The same Paddle
account ("Kira Tech") is also used by bizdirectasia.com: each site has its own webhook, so keep the two apart.

## A. Sandbox first (test money, no real card)
1. Open https://sandbox-vendors.paddle.com and create a sandbox account (it is separate from your live account).
2. Developer tools > Authentication > **API keys** > New API key. Name "kira sandbox". Give it these permissions:
   Transactions (read + write), Customers (read), Adjustments (read). Copy the key (shown once).
3. Same page > **Client-side tokens** > New client-side token. Name "kira sandbox". Copy the token (starts with `test_`).
4. Developer tools > Notifications > **New destination**:
   - Description: "kiraresearch.com"
   - Type: Webhook, URL: `https://kiraresearch.com/api/paddle-webhook`
   - Events to tick: **transaction.completed**, **adjustment.created**, **adjustment.updated** (nothing else)
   - Save, then open the destination and copy its **Secret key**.
   (bizdirectasia.com gets its own destination with its own URL; both sites ignore the other's events.)
5. Checkout > Checkout settings: set the **Default payment link** to `https://kiraresearch.com/en/pricing`.
   Paddle asks for it before it will open a checkout for an API transaction.
6. Vercel > project kira-research > Settings > Environment Variables (Production), add:
   | Name | Value |
   |---|---|
   | `PADDLE_ENV` | `sandbox` |
   | `PADDLE_API_KEY` | the sandbox API key |
   | `PADDLE_CLIENT_TOKEN` | the sandbox client-side token |
   | `PADDLE_WEBHOOK_SECRET` | the destination secret key |
   Optional: `PADDLE_TAX_CATEGORY` (default `standard`; must be a category Paddle approved for you) and
   `PADDLE_TAX_MODE` (default `account_setting`; `internal` makes the shown price include tax so a buyer pays exactly
   the whole-dollar price). Then Deployments > Redeploy so the variables load.
7. Make sure `GUEST_ACCESS_SECRET` is already set (the stage-0 guest checkout needs it).
8. https://kiraresearch.com/en/admin/config > Checkout:
   - turn on the item you want to test (for example "Sell expert-interview transcripts"), if it is off;
   - set **Payment provider** to `paddle`; save. It is live within about a minute.
9. Test purchase: open a transcript (or report/list) page, tick the withdrawal box, Buy. In the Paddle window use the
   test card `4242 4242 4242 4242`, any future date, CVC `100`. You should land back on the page unlocked, and get the
   receipt email. In Paddle sandbox > Transactions the sale shows as Completed; Developer tools > Notifications >
   the destination > Logs shows `transaction.completed` with status 200.
10. Test a refund: Paddle sandbox > Transactions > the sale > Refund. After Paddle approves it, the purchase shows as
    refunded and access closes. (Refunds in the live account may need Paddle's approval first.)

## B. Domain approval and going live
1. Paddle live account (https://vendors.paddle.com) > Checkout > **Website approval**: add `kiraresearch.com`.
   Paddle reviews the site. The pages it looks at exist: /en/terms, /en/privacy, /en/refund-policy (all in the footer),
   pricing on /en/pricing and each item page.
2. **Fill in the seller identity** in the repo before submitting: in `public/en/terms.html` and
   `public/en/refund-policy.html` replace `[KIRA TECH LEGAL NAME]`, `[ADDRESS]`, `[TAX CODE]` (ask Claude to do it; you
   give the three values). Paddle will reject a site that shows placeholders.
3. When approved, repeat A.1 to A.6 in the LIVE account (new API key, client token and destination, same URL and
   events). In Vercel change the four variables to the live values and set `PADDLE_ENV` = `live`, then Redeploy.
4. Make one real purchase with your own card (cheapest transcript), check the receipt and the unlock, refund it in
   Paddle. Then leave `checkout.provider` = `paddle`.
5. To go back to PayPal at any time: /en/admin/config > Payment provider > `paypal`.

## C. Later: a second Paddle account (Singapore company)
Create its keys the same way, add them in Vercel as `PADDLE_SG_API_KEY`, `PADDLE_SG_CLIENT_TOKEN`,
`PADDLE_SG_WEBHOOK_SECRET`, and set `PADDLE_ACCOUNT` = `sg`. No code change.

## What is not covered
- Subscriptions (Month/Annual) stay on PayPal.
- The Japanese, Korean and Chinese terms pages do not yet mention Paddle (the English terms and refund policy do).
