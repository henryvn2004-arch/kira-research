# Kira-research: kế hoạch tối ưu chi phí sau launch (vòng 3, chỉ nghiên cứu + đo)

Ngày 08/12/2026 · Không đổi prod, không deploy, không ghi DB, không gọi API trả phí. Mô hình tính: `docs/cost_model_kira.py` (chạy `python3 docs/cost_model_kira.py`, ra `docs/cost_model_kira.csv`).
Bổ sung cho mục S của `docs/static_prerender_assessment.md`.

## 0. Kết luận ngắn

1. **Tiền của kira không nằm ở người dùng.** Hiện ~$15/tháng Vercel (đo 07/12), ~80% là **bot/crawler kích hoạt render trang dài đuôi** (market-maps 16k lần, ssr 10k, geo 2k mỗi ngày; 58% request là cache MISS). Người thật chỉ ~10% chi phí.
2. **Ở ks2/ks3 chi phí biên của người thật gần như chỉ là Vercel Web Analytics**: ~$5,7 trong ~$8,4–10,4 cho mỗi +100k visit (55–68%). Bỏ script này + tắt Observability: ks2 $19,3 → **$13,6**, ks3 $31,8 → **$16,8**.
3. Đòn bẩy thật thứ hai: **chặn Meta (webindexer + externalagent)**, **dời hàm sang vùng gần DB** (hàm chạy ở `iad1`, Supabase ở `ap-southeast-2`, đo trực tiếp từ billing) và **dựng sẵn market-maps/insights**. Ba phương án cuối: ks2 **$8,7 / $5,2 / ~$2**, ks3 **$11,4 / $7,1 / ~$4** (tin cậy thấp–vừa).
4. **Supabase kira**: ~$10 (Micro) cố định ở cả ba kịch bản nếu sửa 2 truy vấn hub. Hai truy vấn này tốn ~60% thời gian DB của nhóm đọc trang; chỉ mục hub đọc 1 lần (7,8 ms) thay vì 5×44 ms + 178 ms (đo EXPLAIN).
5. Ngân sách Supabase $50 cho 4 project: theo docs, Pro $25 + 4×Micro $10 − $10 credit = **$55 → vượt $5**; cần pause/gộp 1 project hoặc chỉ giữ 3 Micro + 1 Nano nếu có.
6. Không đạt "kira ≤ $25" chỉ khi **không làm gì** ở ks3 (~$32, khoảng $24–42). Làm phương án A là đủ.

## A. Hiện trạng chi phí (đo 07/12; billing đối chiếu 04/12)

Cách tách: lượng kira (observability, project scope) ÷ lượng cả team cùng ngày × dòng billing team; đơn giá suy ra: Memory $0,0110/GB-giờ (billing kira ở iad1: 19,3 GB-giờ = $0,2047 → $0,0106), Active CPU $0,203/giờ, FOT $0,217/GB (trung bình team), Invocations $1,28/triệu, CDN Requests $0,307/triệu, Observability $0,49/triệu event (suy luận).

| Dòng Vercel | Cố định hay tỉ lệ | $/tháng (07/12) |
|---|---|---|
| Provisioned Memory (18,6 GB-giờ/ngày) | tỉ lệ với **bot** + miss | 6,2 |
| Fast Origin Transfer | tỉ lệ với bot + kích thước HTML | 3,1 |
| Active CPU | tỉ lệ với invocation | 1,3 |
| Function Invocations (34,4k/ngày) | tỉ lệ | 1,3 |
| CDN Requests (65k/ngày) | tỉ lệ | 0,6 |
| Observability Events | tỉ lệ (sắp tắt) | 1,5 |
| Web Analytics (~1,26k pageview/ngày, 7 ngày) | tỉ lệ người thật | 1,1 |
| Build CPU | ~4,2 deploy/ngày (100 deploy trong 24 ngày); team cả ngày $0,056 | <1 |
| Image Optimization, ISR | không có | 0 |
| **Tổng usage kira** | | **~15** |
| Cố định chung: Pro $20 (team), Speed Insights Plus $10 (không thấy path speed-insights của kira) | | ngoài phần kira |

Supabase kira (project `iygoynbnscednfzdsflc`, ap-southeast-2, PG17): DB 232 MB (market_maps 49 MB, 41 MB là TOAST), `shared_buffers` 256 MB → toàn bộ DB nằm trong RAM; `max_connections` 60 (18 đang mở); compute Micro ~$10 (docs: "~$10", 1 GB RAM, CPU chia sẻ); disk/egress trong hạn gói. Chi phí DB cố định ≈ $10, **phần biến thiên là rủi ro CPU/connection (sự cố 522), không phải tiền**.

