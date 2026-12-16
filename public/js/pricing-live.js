// Pricing pages: show the prices that are really on sale (owner decision 2026-11-27: items are sold one by one, no subscriptions).
// Reads /api/checkout-status, which gives the lowest and highest price now in the data for reports and transcripts and the
// rule's bounds for company lists. Any failure leaves the static numbers in the page (the rule's bounds).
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
    put('pr-list', rng(st.list));
    put('cmp-r', st.report && st.report.from);
    put('cmp-t', st.transcript && st.transcript.from);
    put('cmp-l', st.list && st.list.from);
  }).catch(() => {});
})();
