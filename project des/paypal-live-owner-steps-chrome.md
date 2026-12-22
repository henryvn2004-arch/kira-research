# PayPal Live tạm thời — note cho Claude in Chrome

Mục tiêu: mỗi site có MỘT REST app Live riêng, nằm trong đúng tài khoản PayPal business, rồi dán Client ID + Secret vào Vercel (Production) của đúng project.

## Bản đồ site, tài khoản, project

| Site | Tài khoản PayPal business | Vercel project | Webhook |
|---|---|---|---|
| kiraresearch.com | maneki.neko@bizdirectasia.com (chờ Henry xác nhận pháp nhân) | `prj_CMj7yCKj6dTUqYmlWy959wmiTnQK` | Không cần (code KIRA không dùng webhook PayPal) |
| bizdirectasia.com | maneki.neko@bizdirectasia.com | (chờ đọc repo) | Cần nếu có Subscriptions (chờ đọc repo) |
| tuviminhbao.com | contact@tuviminhbao.com | project app-tuvi | Cần: `app/api/paypal-webhook`, đăng ký dưới đúng app sở hữu `PAYPAL_CLIENT_ID` |
| hororacle.com | contact@tuviminhbao.com | (chờ đọc repo) | (chờ đọc repo) |

Biến env cần có: `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_MODE=live` (tuviminhbao + kiraresearch).

## Luật cho Chrome (bắt buộc)
- Không dán Client ID/Secret vào chat hay file. Khi báo lại chỉ nói 4 ký tự cuối.
- Không bấm Reset / Regenerate / Delete với key hay app đang chạy.
- Không xoá webhook có sẵn.
- Không mua hàng, trừ lần mua thử Henry đồng ý.
- Dừng và giao lại Henry ở: xác minh danh tính, selfie, OTP/2FA, chữ ký, form thuế, số tài khoản ngân hàng, tải giấy tờ.

## Bước làm (mỗi site)
1. Vào developer.paypal.com, đăng nhập đúng tài khoản business của site, chuyển sang tab **Live**.
2. Apps & Credentials, bấm Create App, tên `<site>-live` (ví dụ `kira-live`). Nếu đã có app Live cùng tên thì dùng lại, không tạo thêm.
3. Mở app, copy Client ID và Secret, dán thẳng vào Vercel: project của site, Settings, Environment Variables, Production. Sửa giá trị cũ nếu đã có biến cùng tên.
4. Site cần webhook: trong CHÍNH app vừa tạo, Add Webhook, URL do Claude cung cấp cho từng site, chọn sự kiện Claude liệt kê. Sau đó so Client ID trên trang app chứa webhook với biến Vercel, từng ký tự.
5. Redeploy production (bấm Redeploy ở Vercel), báo Henry.

Sau khi Chrome xong, Claude bật công tắc và Henry mua thử 1 đơn nhỏ rồi hoàn tiền.
