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
    const free = !!(st.transcript && st.transcript.free);   // every transcript is public in full
    if (!free && st.transcript && st.transcript.enabled === false) {
      const L = (location.pathname.match(/^\/(en|ja|ko|zh|tw)\//) || [, 'en'])[1];
      const SOON = (window.kiraTw ? window.kiraTw.fill : Object)({ en: ['Soon', 'NOT ON SALE YET · SUMMARY FREE TO READ'], ja: ['近日販売', '販売準備中 · 要約は無料で閲覧可'], ko: ['판매 예정', '판매 준비 중 · 요약 무료 열람'], zh: ['即将发售', '尚未发售 · 摘要可免费阅读'] })[L];
      const el = document.getElementById('pr-transcript');
      const block = el && el.closest('.price-block');
      if (block) {
        const cur = block.querySelector('.currency'); if (cur) cur.remove();
        el.textContent = SOON[0];
        const meta = block.querySelector('.price-meta'); if (meta) { meta.removeAttribute('data-i18n'); meta.textContent = SOON[1]; }
      }
    }
    // Single-report checkout off (checkout.single_report_enabled): say buying opens soon instead of implying a buy button.
    // Text comes from /locales/<lang>.json (pricing.off*), the same file i18n.js reads.
    const L = (location.pathname.match(/^\/(en|ja|ko|zh|tw)\//) || [, 'en'])[1];
    const rOff = st.report && st.report.enabled === false, tOff = !free && st.transcript && st.transcript.enabled === false;
    if (!free && !rOff && !tOff) { put('cmp-r', st.report && st.report.from); put('cmp-t', st.transcript && st.transcript.from); return; }
    const rFrom = st.report && st.report.from, tFrom = st.transcript && st.transcript.from;
    const set = (el, txt, html) => { if (!el) return; el.removeAttribute('data-i18n'); el.removeAttribute('data-i18n-html'); if (html) el.innerHTML = txt; else el.textContent = txt; };
    return fetch('/locales/' + L + '.json').then((r) => (r.ok ? r.json() : null)).then((dict) => {
      const T = dict && dict.pricing;
      if (!T || !T.offLead) return;
      const fill = (tpl, n) => String(tpl).replace('${n}', '$' + n);   // "${n}" in the text stands for a price
      const by = (k) => document.querySelector('[data-i18n="pricing.' + k + '"]');
      if (rOff) {
        set(by('lead'), free ? T.freeOffLead : T.offLead);
        set(by('priceNote'), free ? T.freeOffNote : T.offNote);
        set(document.querySelector('[data-i18n="pricing.licHeading"]'), T.offLic);
        const rm = document.getElementById('pr-report'); const blk = rm && rm.closest('.price-block'); set(blk && blk.querySelector('.price-meta'), T.offMeta);
        set(document.getElementById('live-sold'), T.offHome);
      }
      if (free) {
        if (!rOff) { set(by('lead'), T.freeLead); set(by('priceNote'), T.freeNote); }
        set(by('faq1A'), T.freeFaq);
        set(by('tInc3'), T.freeInc);
        const el = document.getElementById('pr-transcript'), block = el && el.closest('.price-block');
        if (block) {
          const cur = block.querySelector('.currency'); if (cur) cur.remove();
          el.textContent = T.freePrice;
          set(block.querySelector('.price-meta'), T.freeMeta);
        }
      }
      // Comparison row: only name what can be bought; the rest is free or "soon".
      set(document.querySelector('[data-i18n-html="pricing.cmpR6c1"]'), T.offHead + (rOff ? fill(T.offRs, rFrom) : fill(T.offR, rFrom)) + T.offSep + (free ? T.freeCmp : tOff ? T.offTs : fill(T.offT, tFrom)), true);
    });
  }).catch(() => {});
})();
