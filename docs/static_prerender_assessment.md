# Đánh giá: dựng sẵn trang tĩnh ngoài Vercel cho kira-research

Ngày: 2026-12-08 · Người đánh giá: worker chỉ-đọc · Không đổi code/`public/`/`api/`/`vercel.json`.

## Kết luận (10 dòng)

> **Cập nhật 08/12 (phạm vi mới: ngân sách + kịch bản ×3 sau launch): xem mục S.** Số liệu quan sát được từ Vercel observability thay các ước tính ở dưới; kết luận chính không đổi, nhưng mục tiêu số 1 giờ là bỏ Web Analytics (chi phí biên) và bảo vệ DB Micro.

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

## S. Cập nhật 08/12: ngân sách, kịch bản sau launch (×3 người thật), thiết kế lại "dựng sẵn"

**Ngân sách founder:** hạ tầng ≤ $200/tháng = Vercel ≤ $150 (5 project) + Supabase ≤ $50 (4 project). Kira ≲ $25 Vercel + Supabase Micro. Sàn cố định Vercel: Pro $20, Speed Insights ~$10 (chưa rõ project nào), Observability Plus ~$20 (sắp tắt).

### S1. Chi phí thật của kira theo dòng (cách tính: lượng đo của kira ÷ lượng đo cả team × dòng billing 04/12)

| Dòng | Kira / team (đo observability 04/12) | $/ngày kira |
|---|---|---|
| Provisioned Memory | 20,4 / 74,0 GB-giờ = 28% | 0,23 |
| Fast Origin Transfer | 0,95 / 2,64 GB = 36% | 0,19 |
| Active CPU | 1,45M / 6,75M ms = 21% | 0,08 |
| Function Invocations | 63k / 137k = 46% (07/12 chỉ 34k) | 0,08 |
| CDN Requests | 95k / 2,25M = 4% | 0,03 |
| Observability Events (sắp tắt) | ~7% | 0,08 |
| Web Analytics (`/_vercel/insights`) | 2,6k event/ngày | 0,05–0,08 |
| **Tổng usage** | | **~0,55–0,75 → $17–22/tháng** |

Khớp con số founder ($16/20 ngày). 07/12 nhẹ hơn (34k invocation, 18,6 GB-giờ) ≈ $0,52/ngày ≈ **$16/tháng**. Chưa cộng Pro $20 chung và Speed Insights Plus (không thấy `/_vercel/speed-insights` trong top path → nhiều khả năng không phải kira).
**Cái gì đốt tiền:** 87% GB-giờ hàm là render trang dài đuôi: `/api/ssr` 7,8 + `/api/market-maps` 6,2 + `/api/geo` 2,3 (07/12, tổng 18,6). Các API nhỏ (`consent-region`, `track`, `segment-reports`) cộng lại <$0,03/ngày.

### S2. Kịch bản sau launch (~16/12): người thật ×3, bot giữ nguyên

| Dòng ($/ngày) | Hiện tại (07/12) | ×3 người thật |
|---|---|---|
| Memory | 0,21 | 0,28–0,40 |
| FOT | 0,10 | 0,14–0,20 |
| CPU + Invocations | 0,09 | 0,12–0,20 |
| CDN Requests | 0,02 | 0,04–0,06 |
| Web Analytics | 0,08 | 0,15–0,25 |
| Observability (nếu chưa tắt) | 0,05 | 0,10 |
| **Tổng** | **0,55 (~$16/th)** | **~1,0 (~$30/th); khoảng $22–40** |
| Nếu tắt Observability + bỏ Web Analytics | 0,42 | 0,6–0,8 → **$18–24/th, vừa ngân sách $25** |

Giả định: mỗi lần mở trang người thật sinh ~15 request (đo: nav.js 2,7k lần vs 42k request không-bot), ~20% lượt rơi vào trang chưa có cache. Tin cậy: thấp–vừa.
**Chi phí biên mỗi +100k lượt mở trang:** Web Analytics $3,00 (100k event × $0,03/1k, docs Vercel) + CDN Requests ~$0,46 (1,5M request × $0,31/triệu, suy từ billing) + gọi `track`/`consent-region` ~$0,17 + render trang chưa cache ~$0,23 ≈ **$3,9 (+$0,8 nếu Observability còn bật)**. **Web Analytics chiếm ~75% chi phí biên**; bỏ script này (first-party `track.js` đã có) còn ~$0,9/100k. Founder đã giữ add-on này ở PR #221 → cần quyết lại.

### S3. 42k request "không phải bot": là gì và có đáng tối ưu không