## B. Ba kịch bản

Giả định (suy luận): hiện ~20k visit/tháng (1,26k pageview/ngày ÷ 1,9); **ks2 = 60k visit/tháng** (kira ≈ 24% của ~250k toàn hệ thống; khoảng 40–75k); **ks3 = 180k**; bot giữ nguyên.

| $/tháng | ks1 hiện tại | ks2 | ks3 |
|---|---|---|---|
| Vercel kira (mô hình) | 15,1 | **19,3** (16–25) | **31,8** (24–42) |
| …nếu tắt Observability + bỏ Web Analytics | 12,5 | 13,6 | 16,8 |
| Supabase kira (Micro, giả định giá docs) | ~10 | ~10 | ~10 (nếu sửa hub; nếu không có thể phải lên Small $15) |
| Cộng Vercel+Supabase kira | ~25 | ~29 | ~42 |

Chi phí biên mỗi +100k visit: **$8,4 (Obs tắt) – $10,4 (Obs bật)**, trong đó Web Analytics $5,7; số này là cận trên (mô hình tính FOT trung bình 15 KB cho cả lời gọi API nhỏ). Bot có thể tăng khi nhiều trang được index (ks3 ×4 ngôn ngữ): không nằm trong mô hình.

## C. Đòn bẩy xếp theo $/công (đã đo = có số đo thật)

