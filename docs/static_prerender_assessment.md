# Đánh giá: dựng sẵn trang tĩnh ngoài Vercel cho kira-research

Ngày: 2026-12-08 · Người đánh giá: worker chỉ-đọc · Không đổi code/`public/`/`api/`/`vercel.json`.

## Kết luận (10 dòng)

1. **Kira vốn rẻ**: ước ~$0,8/ngày ≈ **$24/tháng** giá niêm yết (≈ 4–5% hóa đơn team; bizdirectasia ≈ 80%). Mọi phương án dưới đây chỉ ăn vào khoản $24 này.
2. **Không nên dựng sẵn toàn bộ như hororacle.** Giảm tối đa ~$12–15/tháng, nhưng tốn 2–3 tuần công + rủi ro lệch dữ liệu/SEO. Không đáng.
3. Kira **không có dòng ISR Writes** (không Next.js; mẫu billing 04/12 chỉ thấy ISR ở bizdirectasia/hororacle/checkduan). Chi phí của kira nằm ở **Fluid Provisioned Memory + Active CPU + Invocations + Fast Origin Transfer** khi cache CDN trượt, cộng CDN Requests.
4. Nguyên nhân gốc: **bot cào đuôi dài**, không phải người. 7 ngày qua: ~2.900 lượt xem trang thật, nhưng ~10.300 lần bot chạm hàm render (chỉ đếm `ssr`+`geo`). Meta-ExternalAgent 42% (96% là URL chỉ chạm 1 lần), Googlebot 26%, Bing 13%.
5. Vì phần lớn là URL chỉ chạm 1 lần, **kéo dài TTL cache gần như không giúp** (chỉ giúp URL lặp). Chỉ có 2 cách cắt: chặn bot không có giá trị, hoặc dựng sẵn.
6. **Việc đáng làm nhất theo $/công: chặn Meta-ExternalAgent** (Firewall rule hoặc robots) → ước tiết kiệm **$2–4/tháng**, 0 dòng code. Cần founder quyết vì robots.txt đang ghi "AI crawlers được phép (2026-11-24)".
7. Làm thêm (nửa ngày): cache dài hơn cho trang đã publish + cache tag + xoá cache khi publish → $1–3/tháng.
8. Dựng sẵn **chỉ thử thí điểm market maps** nếu muốn (3–5 ngày, ~$3–6/tháng) — chưa khuyến nghị.
9. Tổng khả thi thực tế: **$5–10/tháng** (≈ 20–40% phần kira), độ tin cậy **thấp–vừa** vì chưa có billing tách theo project.
10. Phần lớn tiền nằm ngoài kira: Observability Events (~$1,17 ngày 04/12 — dòng lớn nhất cả team, sắp tắt) và bizdirectasia. Nên dồn công vào đó.

---

## 0. Bổ sung: số đo thật từ Vercel observability (session chỉ huy, ngày UTC 07/12)

Đây là **số request đo thật**; phần **$ vẫn là ước** (billing chỉ cho tổng team).

| Chỉ số | Giá trị |
|---|---|
| Request vào kira | ~65.000/ngày; **~42.300 không phải bot**, còn lại meta-webindexer 9.548, bingbot 3.880, googlebot 2.865, meta-externalagent 2.075, oai-searchbot 2.070, googleother 355, perplexitybot 343 |
| Function invocations | **34.440/ngày** |
| Middleware invocations | **32.940/ngày** (gần bằng số function invocations) |
| Top path (invocations) | `/api/consent-region` 2.469 · `/zh/market-maps` 1.441 · `/api/public/segment-reports` 1.420 · `/api/track` 1.020 · `/ja/market-maps` 839 · `/en/market-maps` 602 · `/ko/market-maps` 366 · `/` 126 · `/api/preview-html` 106 · `/api/market-data` 104 |
| Đuôi dài | top 12 chỉ ~8,7k; **~25k/ngày còn lại** nằm ở đuôi dài (market-maps hub/country/map + ssr/geo) |