Top path 07/12 (~33k trong 65k request): JS/CSS tĩnh ~15k (`nav.js` 2,8k, `cite-copy.js` 2,6k, `market-map-buy.js` 1,4k, `consent.js` 1,2k, `track.js` 1,2k, `kira.css` 1,2k…), icon/manifest ~2,3k, Vercel analytics 3,1k, API ~5,7k (`consent-region` 2,5k, `segment-reports` 1,8k, `track` 1,0k), hub market-maps ~6,3k (`/ja` 2,8k, `/en` 1,7k, `/zh` 1,5k, `/ko` 0,4k).
**Chi phí thật của 42k request này chỉ ~$0,013/ngày** (CDN Requests). Gọi API nhỏ ~$0,02/ngày. Nên tối ưu vì tăng trưởng và độ gọn, không vì tiền hiện tại:
- **`/zh/market-maps`: 1.462 request → 1.441 invocation (gần 100% trượt cache).** Hub lọc bằng query (`?q=&industry=&page=…`) → mỗi tổ hợp là 1 khoá cache mới; crawler đi hết. Mỗi lần render đọc chỉ mục 5 lần ×~1 s từ DB.
- `/api/public/segment-reports`: 1,4k invocation/1,8k request dù `s-maxage=86400` → khoá cache bị tham số làm vỡ; mỗi lần ~1,2 GB-giây.
- `consent-region`: ~$0,01/ngày; chỉ đáng gộp nếu bỏ hàm (đọc quốc gia trong middleware hoặc client nhớ).

### S4. "Dựng sẵn" thiết kế lại cho kira (tuần nào cũng thêm trang, xong là tĩnh)

**Quy mô:** map ~3.050–3.476 indexable ×4 ngôn ngữ ≈ 12–14k trang (+ ~64 hub/country hub), insights 2.265, transcripts 507. HTML ước 30–80 KB/trang (mỗi hàng map: stats ~12 KB + commentary ~1,7 KB + i18n ~3 KB, cộng SVG) → **~0,5–1 GB thô**; chưa đo được vì sandbox không gọi site live.

