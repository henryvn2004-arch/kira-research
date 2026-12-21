// Pricing pages: show the prices that are really on sale (owner decision 2026-11-27: items are sold one by one, no subscriptions).
// Reads /api/checkout-status, which gives the lowest and highest price now in the data for reports and transcripts.
// Any failure leaves the static numbers in the page.
(function () {
  const rng = (o) => (o && o.from != null && o.to != null ? (o.from === o.to ? String(o.from) : o.from + '–' + o.to) : null);
  const put = (id, v) => { const el = document.getElementById(id); if (el && v != null) el.textContent = v; };
  fetch('/api/checkout-status').then((r) => (r.ok ? r.json() : null)).then((st) => {
    if (!st) return;
    put('pr-report', rng(st.report));
    put('pr-transcript', rng(st.transcript));
    // Transcripts not on sale yet (checkout.transcript_enabled off): no price the reader cannot pay (QC 2026-12-16).
    if (st.transcript && st.transcript.enabled === false) {
      const L = (location.pathname.match(/^\/(en|ja|ko|zh)\//) || [, 'en'])[1];
      const SOON = { en: ['Soon', 'NOT ON SALE YET · SUMMARY FREE TO READ'], ja: ['近日販売', '販売準備中 · 要約は無料で閲覧可'], ko: ['판매 예정', '판매 준비 중 · 요약 무료 열람'], zh: ['即将发售', '尚未发售 · 摘要可免费阅读'] }[L];
      const el = document.getElementById('pr-transcript');
      const block = el && el.closest('.price-block');
      if (block) {
        const cur = block.querySelector('.currency'); if (cur) cur.remove();
        el.textContent = SOON[0];
        const meta = block.querySelector('.price-meta'); if (meta) { meta.removeAttribute('data-i18n'); meta.textContent = SOON[1]; }
      }
    }
    // Single-report checkout off (checkout.single_report_enabled): say buying opens soon instead of implying a buy button.
    const L = (location.pathname.match(/^\/(en|ja|ko|zh)\//) || [, 'en'])[1];
    const rOff = st.report && st.report.enabled === false, tOff = st.transcript && st.transcript.enabled === false;
    const rFrom = st.report && st.report.from, tFrom = st.transcript && st.transcript.from;
    const set = (el, txt, html) => { if (!el) return; el.removeAttribute('data-i18n'); el.removeAttribute('data-i18n-html'); if (html) el.innerHTML = txt; else el.textContent = txt; };
    if (rOff) {
      const C = {
        en: { lead: 'Every report and transcript will be sold one by one. Buying opens soon: leave your email and read the free preview in the meantime.', note: 'Prices in USD, in whole dollars. A report’s price follows its pages and charts, and a transcript’s its length. Each item’s page shows its price and the reason for it.', lic: 'Licence: you choose when buying opens', meta: 'PER REPORT · OPENING SOON · USD', home: 'Executive summaries are free to read. Full reports will be sold one by one; buying opens soon, and the price follows the work in it.' },
        ja: { lead: 'レポートとトランスクリプトは1点ずつ販売する予定です。購入の受付は近日開始します。メールアドレスをお知らせいただければ、開始時にご連絡します。無料プレビューはすでにご覧いただけます。', note: '価格はUSD建て、ドル単位です。レポートはページ数と図表数、トランスクリプトは分量に応じて決まります。各商品のページに価格とその理由を表示します。', lic: 'ライセンス：購入開始時に選択', meta: '1レポートあたり · 近日販売開始 · USD', home: 'エグゼクティブサマリーは無料でお読みいただけます。レポート全文は1点ずつ販売予定で、購入の受付は近日開始します。価格は内容の作業量に応じて決まります。' },
        ko: { lead: '보고서와 트랜스크립트는 한 건씩 판매할 예정입니다. 구매는 곧 시작됩니다. 이메일을 남겨 주시면 시작 시 연락드리며, 무료 미리보기는 지금 바로 보실 수 있습니다.', note: '가격은 USD 기준이며 달러 단위입니다. 보고서는 페이지 수와 도표 수, 트랜스크립트는 분량에 따라 가격이 정해집니다. 각 상품 페이지에 가격과 그 이유가 표시됩니다.', lic: '라이선스: 구매 시작 시 선택', meta: '보고서당 · 곧 판매 시작 · USD', home: '요약은 무료로 읽을 수 있습니다. 보고서 전문은 한 건씩 판매할 예정이며 구매는 곧 시작됩니다. 가격은 담긴 작업량에 따라 정해집니다.' },
        zh: { lead: '报告和访谈记录将按件销售。购买即将开放：请留下邮箱，开放时我们会通知您；免费预览现在即可阅读。', note: '价格以美元（USD）计，取整到美元。报告价格取决于页数和图表数，访谈记录取决于篇幅。每件商品的页面会说明其价格及由来。', lic: '授权：购买开放时选择', meta: '每份报告 · 即将开售 · USD', home: '执行摘要可免费阅读。完整报告将按件销售，购买即将开放，价格取决于其中的工作量。' }
      }[L];
      set(document.querySelector('[data-i18n="pricing.lead"]'), C.lead);
      set(document.querySelector('[data-i18n="pricing.priceNote"]'), C.note);
      set(document.querySelector('[data-i18n="pricing.licHeading"]'), C.lic);
      const rm = document.getElementById('pr-report'); const rmeta = rm && rm.closest('.price-block') && rm.closest('.price-block').querySelector('.price-meta'); set(rmeta, C.meta);
      set(document.getElementById('live-sold'), C.home);
    }
    if (rOff || tOff) {
      // Comparison row: only name what can be bought; the rest is "soon".
      const F = {
        en: { head: 'Per item: ', r: n => 'reports from $' + n, rs: n => 'reports from $' + n + ' (opening soon)', t: n => 'transcripts from $' + n, ts: 'transcripts soon', sep: ', ' },
        ja: { head: '1点ごと：', r: n => 'レポート$' + n + 'から', rs: n => 'レポート$' + n + 'から（近日販売開始）', t: n => 'トランスクリプト$' + n + 'から', ts: 'トランスクリプトは近日', sep: '、' },
        ko: { head: '건별: ', r: n => '보고서 $' + n + '부터', rs: n => '보고서 $' + n + '부터(곧 판매 시작)', t: n => '트랜스크립트 $' + n + '부터', ts: '트랜스크립트는 곧', sep: ', ' },
        zh: { head: '按件：', r: n => '报告$' + n + '起', rs: n => '报告$' + n + '起（即将开售）', t: n => '访谈记录$' + n + '起', ts: '访谈记录即将推出', sep: '，' }
      }[L];
      set(document.querySelector('[data-i18n-html="pricing.cmpR6c1"]'), F.head + (rOff ? F.rs(rFrom) : F.r(rFrom)) + F.sep + (tOff ? F.ts : F.t(tFrom)), true);
    } else {
      put('cmp-r', rFrom);
      put('cmp-t', tFrom);
    }
  }).catch(() => {});
})();