Điều chỉnh so với các phần dưới:
- **Meta không chỉ là Meta-ExternalAgent.** `meta-webindexer` (9,5k request/ngày) nhiều hơn `meta-externalagent` (2,1k). Số 10.300 và "42%" ở trên chỉ là bot chạm hàm `ssr`/`geo` trong 7 ngày (`geo_hits`, không có webindexer trong danh sách bot đó); đừng cộng với số này. Cần xét chặn cả hai theo User-Agent, và kiểm tra xem webindexer có gây function invoke hay chỉ là request CDN trúng cache (chưa tách được).
- **Tải do "không phải bot" lớn hơn tôi tưởng** (42,3k request): trong đó có `/api/consent-region` và `/api/track` gọi từ trình duyệt mỗi lần xem trang, cộng `/api/public/segment-reports` (1,4k) và `/zh/market-maps` (1,4k, nhiều hơn `/en`, đáng điều tra: có thể là một nguồn/crawler ẩn danh).
- **Việc rẻ mới**, không cần dựng sẵn:
  1. `/api/consent-region`: hiện trả `Cache-Control: private, max-age=3600` → CDN không đệm, mỗi pageview (hết 1 giờ) là 1 invocation (~2,5k/ngày ≈ 7% tổng). Không đệm CDN được vì kết quả phụ thuộc quốc gia người xem (`x-vercel-ip-country`), nhưng có thể bỏ hàm: dùng Vercel Edge Config/ Middleware đã có sẵn (middleware đã chạy ở mọi request, đọc được geo) hoặc tăng `max-age` lên 1 ngày + lưu `localStorage` phía client (consent.js đã nhớ 1 ngày). Công ~1–2 giờ, tiết kiệm ước <$1/tháng nhưng gọn.
  2. `/api/public/segment-reports` đã `s-maxage=86400`, nhưng vẫn 1,4k invocations/ngày → nhiều key khác nhau (tham số). Nên xem tham số thực tế.
  3. **Middleware 32,9k invocations/ngày** ≈ gần như mọi request: đây là lý do mạnh hơn để gỡ `middleware.js` (chỉ phục vụ host `studio.`). đơn giá middleware chưa tra được (trang giá Vercel ghi "Regional"); ước <$1/tháng, nhưng cũng thêm độ trễ cho mọi trang.

Tổng kết thay đổi: kịch bản A–E ở §3 vẫn đúng hướng; dựng sẵn vẫn **không** đáng, vì tải không-bot (~42k) không đến từ trang SSR dài đuôi mà từ gọi API nhỏ và trang map hub; dựng sẵn không giải quyết chúng.

## 1. Kiểm kê trang và route (số liệu DB 08/12/2026, chỉ SELECT)

Tất cả chạy bằng **hàm serverless** `api/*` qua `rewrites` trong `vercel.json`; không có trang nào là file tĩnh ngoài trang giới thiệu/pricing/auth/admin.

