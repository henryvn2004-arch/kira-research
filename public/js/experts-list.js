// Kira Experts transcript listing (/en/experts/transcripts/). Same layout and classes as the
// library list (research.css: lib2, fgrp, fopt, lrow, sheet). Data: /api/transcript-list, one page at a time,
// filtered on the server. Needs /js/research-i18n.js first.
(function () {
  const R = window.kiraR, t = R.t, esc = R.esc, ic = R.icon;
  const app = document.getElementById('xt-app');
  const searchEl = document.getElementById('lib-search');
  const searchForm = document.getElementById('lib-search-form');
  if (!app || !R) return;

  const BASE = '/en/experts/transcripts/';
  // Interview types (fixed list, also used to colour the row thumbnail).
  const TYPES = ['Market assessment', 'Market entry', 'Distribution & channels', 'Partner search',
    'Competitive landscape', 'Pricing & margins', 'Regulation', 'Customer voice'];
  const GROUPS = [
    { key: 'interview_type', param: 'type', label: 'Interview type' },
    { key: 'market', param: 'market', label: t('market') },
    { key: 'sector', param: 'sector', label: t('sector'), fmt: (v) => (v === 'other' ? 'Other' : t('sector_' + v)) },   // the library's 12 sectors, not the ~150 free-text industries
    { key: 'expert_group', param: 'expert', label: 'Expert' },
  ];
  const plural = (n) => n + (n === 1 ? ' transcript' : ' transcripts');
  const state = { interview_type: '', market: '', sector: '', expert_group: '', q: '', sort: 'recent', page: 1 };
  const ui = { collapsed: {} };
  let facets = {};

  function readUrl() {
    const u = new URLSearchParams(location.search);
    GROUPS.forEach((g) => { state[g.key] = (u.get(g.param) || '').slice(0, 80); });
    state.q = (u.get('q') || '').slice(0, 60);
    state.sort = u.get('sort') === 'oldest' ? 'oldest' : 'recent';
    state.page = Math.max(1, parseInt(u.get('page'), 10) || 1);
    if (searchEl) searchEl.value = state.q;
  }
  const anyFilter = () => state.q || GROUPS.some((g) => state[g.key]);
  function hrefOf(page) {
    const u = new URLSearchParams(location.search);   // other parameters (campaign tags) stay
    const set = (k, v) => { if (v) u.set(k, v); else u.delete(k); };
    GROUPS.forEach((g) => set(g.param, state[g.key]));
    set('q', state.q); set('sort', state.sort === 'oldest' && 'oldest'); set('page', page > 1 && String(page));
    return location.pathname + (u.toString() ? '?' + u : '');
  }
  // Every change is a step in the browser history and starts at page 1 unless a page is given.
  function go(change) { Object.assign(state, { page: 1 }, change); history.pushState(null, '', hrefOf(state.page)); return load(); }
  readUrl();

  function groupHtml(g, where) {
    const counts = facets[g.param] || {};
    const fmt = g.fmt || ((v) => v);
    const opts = Object.keys(counts).sort((a, b) => (a === 'other') - (b === 'other') || fmt(a).localeCompare(fmt(b))).map((v) => ({ v, n: counts[v] }));
    if (!opts.length) return '';
    const id = where + '-' + g.key;
    return '<div class="fgrp' + (ui.collapsed[g.key] ? ' collapsed' : '') + '" data-group="' + g.key + '">' +
      '<button type="button" class="fgrp-head" aria-expanded="' + !ui.collapsed[g.key] + '" aria-controls="' + id + '">' + esc(g.label) + ic('down') + '</button>' +
      '<div class="fgrp-body" id="' + id + '">' +
        opts.map((o) => '<label class="fopt' + (o.n === 0 ? ' zero' : '') + '"><input type="checkbox" data-filter="' + g.key + '" value="' + esc(o.v) + '"' + (state[g.key] === o.v ? ' checked' : '') + '>' +
          '<span class="lbl">' + esc(fmt(o.v)) + '</span><span class="n">' + o.n + '</span></label>').join('') +
      '</div></div>';
  }
  const filtersHtml = (where) => GROUPS.map((g) => groupHtml(g, where)).join('');

  const SKELETON = '<div class="sk-row" aria-hidden="true"></div>'.repeat(6);   // placeholders until the first list arrives
  app.innerHTML =
    '<div class="lib2">' +
      '<aside class="lib2-side" aria-label="' + esc(t('refineBy')) + '">' +
        '<div class="lib2-side-head"><h2>' + esc(t('refineBy')) + '</h2><button type="button" class="r-link" data-clear hidden>' + esc(t('clearAll')) + '</button></div>' +
        '<div class="lib2-filters" data-where="side"></div>' +
      '</aside>' +
      '<section class="lib2-main" aria-live="polite">' +
        '<div class="lib2-mobilebar">' +
          '<button type="button" class="r-btn r-btn-outline" data-open="filters">' + ic('filter') + esc(t('filters')) + '<span class="fcount"></span></button>' +
          '<button type="button" class="r-btn r-btn-outline" data-open="sort">' + esc(t('sort')) + ic('down') + '</button>' +
          '<span class="cnt"></span>' +
        '</div>' +
        '<div class="lib2-active"></div>' +
        '<div class="lib2-bar"><div class="lib2-count"></div>' +
          '<label class="lib2-sort">' + esc(t('sort')) + ' <select class="r-select" data-sort>' +
            '<option value="recent">' + esc(t('sortLatest')) + '</option><option value="oldest">' + esc(t('sortOldest')) + '</option></select></label></div>' +
        '<div class="lib2-rows">' + SKELETON + '</div>' +
        '<nav class="pager" aria-label="Pages"></nav>' +
      '</section>' +
    '</div>' +
    '<div class="sheet" data-sheet="filters" role="dialog" aria-modal="true" aria-label="' + esc(t('filters')) + '">' +
      '<div class="sheet-scrim" data-close></div>' +
      '<div class="sheet-panel"><div class="sheet-grab"></div>' +
        '<div class="sheet-head"><h2>' + esc(t('filters')) + '</h2><div class="acts"><button type="button" class="r-link" data-clear>' + esc(t('clearAll')) + '</button>' +
          '<button type="button" class="x" data-close aria-label="' + esc(t('close')) + '">' + ic('x') + '</button></div></div>' +
        '<div class="sheet-body lib2-filters" data-where="sheet"></div>' +
        '<div class="sheet-foot"><button type="button" class="r-btn r-btn-primary r-btn-block" data-close data-showres></button></div>' +
      '</div></div>' +
    '<div class="sheet" data-sheet="sort" role="dialog" aria-modal="true" aria-label="' + esc(t('sort')) + '">' +
      '<div class="sheet-scrim" data-close></div>' +
      '<div class="sheet-panel"><div class="sheet-grab"></div>' +
        '<div class="sheet-head"><h2>' + esc(t('sort')) + '</h2><button type="button" class="x" data-close aria-label="' + esc(t('close')) + '">' + ic('x') + '</button></div>' +
        '<div class="sheet-body">' +
          '<label class="sortopt"><input type="radio" name="msort" value="recent">' + esc(t('sortLatest')) + '</label>' +
          '<label class="sortopt"><input type="radio" name="msort" value="oldest">' + esc(t('sortOldest')) + '</label>' +
        '</div>' +
        '<div class="sheet-foot"><button type="button" class="r-btn r-btn-primary r-btn-block" data-applysort>' + esc(t('apply')) + '</button></div>' +
      '</div></div>';

  const $ = (s) => app.querySelector(s);
  const rowsEl = $('.lib2-rows'), pagerEl = $('.pager');

  function rowHtml(it) {
    const initials = it.expert.split(/[\s,]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
    return '<a class="lrow' + (it.thumb ? ' xt-wide' : '') + '" href="' + BASE + encodeURIComponent(it.slug) + '">' +
      '<div class="cover-thumb' + (it.thumb ? ' xt-img' : '') + '">' + (it.thumb
        ? '<img src="' + esc(it.thumb) + '" alt="" loading="lazy" decoding="async" width="288" height="288" data-t="' + Math.max(0, TYPES.indexOf(it.interview_type)) + '" data-i="' + esc(initials) + '" data-l="' + esc(it.interview_type || 'Expert interview') + '">'
        : '<div class="ph xt-ph" data-t="' + Math.max(0, TYPES.indexOf(it.interview_type)) + '"><span class="xt-ph-av">' + esc(initials) + '</span><b>KIRA</b><span>' + esc(it.interview_type || 'Expert interview') + '</span></div>') + '</div>' +
      '<div class="lrow-body">' +
        '<div class="lrow-chips"><span class="chip">' + esc(it.interview_type) + '</span><span class="chip">' + esc(it.industry) + '</span><span class="chip xt-fmt">' + esc(it.format) + '</span></div>' +
        '<h3>' + esc(it.title) + '</h3>' +
        '<p>' + esc(it.blurb) + '</p>' +
        '<div class="meta">' +
          '<span>' + ic('user') + esc(it.expert) + '</span>' +
          '<span>' + ic('cal') + esc(it.as_of) + '</span>' +
          '<span>' + ic('globe') + esc(it.market) + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="go"><span class="r-btn r-btn-outline">Read transcript' + ic('arrow') + '</span><span class="ic-chev">' + ic('chev') + '</span></div>' +
    '</a>';
  }
  // A thumbnail that fails to load falls back to the initials tile instead of an empty beige square.
  app.addEventListener('error', (e) => {
    const im = e.target;
    if (!im || im.tagName !== 'IMG' || !im.closest('.cover-thumb.xt-img')) return;
    const box = im.parentElement;
    box.classList.remove('xt-img');
    box.innerHTML = '<div class="ph xt-ph" data-t="' + esc(im.dataset.t) + '"><span class="xt-ph-av">' + esc(im.dataset.i) + '</span><b>KIRA</b><span>' + esc(im.dataset.l) + '</span></div>';
  }, true);
  function emptyHtml() {
    return '<div class="r-empty"><div class="r-empty-ic">' + ic('search') + '</div>' +
      '<h3>No transcripts found</h3><p>No transcript matches these filters yet. Try removing a filter.</p>' +
      '<div class="acts"><button type="button" class="r-btn r-btn-primary" data-clear>' + esc(t('clearFilters')) + '</button></div></div>';
  }

  function renderFilters() {
    app.querySelectorAll('.lib2-filters').forEach((box) => { box.innerHTML = filtersHtml(box.dataset.where); });
    app.querySelectorAll('[data-clear]').forEach((b) => { b.hidden = !anyFilter(); });
    const nSel = GROUPS.filter((g) => state[g.key]).length;
    $('.fcount').textContent = nSel ? ' (' + nSel + ')' : '';
    $('.lib2-active').innerHTML = GROUPS.filter((g) => state[g.key]).map((g) =>
      '<button type="button" data-filter="' + g.key + '" value="' + esc(state[g.key]) + '">' + esc((g.fmt || ((v) => v))(state[g.key])) + ic('x') + '</button>').join('');
    $('[data-sort]').value = state.sort;
  }
  let seq = 0;
  async function load() {
    const my = ++seq;
    renderFilters();
    rowsEl.style.opacity = '.55';
    const qs = new URLSearchParams({ locale: 'en', page: state.page });
    GROUPS.forEach((g) => { if (state[g.key]) qs.set(g.param, state[g.key]); });
    if (state.q) qs.set('q', state.q);
    if (state.sort === 'oldest') qs.set('sort', 'oldest');
    try {
      const r = await fetch('/api/transcript-list?' + qs);
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json();
      if (my !== seq) return;
      facets = d.facets;
      if (state.page !== d.page) { state.page = d.page; history.replaceState(null, '', hrefOf(d.page)); }   // a page past the end shows the last one
      renderFilters();
      $('.lib2-count').innerHTML = '<strong>' + esc(plural(d.total)) + '</strong>' + (d.pages > 1 ? '<span class="pg">(' + esc(t('page', d.page, d.pages)) + ')</span>' : '');
      $('.lib2-mobilebar .cnt').textContent = plural(d.total);
      $('[data-showres]').textContent = t('showResults', d.total);
      rowsEl.innerHTML = d.items.length ? d.items.map(rowHtml).join('') : emptyHtml();
      pagerEl.innerHTML = R.pager(d.page, d.pages, hrefOf);
    } catch (_e) {
      if (my !== seq) return;
      rowsEl.innerHTML = '<div class="r-empty"><p>' + esc(t('loadError')) + '</p></div>';
      pagerEl.innerHTML = '';
    }
    rowsEl.style.opacity = '';
  }

  function setFilter(key, value) {
    if (GROUPS.some((g) => g.key === key)) go({ [key]: state[key] === value ? '' : value });
  }
  function clearAll() {
    if (searchEl) searchEl.value = '';
    go(Object.fromEntries(GROUPS.map((g) => [g.key, '']).concat([['q', '']])));
  }

  app.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.filter) setFilter(el.dataset.filter, el.value);
    else if (el.matches('[data-sort]')) go({ sort: el.value === 'oldest' ? 'oldest' : 'recent' });
  });
  app.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-page]');
    if (a) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;   // let "open in new tab" work
      e.preventDefault();
      go({ page: parseInt(a.dataset.page, 10) || 1 });
      app.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const b = e.target.closest('button, [data-close]');
    if (!b) return;
    if (b.matches('.lib2-active [data-filter]')) return setFilter(b.dataset.filter, b.value);
    if (b.hasAttribute('data-clear')) return clearAll();
    if (b.matches('.fgrp-head')) { const g = b.parentElement.dataset.group; ui.collapsed[g] = !ui.collapsed[g]; renderFilters(); return; }
    if (b.dataset.open) return openSheet(b.dataset.open);
    if (b.hasAttribute('data-applysort')) {
      const v = (app.querySelector('input[name="msort"]:checked') || {}).value;
      closeSheets(); go({ sort: v === 'oldest' ? 'oldest' : 'recent' }); return;
    }
    if (b.hasAttribute('data-close')) closeSheets();
  });
  let lastFocus = null;
  function openSheet(name) {
    const s = app.querySelector('[data-sheet="' + (name === 'sort' ? 'sort' : 'filters') + '"]');
    if (!s) return;
    if (name === 'sort') { const r = app.querySelector('input[name="msort"][value="' + state.sort + '"]'); if (r) r.checked = true; }
    lastFocus = document.activeElement;
    s.classList.add('open'); document.body.style.overflow = 'hidden';
    const x = s.querySelector('.x'); if (x) x.focus();
  }
  function closeSheets() {
    app.querySelectorAll('.sheet.open').forEach((s) => s.classList.remove('open'));
    document.body.style.overflow = '';
    if (lastFocus) lastFocus.focus();
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheets(); });

  let timer = null;
  function runSearch() { go({ q: (searchEl.value || '').trim().slice(0, 60) }); }
  window.addEventListener('popstate', () => { readUrl(); load(); });
  if (searchEl) searchEl.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(runSearch, 250); });
  if (searchForm) searchForm.addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(timer); runSearch(); });

  load();
})();
