# PayPal Live tạm thời — note cho Claude in Chrome

Mục tiêu: mỗi site có MỘT REST app Live riêng, nằm trong đúng tài khoản PayPal business, rồi dán Client ID + Secret vào Vercel (Production) của đúng project. Đây là cầu tạm trong lúc chờ merchant of record duyệt; không xoá code hay công tắc MoR.

## Bản đồ site, tài khoản, biến Vercel (đọc từ code ngày 2026-12-22)

| Site | Tài khoản PayPal business | Biến cần đặt (Production) | Webhook |
|---|---|---|---|
| kiraresearch.com | maneki.neko@bizdirectasia.com (chờ Henry xác nhận pháp nhân) | `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_MODE=live` | Không cần |
| bizdirectasia.com | maneki.neko@bizdirectasia.com | `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_ENV=live` (tên khác KIRA), `PAYPAL_WEBHOOK_ID`, `BILLING_PROVIDER=paypal`, `PAYPAL_PLAN_{PRO,TEAM}_{MONTH,YEAR}` | Cần: `/api/billing/paypal/webhook` (sự kiện BILLING.SUBSCRIPTION.* và PAYMENT.SALE.*, PAYMENT.CAPTURE.*) |
| tuviminhbao.com | contact@tuviminhbao.com | `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_MODE=live`, `PAYPAL_WEBHOOK_ID` | Cần: `/api/paypal-webhook` (CHECKOUT.ORDER.APPROVED, PAYMENT.CAPTURE.COMPLETED) |
| hororacle.com | contact@tuviminhbao.com | `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_MODE=live`, `PAYPAL_WEBHOOK_ID`, `PAYMENT_PROVIDER=paypal` (hiện là `dodo`) | Cần: `/api/paypal-webhook` (PAYMENT.CAPTURE.COMPLETED, DENIED, REFUNDED) |

Ghi chú theo site:
- **bizdirectasia:** gói Pro/Team theo tháng/năm là PayPal Billing Plan. Plan phải tạo trong app Live (script `web/scripts/paypal-setup.mjs`, chạy bởi Claude, không phải Chrome); id plan dán vào 4 biến `PAYPAL_PLAN_*`. Không dùng id plan sandbox.
- **hororacle:** webhook thiếu `PAYPAL_WEBHOOK_ID` thì code từ chối (fail-closed), nên phải đăng ký webhook trước khi bật bán.
- **tuviminhbao + hororacle** dùng chung tài khoản nhưng PHẢI là hai REST app khác nhau, mỗi app một webhook.
- Webhook phải nằm dưới ĐÚNG app sở hữu `PAYPAL_CLIENT_ID` của site đó (so từng ký tự).
- URL webhook = `https://<domain>` + đường dẫn ở bảng trên.

## Luật cho Chrome (bắt buộc)
- Không dán Client ID/Secret vào chat hay file. Khi báo lại chỉ nói 4 ký tự cuối.
- Không bấm Reset / Regenerate / Delete với key hay app đang chạy.
- Không xoá webhook có sẵn.
- Không mua hàng, trừ lần mua thử Henry đồng ý.
- Dừng và giao lại Henry ở: xác minh danh tính, selfie, OTP/2FA, chữ ký, form thuế, số tài khoản ngân hàng, tải giấy tờ.

## Bước làm (mỗi site)
1. Vào developer.paypal.com, đăng nhập đúng tài khoản business của site, chuyển sang tab **Live**.
2. Apps & Credentials, Create App, tên `<site>-live`. Nếu đã có app Live cùng tên thì dùng lại.
3. Copy Client ID và Secret, dán thẳng vào Vercel: project của site, Settings, Environment Variables, Production. Sửa giá trị cũ nếu trùng tên biến.
4. Site cần webhook: trong CHÍNH app vừa tạo, Add Webhook với URL và sự kiện ở bảng trên, rồi dán Webhook ID vào `PAYPAL_WEBHOOK_ID`.
5. Đặt các biến công tắc ở bảng trên (`PAYPAL_MODE` / `PAYPAL_ENV` = live, `PAYMENT_PROVIDER`, `BILLING_PROVIDER`).
6. Redeploy production, báo Henry (chỉ nói 4 ký tự cuối của key).

Sau khi Chrome xong, Claude kiểm lại, bật công tắc DB (KIRA), Henry mua thử 1 đơn nhỏ rồi hoàn tiền.

## Chuyển ngược sang MoR khi được duyệt
- **kiraresearch.com:** `checkout.provider` = `paddle` trong `/en/admin/config` (PayPal Subscriptions vẫn chạy PayPal).
- **bizdirectasia.com:** `BILLING_PROVIDER` = `fastspring` (hoặc `paddle`).
- **hororacle.com:** `PAYMENT_PROVIDER` = `dodo`.
- **tuviminhbao.com:** công tắc `billing.dodo_enabled` bật theo CLAUDE.md của app-tuvi.