| # | Việc cụ thể | Tiết kiệm ks2 / ks3 | Đánh đổi | Công | Rollback | Đã đo? |
|---|---|---|---|---|---|---|
| 1 | **Bỏ script Vercel Web Analytics** khỏi `nav.js` (đã có `track.js` first-party) | $3,4 / $10,3 | mất dashboard Vercel Analytics; founder từng giữ (PR #221) | 15 phút | dễ (thêm lại 1 dòng) | giá docs ($0,03/1k) + pageview đo |
| 2 | **Tắt Observability Plus** (đã định) | $2,3 / $4,7 | mất truy vấn như số liệu ở đây | 0 | bật lại | đo dòng billing |
| 3 | **Chặn `meta-webindexer` + `meta-externalagent`** (Firewall Deny, UA) | $2,4–4,8 (≈3,6) / như ks2 | mất lượt cào của Meta (huấn luyện/gợi ý, không phải search); robots.txt đang *cho phép* Meta (chủ ý 24/11) | 15 phút | tắt rule | request đo (11,6k/ngày); phần function suy luận |
| 4 | **Hub market-maps: chặn khoá cache bằng query** (Disallow `/*market-maps?*` trong *cả bốn nhóm* robots + `rel="nofollow"` link lọc); hiện `/zh/market-maps` 1.462 request → 1.441 invocation | $0,8 / $0,8 + giảm mạnh tải DB | trang lọc vốn noindex; phải sửa `tests/market-maps-crawl.test.mjs` (kiểm nhóm robots) | 1–2 giờ | dễ | request/invocation đo |
| 5 | **Chỉ mục hub 1 lần đọc** (bảng/MV `market_map_index` làm mới ở `load-market-maps`; SQL mẫu ở mục D4) | ~$0,3 + DB −98% | thêm 1 bước ở load, rủi ro lệch nếu quên refresh | 0,5–1 ngày | dễ | EXPLAIN: 5×44 ms + 178 ms → 7,8 ms |
| 6 | **Dời vùng hàm sang gần DB** (`regions` trong `vercel.json`: `syd1`/`sin1`); hiện `iad1` cách Sydney ~200 ms/lượt truy vấn | $2,8 / $3,0 (khoảng 1–4) | TTFB trang miss nhanh hơn; đơn giá Memory vùng châu Á cao hơn (~+25–40%); PayPal/Resend gọi từ xa hơn | 1 giờ + thử trên nhánh | đổi lại 1 dòng | **chưa đo** (cần deploy thử); suy luận RTT |
| 7 | **Gỡ `middleware.js`** nếu Studio không dùng (32,9k lần/ngày ≈ 1M/tháng, vượt gói 1M ở ks3) | $0,4 / $0,8 | hỏng `studio.` nếu còn dùng | 1 giờ | dễ | invocation đo; giá chưa tra |
| 8 | Cache dài + `Vercel-Cache-Tag` + invalidate khi publish cho trang đã publish (docs xác nhận `invalidateByTag`) | $0,5 / $1,0 (chỉ URL lặp) | quên invalidate → trang cũ | nửa ngày | dễ | cache MISS 58% đo |
| 9 | Gộp/giảm API nhỏ: `consent-region` (2,5k/ngày), `segment-reports` (1,4k/ngày vì tham số), `track` | $0,3 / $0,5 | banner đồng ý | 2 giờ | dễ | invocation đo; <$0,01/ngày |
| 10 | **Dựng sẵn** market-maps + insights/transcripts đã publish (CI → `vercel deploy --prebuilt --archive=tgz`, hoặc R2 + rewrite) | ~$3,1–4,6 sau khi làm #3,#6 (≈$9 nếu làm riêng) / $3,5–5 | đổi quy trình deploy; công tắc `indexing/checkout` phải dựng lại | 5–8 ngày | trung bình | kích thước/render đo (D1); deploy chưa thử |
| 11 | Bỏ rule rate-limit `/api/` (30/phút/IP) | $0,7 | mất chặn abuse | 5 phút | dễ | dòng billing Firewall Rate Limit $0,048/ngày cả team |

**Đã xét nhưng không áp dụng:** Image Optimization/ISR (kira không dùng); Cloudflare proxy phía trước Vercel (chỉ đáng khi traffic lớn hơn nhiều; cần đổi DNS prod, ngoài phạm vi); Build CPU/ignore-build (≤ $1/tháng, 4,2 deploy/ngày, giới hạn Vercel 6.000 deploy/ngày); cron/Routine (đo 07/12: `cron-sequences` 24 lần, `pipeline-watch` 4 lần/ngày, cộng ~$0,0005; không đáng).

### Phân tầng trang / URL (mục 5)
Published 4.654 map; **1.178 noindex**, 3.476 indexable; bản dịch ja/ko/zh có 3.461/3.467/3.472 map → **~13,9k URL index được** (4×). Hub query lọc là URL vô hạn (không khoá). Đề xuất: giữ nguyên chỉ mục 4 ngôn ngữ (đã gate bằng bản dịch hiện hành); chỉ đóng URL lọc (#4). Không đề xuất bỏ ngôn ngữ vì làm mất GEO/SEO ja/ko/zh (mục tiêu sản phẩm); nếu cần giảm tải bot, giảm tần suất thay vì giảm URL.

### Bot / Firewall (mục 2)
- Firewall hiện có 7 rule (Deny ShapBot, scraper JA4, SEO tools + Amazonbot + Bytespider, scripted clients; rate limit `/api/` và market-maps 120/phút/IP). 12/7: 5,8k deny, 2,2k challenge, 27 rate-limit; **5.369 request trả 403 vẫn nằm trong số request đo**.
- **Chưa xác nhận** từ docs/billing: 403 do Firewall Deny *không* tính CDN Requests. Docs tôi tra chỉ mô tả log/CLI, không nêu. Việc đáng làm: đối chiếu `Firewall Rate Limit Requests` ($0,048/ngày team) và CDN Requests của 1 ngày có/không có rule mới (cần founder bật thử; tôi không đổi prod).
- Deny vs Challenge vs rate limit: Deny rẻ nhất cho bot không cần (Meta, scraper); Challenge không phù hợp bot (không giải được → vẫn tốn request); rate limit hợp cho search bot cần giữ (Google/Bing) nhưng mỗi request kiểm tra bị tính ($0,048/ngày cả team).
- **GEO/SEO/AI**: giữ Googlebot, Bingbot, OAI-SearchBot, Claude-SearchBot, PerplexityBot (search/trích dẫn). Meta-ExternalAgent/WebIndexer là cào huấn luyện + link preview; không có lợi ích trích dẫn chứng minh được. Quyết định của founder.

## D. Kết quả test đã chạy (local/SELECT, không tốn tiền)

**D1. Render thật 80 trang market-map bằng handler `api/market-maps.js` chạy trong container** (đọc DB bằng SELECT qua PostgREST; không deploy; lấy mẫu phân tầng theo số công ty từ 1.000 hàng đầu theo slug; en 60, ja 10, zh 10):

| Trang | Raw | gzip | brotli | CPU render | Thời gian tường |
|---|---|---|---|---|---|
| Map en (n=60) | **44,5 KB** (max 56 KB) | 10,6 KB | 8,7 KB | 11 ms | 628 ms* |
| Map ja (n=10) | 46,2 KB | 11,8 KB | 9,7 KB | 6 ms | 246 ms |
| Map zh (n=10) | 43,2 KB | 11,4 KB | 9,1 KB | 5 ms | 245 ms |
| Hub en (cold) | 43,5 KB | 8,1 KB | — | 119 ms | **3.308 ms** (đọc chỉ mục từ DB) |
| Hub lọc zh | 18,5 KB | 5,9 KB | — | 18 ms | 11 ms (index đã có trong RAM) |
| Country hub en | **151 KB** | 21,3 KB | — | 6 ms | 4 ms |

*Ghi chú: thời gian tường gồm 2 truy vấn DB từ container (không cùng vùng với Vercel) + gọi API bizdirect (timeout 1,5 s); CPU render chỉ 5–11 ms nên **chi phí mỗi lần render chủ yếu là chờ I/O (Memory) + FOT theo kích thước + invocation** ≈ $13 µ/lần. **Ngoại suy 14k map × 44,5 KB ≈ 620 MB raw (~150 MB gzip)**; 18,6k URL (cả noindex) ≈ 830 MB; thêm insights/transcripts/report ~3,7k ≈ +0,1 GB → **~0,75 GB tổng**, 17,6k file.
Mẫu lệch về slug đầu bảng chữ cái (PostgREST chỉ trả 1.000 hàng); độ tin cậy vừa.

**D2. Giới hạn nền tảng (docs, tra 08/12):** Vercel CLI deploy tối đa **15.000 file nguồn**, build **45 phút**, **6.000 deployment/ngày** (Pro); file build output không có giới hạn số lượng nêu trong docs; tổng dung lượng output **không có trên trang**; `--archive=tgz` để vượt giới hạn file nguồn. Cloudflare Pages: 20.000 file (Free) / 100.000 (trả phí), 25 MiB/file. **Chưa thử deploy thật** (deploy tạo preview/chi phí; ngoài phép).

**D3. Tải/độ trễ thật từ observability (07/12):** invocation theo route: market-maps 16.021, ssr 9.950, consent-region 2.469, geo 2.060, segment-reports 1.420, track 1.020, econ-page 517, còn lại <200 mỗi route; GB-giờ: ssr 7,76 + market-maps 6,20 + geo 2,30 = **87% của 18,6**; request theo cache: **MISS 37.693 (58%), HIT 21.426, rỗng 5.589 (firewall/redirect), STALE 42**; HTTP: 200 54.9k, 403 5,4k, 202 1,7k, 304 1,2k, 404 437. `meta-webindexer` chỉ chạm ~31 request/URL (rải mỏng) và chạy JS (gọi `/_vercel/insights/view`, `/api/track`). Autocannon cục bộ **không chạy**: CPU render đã đo trực tiếp (5–11 ms) nên không cần kiểm chịu tải; chạy sẽ chỉ đo mạng tới DB prod (không được phép tạo tải).

**D4. Supabase EXPLAIN (SELECT, cache ấm; số trong pg_stat_statements cao hơn vì tải thật và IO nguội):**

| Truy vấn | Kế hoạch | Thời gian |
|---|---|---|
| Chỉ mục hub, 1.000 hàng (có `i18n->…`) | Index Scan `market_maps_slug_key`, 8.414 buffer | **44 ms** (×5 range = 220 ms) |
| Hàng `service` (`stats->meta->>kind`) | **Seq Scan** 17.192 buffer + sort | **178 ms** |
| Chỉ mục hẹp (không jsonb), 4.654 hàng | Index Scan, 4.670 buffer | **7,8 ms** (xấp xỉ "sau") |
`pg_stat_statements` (cộng dồn): hub index 15.938 lần × 1.013 ms = 16.153 s; services 6.463 × 1.563 ms = 10.100 s; `enrich` 614k × 7 ms = 4.100 s; map page `select=*` 262k × 5 ms (payload ~17 KB/hàng).
SQL chuẩn bị (**chưa chạy, cần founder/chủ DB duyệt**):
```sql
create materialized view public.market_map_index as
select slug, country, segment_key, title, l2_family, n_companies, indexable, built_at,
       commentary_built_at as cb,
       i18n->'ja'->>'src_built_at' as ja_src, i18n->'ko'->>'src_built_at' as ko_src, i18n->'zh'->>'src_built_at' as zh_src,
       (stats->'meta'->>'kind') as kind
from public.market_maps where status = 'published';
create unique index on public.market_map_index (slug);
grant select on public.market_map_index to service_role;
-- sau mỗi lần load-market-maps:  refresh materialized view concurrently public.market_map_index;
```
Advisors (performance): 17 FK chưa index, 41 index chưa dùng, 2 index trùng (`report_translations` — bảng trang `ssr`), 12 RLS initplan; không cái nào là nút thắt hiện tại. Pooler/connection: 18/60 kết nối; ssr/market-maps dùng PostgREST nên không thêm kết nối; không cần pooler.

## E. Ba phương án (tổng $/tháng Vercel kira; Supabase ~$10 cộng riêng)

| | Việc | ks2 | ks3 | Đánh đổi |
|---|---|---|---|---|
| **A. Tối thiểu rủi ro** | #1, #2, #3, #4, #5, #8 | **~8,7** (7–11) | **~11,4** (9–15) | mất Analytics Vercel + Meta; sửa robots+test; thêm MV |
| **B. Cân bằng** | A + #6 (vùng hàm), #7, #9 | **~5,2** (4–8) | **~7,1** (5–11) | đổi vùng cần thử; Studio |
| **C. Tối đa tiết kiệm** | B + #10 (dựng sẵn) | **~2** (1–4) | **~4** (3–7) | đổi quy trình deploy; công 5–8 ngày; ~0,75 GB file; công tắc → dựng lại |

Kira ≤ $25: **đạt ở cả ba phương án**, và đạt ks3 ($32→) từ A trở lên; không làm gì thì ks3 vượt.
**Trước launch (~16/12):** #1 (quyết), #2, #3, #4 (+ test), #5 (SQL đã sẵn), cảnh báo chi tiêu. **Sau launch:** #6 (thử trên nhánh không có preview hoặc chấp nhận 1 preview), #7, #8, #9; thí điểm #10 chỉ khi ks3 xảy ra.
**Cảnh báo sớm:** (1) Spend Management project kira đặt $25; (2) mốc theo dõi hằng tuần: invocation/ngày >60k, GB-giờ >40, MISS% >65%, Firewall deny; (3) `pg_stat_statements` hub index >3.000 s/ngày; (4) `/en/admin/health` thêm số 522; (5) cảnh báo khi pageview Analytics >5k/ngày (nếu giữ).

## F. Câu hỏi cho founder (mặc định đề xuất)

1. Bỏ Vercel Web Analytics, dùng `track.js` first-party? (**Có**; tiết kiệm chủ yếu ở ks3.)
2. Chặn Meta-WebIndexer/ExternalAgent bằng Firewall (robots đang cho phép)? (**Có**, giữ Google/Bing/OAI/Claude/Perplexity.)
3. Studio (`studio.kiraresearch.com`) còn dùng không? (**Không** → gỡ middleware.)
4. Cho phép dời vùng hàm sang gần Supabase (thử 1 deploy) để giảm Memory ~$3/th? (**Có, thử trước**.)
5. Chấp nhận refresh MV `market_map_index` ở bước `load-market-maps` (thêm SQL, bạn áp)? (**Có**.)
6. Có làm dựng sẵn (phương án C)? (**Không trước launch**; xem lại sau 2 tuần.)
7. Ngân sách Supabase $50 cho 4 project Micro = $25 + 4×$10 − $10 = **$55**: pause/gộp project nào? (đề xuất: kiểm project ít dùng.)
8. Vercel Speed Insights Plus ($10/tháng) thuộc project nào, có giữ không? (tôi không thấy path của kira.)

## Điều tôi KHÔNG chắc
- Chia chi phí theo project dựa trên tỉ lệ lượng đo × đơn giá trung bình team (FOT trung bình team $0,217/GB có thể cao hơn thực của kira ~2–3 lần nếu phần lớn FOT ở vùng US $0,06); sai số cộng/trừ ~30%.
- Phần function do Meta (30–45% là suy luận từ `geo_hits` 7 ngày: Meta-ExternalAgent 42% bot chạm ssr/geo; webindexer chưa nằm trong bảng đó).
- Lợi ích dời vùng hàm (chưa đo RTT iad1↔Sydney; ước ~200 ms theo mạng công cộng) và giá Memory syd1/sin1 (mẫu: sin1 $0,0133, hkg1 $0,0146).
- Firewall Deny có tính CDN Requests không; giá middleware; dung lượng tối đa của deployment prebuilt; giá Supabase theo docs ("~$10" Micro) có thể đã đổi.
- Số visit hiện tại (1,9 pageview/visit và 20 request/pageview là giả định); bot có thể tăng theo số trang được index.