| Loại | Số bản ghi | URL (× 4 ngôn ngữ) | Hàm / nguồn | Header cache CDN hiện tại | Tần suất đổi | Dòng phí gây ra |
|---|---|---|---|---|---|---|
| Report đã publish `/:loc/reports/:slug` | 235 (951 bản dịch) | ~940 | `api/ssr.js` ← Supabase (`living_reports`, `report_translations`, + 2 query slot KQ/KB) | 10 phút + SWR 10 phút | Hiếm (publish/refresh) | Invocations, Memory, CPU, FOT |
| Coming-soon placeholder (cùng URL `/reports/:slug`) | ~2.700 topic chưa có report | ~10.800 (chỉ 195 EN được index) | `api/ssr.js` `renderSoon` | như trên (noindex) | Đổi trạng thái khi publish | như trên — **bot cào nhiều** |
| Insights `/:loc/insights/:slug` | 624 (2.265 bản dịch) | ~2.265 | `api/ssr.js` | 10 phút + SWR 10 phút | Thêm hằng ngày | như trên |
| Transcripts `/:loc/experts/transcripts/:slug` | 127 (507 bản dịch) | ~507 | `api/ssr.js` | 10 phút + SWR 10 phút | Thêm 3/ngày | như trên |
| Market map `/:loc/market-maps/:country/:segment` | 4.654 (3.476 indexable) | tối đa ~18.600 URL, index được ít hơn (cần bản dịch hiện hành) | `api/market-maps.js` + `render.js` ← `market_maps` + `market_map_names` + **gọi API bizdirect lúc render** (timeout 1,5 s) | **1 ngày + SWR 3 ngày + stale-if-error 7 ngày** (đã chỉnh ở PR #220) | Hàng tháng | Hàm + CDN |
| Hub / country hub market-maps | 1 hub + ~15 country × 4 | ~64 (+ biến thể query `?page=&country=…` noindex) | `api/market-maps.js`, đọc cả chỉ mục 4.654 hàng, giữ 10 phút trong RAM | 1 ngày + SWR | Hàng tháng | Hàm (nặng nhất mỗi lần) |
| `/:loc/markets`, `/markets/:country`, `/markets/:country/:segment`, `/trade/...` | không đếm được qua SQL nhanh (kira_answers/field_claims) | — | `api/geo.js` (founder: `/en/markets` 2–4 s) | 6 giờ + SWR 1 ngày | Hàng tuần (cron Chủ nhật) | CPU/Memory theo giây chạy |
| Library / insights list `/:loc/library`, `/insights`, transcripts list | 1 + 1 + 1 × 4 | ~12 | `api/listing.js` | 1 giờ + SWR 1 ngày | Hàng ngày | nhỏ |
| Data dashboard `/:loc/data/:slug` | 15 market | ~15 (ja/ko/zh trỏ về EN) | `api/econ-page.js` | 1 giờ + SWR 1 ngày | Hàng tuần/ngày | nhỏ |
| Sitemap (index + en/ja/ko/zh + 4 market-maps) | 9 file | 9 | `api/sitemap.js` | 1 giờ + SWR 1 ngày | Hàng ngày | nhỏ |
| Trang chủ `/` | 1 | 1 | `api/home.js` | 1 giờ + SWR | hiếm | nhỏ |
| Preview 5 trang đầu `/api/preview-html` | theo report | theo report | đọc HTML từ Storage riêng + cắt (`preview-slice.js`) | 1 giờ + SWR 1 ngày | hiếm | nhỏ |
| Động bắt buộc: `/api/library-*`, `subscription`, `checkout`, `my-library`, `track`, `topic-request`… | — | — | `api/*` | no-store | luôn đổi | không thể tĩnh |
| Mọi request vào trang | — | — | `middleware.js` (Edge) chạy trước cả khi cache hit — chỉ để rewrite host `studio.` (Studio đã đóng băng) | — | — | Middleware invocations + "CDN Requests – Additional CPU Duration" (~$0,014/ngày cả team) |

Lưu ý: bảng `geo_hits` chỉ ghi bot chạm **hàm** `ssr`/`geo` (không ghi market-maps, listing) và chỉ khi cache trượt → số bot chạm market-maps chưa đo được.

**Traffic người thật 7 ngày** (`site_events`, pageview): map 870 · hub market-maps 788 · insight 191 · report 189 · markets 125 · library 58 · transcript 30 · khác 625 → ~2.900 lượt. Tức người dùng gần như không tạo tải; **bot mới là khách chính**.

**Bot chạm hàm 7 ngày** (`geo_hits`): Meta-ExternalAgent 4.325 (4.166 URL khác nhau), Googlebot 2.681 (2.128 URL), bingbot 1.327 (736), PerplexityBot 910, OAI-SearchBot 593, GPTBot 235, ChatGPT-User 173, còn lại <100. Tổng 10.317.

## 2. Khả thi dựng sẵn

| Loại | Dựng sẵn được? | Ghi chú |
|---|---|---|
| Report đã publish (phần SSR) | **Được** | Trang SSR chỉ dùng trường công khai (abstract, preview, toc, glossary, KQ, KB). Paywall/mua/preview nằm ở JS client + `/api/*` động, không bị ảnh hưởng. |
| Coming-soon | Được nhưng vô ích | Đổi trạng thái khi publish; noindex; có thể giữ động. |
| Insights, transcripts | Được | Đổi rất ít sau publish. Transcript chỉ SSR phần miễn phí (~15% đầu); phần khoá không ra khỏi server. |
| Market map | **Được, tốt nhất** | Thuần hàm của 1 hàng DB (`renderDocument`). Hai điểm cần xử lý: (a) công tắc `checkout.list_enabled` và `marketmaps.indexing_enabled` được "đóng băng" vào HTML → đổi công tắc phải dựng lại (~giờ máy) hoặc chuyển nút mua sang JS đọc `/api/checkout-status`; (b) khối danh sách bizdirect gọi live lúc render → dựng sẵn thì cập nhật theo lần dựng. |
| Hub / country hub | Không nên | Lọc theo query, đọc cả chỉ mục; giữ động + cache. |
| `/markets`, `/trade` | Được nhưng chậm dựng (2–4 s/trang) | Dữ liệu đổi hàng tuần; nên tối ưu truy vấn trước. |
| My Library, mua, subscription, quyền xem, preview | **Phải giữ động** | Không đụng. |

**Lưu ở đâu & rewrite thế nào.**
- *Không được đặt file vào `public/`*: file khớp sẽ che rewrite (Gotcha #12), làm rơi luôn rewrite `report-og` theo user-agent bot mạng xã hội; và hàng chục nghìn file HTML (ước 60–150 KB/trang → ~2 GB thô) làm phình deploy.
- Kho ngoài: dùng **external rewrite** trong `vercel.json` dạng `{"source":"/en/market-maps/:country/:segment","destination":"https://<kho>/en/market-maps/:country/:segment.html"}`. Đích là URL tuyệt đối nên không dính cleanUrls (Gotcha #10–#11); giữ nguyên dạng `:slug` đơn giản (Gotcha #3/#13). Chưa kiểm: external rewrite có tính Fast Origin Transfer/CDN request thế nào → **phải thí điểm và đọc billing** trước khi tin con số tiết kiệm.
- Cloudflare R2 phù hợp (Content-Type HTML chuẩn, egress miễn phí). Supabase Storage **không khuyến nghị**: (i) cùng project Micro từng sập 522 ~17 giờ ngày 02/12 → trang sập theo; (ii) tôi nhớ Supabase ép HTML về `text/plain` ở bucket công khai nhưng **chưa kiểm** — cần thử.
- Cần fallback: rewrite có điều kiện không có trong Vercel; nếu file chưa dựng thì đích 404. Cách an toàn: dựng sẵn mọi URL trước khi bật rewrite, hoặc để hàm làm "origin" cho file thiếu.

**Làm mới hằng tuần (chỉ trang đổi).**
- Map: `scripts/load-market-maps.mjs` đã biết slug nào đổi → dựng lại đúng các slug đó (+ bản dịch khi `translate.py` chạy).
- Report/insight/transcript: bước publish của Routine gọi dựng 1 slug × 4 locale + trang list; cron đêm quét `updated_at` để bắt thay đổi KQ/KB (danh sách công ty).
- Công tắc robots (`marketmaps.indexing_enabled`, `ondemand`…) đổi → dựng lại cả nhóm; chấp nhận được vì hiếm.
- Sitemap giữ ở hàm hiện tại (không đổi). hreflang/canonical/noindex do cùng hàm render nên giữ nguyên nếu tái dùng đúng code.

## 3. Phương án rẻ hơn không cần dựng sẵn (xếp theo $ trên công)

| # | Việc | Công | Tiết kiệm/tháng (ước) | Ghi chú |
|---|---|---|---|---|
| A | Chặn/giới hạn **Meta-ExternalAgent** bằng Vercel Firewall (hoặc `Disallow` trong robots.txt) | 15 phút, 0 code | **$2–4** | Chiếm 42% lần render logged, 96% URL chỉ 1 lần. Là bot huấn luyện, không phải search/trích dẫn. Founder quyết (robots.txt hiện cho phép AI). Firewall chắc hơn robots. |
| B | Report/insight/transcript **đã publish**: `s-maxage` 1 ngày + SWR 7 ngày, thêm `Vercel-Cache-Tag`, xoá tag khi publish/refresh (REST invalidate-by-tags). Giữ ngắn cho coming-soon (để lúc publish trang đổi ngay) | ~0,5 ngày, sửa `api/ssr.js` + 1 dòng ở bước publish | **$1–3** | Chỉ giúp URL được chạm lặp lại (bot chạm 1 lần thì không). |
| C | `geo.js` 6 giờ → 1 ngày + SWR 7 ngày; map 1 ngày → 7 ngày (dữ liệu hàng tháng) | 10 phút | $0,5–1 | Cùng giới hạn như B. |
| D | Xoá `middleware.js` (Studio đóng băng) hoặc thu hẹp | 1 giờ, cần chắc Studio không dùng | <$1 | Bỏ 1 Edge invocation/request. Founder xác nhận Studio. |
| E | Bỏ `includeFiles: skills/.../templates/*` ở `api/*.js` (nhồi vào mọi hàm) | 1 giờ + test | <$1, giảm cold start | Rủi ro vỡ hàm cần template → test kỹ. |
| F | Thí điểm dựng sẵn **market maps** lên R2 | 3–5 ngày | $3–6 | Xem §4. |
| G | Dựng sẵn toàn bộ (như hororacle) | 2–3 tuần | $12–15 tối đa | Không khuyến nghị. |

## 4. Ước tính chi phí

**Giá tra ngày 2026-12-08 từ trang chính thức:**
- Cloudflare R2 (developers.cloudflare.com/r2/pricing): lưu **$0,015/GB-tháng**, Class A **$4,50/triệu**, Class B **$0,36/triệu**, egress **miễn phí**; miễn phí hằng tháng 10 GB, 1 triệu Class A, 10 triệu Class B.
- Supabase (supabase.com/pricing, docs storage): Pro gồm 100 GB lưu (vượt **$0,0213/GB**), 250 GB egress (vượt **$0,09/GB**), 250 GB cached egress (vượt **$0,03/GB**).
- Vercel (vercel.com/docs/pricing, cập nhật 2026-09-14): Blob và Fast Origin Transfer/CDN Requests ghi "Regional" — **không có số cố định trên trang**; đơn giá thực lấy từ mẫu billing 04/12: Provisioned Memory ~$0,0106–0,0183/GB-giờ tuỳ vùng (iad1 $0,0106), Fast Origin Transfer $0,06–0,43/GB tuỳ vùng. Chưa tra được giá Blob → **không dùng Blob** trong đề xuất.
- Số trong đề xuất hororacle không được dùng làm sự thật.

**(a) Chi phí hiện tại của riêng kira.** Billing API (`list_billing_charges`) có `ProjectName` nhưng công cụ chỉ trả mẫu 100/585 bản ghi mỗi ngày → **không tách theo project được**. Quan sát được: ngày 04/12 cả team $4,99 gồm Observability $1,17, Memory $0,82, CDN Requests $0,69, Pro $0,67, FOT $0,53, Active CPU $0,38, Speed Insights $0,33, Invocations $0,18. Con số founder cho kira ≈ $16 (18/11→07/12, ~20 ngày) → **≈ $0,8/ngày ≈ $24/tháng**. Phân bổ theo dòng là **giả định** (cùng tỉ lệ team): hàm (Memory+CPU+Invocations+FOT) ~60–70% ≈ $14–17; CDN Requests ~15–20% ≈ $4–5; còn lại (Speed Insights Plus, build, firewall…) ≈ $2–4. Lệnh `create_observability_query` báo 400 với mọi cách khai scope tôi thử nên **không có số request thật theo route** (cần session chỉ huy chạy hộ nếu muốn).

**(b) Sau thay đổi.** R2 cho 18–25k file ≈ 2 GB: lưu **$0** (dưới 10 GB miễn phí), ghi 25k ≪ 1 triệu miễn phí → **$0**; đọc: Vercel đệm nên chỉ vài trăm nghìn Class B ≪ 10 triệu miễn phí → **$0**. Supabase Storage ở mức này cũng nằm trong hạn Pro ($0). Tức **kho lưu trữ gần như miễn phí; tiền thật nằm ở Vercel** (CDN Requests vẫn tính vì mọi request vẫn qua Vercel, cộng khả năng có FOT khi proxy rewrite).

**(c) Một lần / mỗi lần dựng lại.** Dựng ~18,6k map × 4 ngôn ngữ ở ~0,2–0,5 s/trang ≈ 1–2,5 giờ máy trên CI/container (0 đồng Vercel); toàn bộ ~25k trang ≈ 2–4 giờ. Công viết script + rewrite + kiểm: 3–5 ngày (chỉ map) hoặc 2–3 tuần (toàn bộ). Dựng lại do đổi khuôn: vài giờ máy.

**(d) Giảm/tháng (khoảng thấp–cao):**

| Phương án | Thấp | Cao | Tin cậy |
|---|---|---|---|
| A (chặn Meta) | $2 | $4 | Vừa (đo bot thật; chưa đo bot ở market-maps) |
| B + C (TTL/tag) | $1 | $4 | Thấp |
| D + E | $0,5 | $1,5 | Thấp |
| **A–E gộp** | **$4** | **$9** | Thấp–vừa |
| F (thêm khi đã làm A–E) | $2 | $5 | Thấp (chưa kiểm chi phí external rewrite) |
| G (toàn bộ) | $10 | $15 | Thấp |

Thẳng thắn: kira ~$24/tháng nên **làm xong tiết kiệm tối đa ~$15, thực tế $5–10** — không đáng cho dự án 2–3 tuần. Cùng công sức đó ở bizdirectasia (~$300/chu kỳ) cho kết quả gấp chục lần.

## 5. Rủi ro

| Rủi ro | Mức | Xử lý |
|---|---|---|
| **Lộ nội dung trả phí qua file tĩnh công khai** | Cao nếu làm sai | Trang SSR hiện chỉ dùng trường công khai; **dựng sẵn bằng đúng hàm render hiện có**, không bao giờ đọc `reports-html` / `reports-html-full` / `outputs/`. Bucket dựng sẵn riêng, chỉ HTML của trang công khai; thêm kiểm tra tự động: chuỗi đặc trưng của trang full (class `.kp-*` trang >5, `limitPreviewPages`) không xuất hiện. Không đưa vào repo công khai (luật "Report artifacts are private"). Lưu ý: `ssr.js` dùng `select=*` trên `living_reports` — khi dựng sẵn phải lọc cột, đừng dump nguyên hàng. |
| Lệch dữ liệu với DB | Vừa | Công tắc (`checkout.*`, `marketmaps.indexing_enabled`), danh sách công ty, bản dịch mới → cần dựng lại theo sự kiện + cron quét `updated_at`. |
| SEO | Vừa | Giữ nguyên URL/canonical/hreflang/noindex; lỗi 404 do file thiếu → Google bỏ trang. Pilot một nhóm, theo dõi Search Console. |
| Cache cũ sau cập nhật | Vừa | Cache tag + invalidate khi publish (phương án B). |
| Xung đột `vercel.json` | Thấp–vừa | Không đặt file trong `public/` (Gotcha #12); rewrite đích tuyệt đối; giữ `:slug` đơn giản (Gotcha #3/#13); bot-UA rewrite `report-og` phải đứng trước (đã đúng thứ tự hiện tại). |
| Phụ thuộc kho ngoài sập | Vừa | Không dùng Supabase Storage cùng project Micro; R2 + giữ hàm làm đường lùi. |
| Chặn Meta làm mất lượt trích dẫn AI | Thấp | Meta-ExternalAgent là cào huấn luyện; bot search/trích dẫn (OAI-SearchBot, Claude-SearchBot, Perplexity) giữ nguyên. |
| Đo sai | — | Chưa có billing/request theo project; mọi số tiết kiệm là ước, cần đo lại sau 1 tuần. |

## 6. Khuyến nghị

**Không làm** dựng sẵn toàn bộ. **Làm một phần**, theo thứ tự:

1. **(Founder quyết)** Chặn Meta-ExternalAgent: Vercel Firewall rule trong dashboard (Settings → Firewall → custom rule, User-Agent chứa `meta-externalagent` → Deny) và/hoặc thêm vào robots.txt. Đo lại 1 tuần.
2. Tắt Observability như đã định (~$35/tháng cả team, lớn hơn mọi thứ trong báo cáo này).
3. Nửa ngày kỹ thuật: cache dài + cache tag + invalidate khi publish cho trang đã publish (B, C); gỡ middleware nếu Studio không còn dùng (D — **founder xác nhận Studio**).
4. Sau 1–2 tuần đo billing tách project: nếu kira vẫn >$15/tháng thì thí điểm F (market maps → R2, ~2.000 URL đầu để đọc billing external rewrite). Nếu không, dừng.
5. Dồn công vào **bizdirectasia** (~$300/chu kỳ) — nơi đáng tiết kiệm thật.

**Việc cần founder quyết:** (i) chặn Meta-ExternalAgent hay không; (ii) Studio có còn dùng `studio.kiraresearch.com` không (để gỡ middleware); (iii) có chấp nhận thí điểm R2 (cần tài khoản Cloudflare) nếu số đo sau 2 tuần vẫn cao; (iv) có muốn một export billing theo project (Vercel → Usage → export CSV) để thay các ước tính ở §4a.

## Phụ lục — nguồn số liệu

- `vercel.json`, `api/ssr.js`, `api/market-maps.js`, `api/geo.js`, `api/listing.js`, `api/_lib/geo-hits.js`, `middleware.js`, `CLAUDE.md` (repo).
- Supabase `iygoynbnscednfzdsflc` (chỉ SELECT gộp): đếm bảng, `site_events` 7 ngày, `geo_hits` 7 ngày.
- Vercel billing `list_billing_charges` 2026-12-05 (mẫu 100/585 bản ghi; có `ProjectName` nhưng không đủ để tách).
- Giá: Cloudflare R2, Supabase, Vercel docs (tra 2026-12-08).
- Không đo được: kích thước HTML thực (site live bị proxy của sandbox chặn 403), số request Vercel theo route (observability query báo 400), số trang `/markets`/`/trade`.
