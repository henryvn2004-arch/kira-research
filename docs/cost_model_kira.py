#!/usr/bin/env python3
"""Mô hình chi phí Vercel của kira-research (chỉ tính toán, không gọi mạng).
Chạy: python3 docs/cost_model_kira.py   -> in bảng + ghi docs/cost_model_kira.csv
Nguồn tham số: Vercel observability (project kira, ngày UTC 07/12/2026 và 04/12/2026) và billing team 04/12/2026
(đơn giá = dòng billing team ÷ lượng team đo cùng ngày). Mọi con số ks2/ks3 là suy luận, xem docs/cost_plan_post_launch.md."""
import csv, os

# --- đơn giá suy ra (USD) ---
P = dict(
    mem_per_gbhr = 0.815085 / 74.0204,          # Fluid Provisioned Memory / GB-giờ (iad1 thực tế 0,0106)
    cpu_per_hr   = 0.379899 / (6750885.84/3.6e6),   # Active CPU / giờ
    fot_per_gb   = 0.534022 / (2638279211/2**30),    # Fast Origin Transfer / GB (trung bình team, nhiều vùng)
    inv_per_m    = 0.176045 / 0.137034,              # Function Invocations / triệu
    cdn_per_m    = 0.690474 / 2.246691,              # CDN Requests / triệu request
    obs_per_m    = 1.169090 / (2.246691 + 0.137034), # Observability events / triệu (request + invocation) -- suy luận
    wa_per_1k    = 0.03,                             # Web Analytics (docs Vercel, Pro)
)
# --- đo 07/12 (kira) ---
BASE = dict(req=65000, inv=34440, gbhr=18.603, ms_cpu_per_inv=1449045.58/63249, kb_fot_per_inv=948470195/63249/1024,
            pv_day=8796/7, visits_day=(8796/7)/1.9)
PV_PER_VISIT = 1.9
REQ_PER_PV = 20          # suy luận: request / lượt mở trang (JS, CSS, icon, API)
API_INV_PER_PV = 1.3     # track 1 + consent-region ~0,3
MISS_RATE_HUMAN = 0.10   # suy luận: tỉ lệ người thật rơi vào trang chưa có cache
RENDER_COST = 13e-6      # USD / lần render trang (đo: 45 KB trang × FOT + ~0,4 GB-s + 1 invocation)

def day_cost(req, inv, gbhr, fot_gb, cpu_hr, pv, obs=True, wa=True):
    c = dict(mem=gbhr*P['mem_per_gbhr'], cpu=cpu_hr*P['cpu_per_hr'], fot=fot_gb*P['fot_per_gb'],
             inv=inv*P['inv_per_m']/1e6, cdn=req*P['cdn_per_m']/1e6,
             obs=(req+inv)*P['obs_per_m']/1e6 if obs else 0, wa=pv*P['wa_per_1k']/1e3 if wa else 0)
    c['total'] = sum(c.values()); return c

def scenario(visits_month, obs=True, wa=True, bot_growth=1.0, lever=None):
    lever = lever or {}
    human_pv_day = visits_month*PV_PER_VISIT/30
    base_h_pv = BASE['pv_day']
    extra_pv = max(0, human_pv_day - base_h_pv)
    req = (BASE['req'] + extra_pv*REQ_PER_PV) * (1 if bot_growth == 1 else 1)
    inv = BASE['inv']*bot_growth + extra_pv*(API_INV_PER_PV + MISS_RATE_HUMAN)
    gbhr = BASE['gbhr']*bot_growth + extra_pv*MISS_RATE_HUMAN*0.4/3600*1.0   # ~0,4 GB-s mỗi lần render
    cpu_hr = inv*BASE['ms_cpu_per_inv']/3.6e6
    fot_gb = inv*BASE['kb_fot_per_inv']/2**20
    c = day_cost(req, inv, gbhr, fot_gb, cpu_hr, human_pv_day, obs, wa)
    return {k: v*30 for k, v in c.items()}

rows = []
def add(name, **kw):
    r = scenario(**kw); r['scenario'] = name; rows.append(r)

now_visits = BASE['visits_day']*30
add('ks1 hien tai (07/12)', visits_month=now_visits)
add('ks2 sau launch (60k visit)', visits_month=60000)
add('ks3 gap 3 (180k visit)', visits_month=180000)
add('ks2 - tat Observability + bo Web Analytics', visits_month=60000, obs=False, wa=False)
add('ks3 - tat Observability + bo Web Analytics', visits_month=180000, obs=False, wa=False)

if __name__ == '__main__':
    print('visit/thang hien tai ~ %.0f' % now_visits)
    for k, v in P.items(): print('  %-12s %.6f' % (k, v))
    cols = ['scenario', 'mem', 'cpu', 'fot', 'inv', 'cdn', 'obs', 'wa', 'total']
    print('%-48s' % cols[0] + ''.join('%8s' % c for c in cols[1:]))
    for r in rows: print('%-48s' % r['scenario'] + ''.join('%8.2f' % r[c] for c in cols[1:]))
    # chi phí biên mỗi +100k visit (obs bật / tắt), USD
    for obs in (True, False):
        a = scenario(60000, obs=obs); b = scenario(160000, obs=obs)
        print('bien +100k visit (obs=%s): %.2f USD; trong do web analytics %.2f' % (obs, b['total']-a['total'], b['wa']-a['wa']))
    os.makedirs(os.path.dirname(os.path.abspath(__file__)), exist_ok=True)
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cost_model_kira.csv'), 'w', newline='') as f:
        w = csv.writer(f); w.writerow(cols)
        for r in rows: w.writerow([r['scenario']] + ['%.2f' % r[c] for c in cols[1:]])