| Cách | Cơ chế | Giới hạn / rủi ro | $ thực |
|---|---|---|---|
| **(a1) Sinh trong build của Vercel** | `buildCommand` render 14k+ trang mỗi lần deploy | Mỗi PR/preview build lại tất cả; Build CPU $0,0035/phút; 14k × 0,25 s ≈ 1 giờ/build → ~10 build/ngày ≈ **$50+/tháng** và có thể chạm giới hạn thời gian build | **Tệ hơn hiện trạng** |
| **(a2) Sinh ở CI/cron, đẩy `vercel deploy --prebuilt --archive=tgz`** | GitHub Actions (repo public: miễn phí) dựng HTML vào `.vercel/output/static`; trang tĩnh khớp file nên thắng rewrite (Gotcha #12 — ở đây là điều mong muốn) | Docs xác nhận `--archive=tgz` để tránh giới hạn số file khi hàng nghìn file; **số giới hạn file/dung lượng deployment tôi KHÔNG tra được từ docs** → phải thử 1 deploy thật. Phải tắt build tự động của Git hoặc dùng ignoreCommand → đổi quy trình deploy. Mỗi lần đổi công tắc (`indexing_enabled`, `checkout.list_enabled`) cần dựng + deploy lại | Build Vercel $0; CI $0; kho $0 (file nằm trong deployment). Tiết kiệm hàm ≈ **$9–13/tháng** (bỏ ~80% invocation/GB-giờ/FOT) |
| **(b) R2 + external rewrite** | HTML lên R2 (lưu $0,015/GB; 1 GB ≈ $0,015/tháng, miễn phí dưới 10 GB; ghi 14k ≪ 1 triệu Class A miễn phí; egress $0) | Chưa rõ Vercel tính phí external rewrite thế nào; thêm hạ tầng/tài khoản Cloudflare | Kho ≈ $0; tiết kiệm hàm như trên nếu rewrite không phát sinh FOT |

Độ trễ cập nhật: (a2)/(b) = thời gian CI + deploy (vài–chục phút) cho trang đổi; dựng lại **chỉ slug đổi** bằng cách giữ manifest (hash HTML → chỉ upload khác biệt; `vercel deploy` đã dedupe file theo hash). Chi phí build hằng tuần ≈ $0 (CI miễn phí). Công: 5–8 ngày (a2), 3–5 ngày + tài khoản (b). **Khuyến nghị: không làm trước launch**; sau launch thử (a2) cho market-maps (nhiều file nhất, đổi hàng tháng), đo billing 1 tuần.

### S5. Gói đề xuất sửa trang/cấu hình (xếp theo $/công)

| # | Việc | $ tiết kiệm/tháng (ước) | Công | Rủi ro |
|---|---|---|---|---|
| 1 | **Bỏ script Vercel Web Analytics** (dùng `track.js` first-party) | $2,4 hiện tại; **$7 ở ×3**; $3/100k visit | 15 phút (xóa 1 dòng `nav.js`) | Mất báo cáo Vercel Analytics (founder quyết) |
| 2 | Tắt Observability Plus (đã định) | ~$35 cả team; kira ~$2–3 | 0 | Mất truy vấn như số liệu ở đây |
| 3 | Firewall chặn `meta-webindexer` + `meta-externalagent` (UA) | $2–4 (11,6k request/ngày, Meta là bot huấn luyện) | 15 phút | Mất lượt thu thập Meta (không phải search) |
| 4 | Hub market-maps: `robots.txt` Disallow `/*/market-maps?*` + `rel="nofollow"` cho link lọc | $0,3–0,5 + **giảm mạnh tải DB** | 1 giờ | Thấp (trang lọc vốn noindex) |
| 5 | `segment-reports`: chuẩn hóa/bỏ tham số làm vỡ cache | $0,3–0,5 | 1–2 giờ (cần xem tham số) | Thấp |
| 6 | Cache lâu hơn + cache tag cho report/insight/transcript đã publish | $1–2 | nửa ngày | Trang cũ nếu quên xoá tag khi publish |
| 7 | Gỡ `middleware.js` nếu Studio không dùng (32,9k lần/ngày) | $0,3–0,8 | 1 giờ | Hỏng studio. nếu còn dùng |
| 8 | Gộp/bỏ `consent-region` (đọc geo trong middleware hoặc nhớ 1 ngày) | <$0,3 | 1–2 giờ | Banner đồng ý |
| 9 | Dựng sẵn market-maps (a2) | $9–13 (tối đa) | 5–8 ngày | Trung bình–cao (xem S4) |

Gói 1–8: tiết kiệm **~$5–9/tháng hiện tại, $11–16/tháng ở ×3** (chủ yếu #1), công ≤ 2 ngày.

### S6. Supabase của kira (Micro, sự cố 522 ngày 02/12) — chỉ SELECT

`pg_stat_statements` (cộng dồn từ lần reset; không phải số theo ngày): hai truy vấn chiếm ~60% tổng thời gian DB của nhóm đọc trang — (1) **chỉ mục hub `market_maps` (slug, country, title…) 15.938 lần × 1.013 ms = 16.153 s**; (2) **truy vấn services (slug) 6.463 lần × 1.563 ms = 10.100 s**. Kế tiếp chỉ 4.100 s (`enrich` 614k lần × 7 ms). Mỗi lần hub trượt cache đọc chỉ mục thành ~5 range ×1.000 hàng; cache trong RAM 10 phút mất mỗi lần instance mới.
Đề xuất để chạy ổn trên Micro: (i) **ghi chỉ mục hub thành 1 hàng/1 file JSON** ở bước `load-market-maps.mjs` (≤ vài trăm KB), hub đọc 1 lần thay vì 5×1 s; (ii) thêm index phù hợp cho 2 truy vấn trên nếu vẫn dùng (kiểm `EXPLAIN` trước); (iii) đặt `s-maxage` dài cho các biến thể lọc hoặc `noindex` + chặn robots (#4); (iv) `select=*` ở trang map kéo ~17 KB mỗi hàng — chọn cột. Trang map riêng lẻ chỉ ~5 ms/lần (262k lần) nên không phải nút thắt. Không cần nâng gói nếu làm (i)+(iv) và dựng sẵn map sau launch. Giá Supabase hiện hành cho compute/Micro: **chưa tra** (trang tôi đọc chỉ có lưu trữ $0,0213/GB và egress; Pro gồm 250 GB egress).

### S7. Phải làm trước launch (~8 ngày) vs sau

**Trước launch:** #4 (robots filter hub) + S6(i) (chỉ mục hub 1 lần đọc) — bảo vệ DB Micro; #3 (chặn Meta, 15 phút); #2 (tắt Observability); #1 (quyết Web Analytics); đặt cảnh báo spend Vercel cho kira.
**Sau launch:** #5, #6, #7, #8; thí điểm dựng sẵn #9; xem lại billing sau 1–2 tuần.

### S8. Founder phải quyết
1. Bỏ Vercel Web Analytics (tiết kiệm ~75% chi phí biên)? 2. Chặn Meta-ExternalAgent/WebIndexer (robots.txt đang cho phép AI)? 3. Studio còn dùng `studio.kiraresearch.com` không? 4. Chấp nhận đổi quy trình deploy (prebuilt từ CI) nếu làm #9? 5. Ngân sách Supabase kira (Micro đủ nếu S6 làm).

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
