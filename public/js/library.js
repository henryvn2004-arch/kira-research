// Library list page (all locales). Needs /js/research-i18n.js first.
// Server-side filtering via /api/library-list; facet counts come from the same
// response and are counted over all published reports.
(function () {
  const R = window.kiraR, t = R.t, esc = R.esc, ic = R.icon, locale = R.locale;
  const PAGE = 20;
  const GROUPS = ['status', 'product', 'analysis', 'country', 'sector', 'year'];   // sidebar groups
  const FILTERS = ['status', 'product', 'analysis', 'country', 'sector', 'industry', 'year']; // + industry, set from links
  const SECTOR_KEYS = ['food', 'consumer', 'finance', 'tech', 'health', 'property', 'auto', 'logistics', 'energy', 'industrial', 'travel', 'services'];
  const PRODUCTS = ['report', 'market', 'interview'], STATUSES = ['published', 'soon'];
  const LIST_LIMIT = 8;               // options shown before "Show more"

  const app = document.getElementById('lib-app');
  const searchEl = document.getElementById('lib-search');
  const searchForm = document.getElementById('lib-search-form');
  if (!app) return;

  const state = { status: '', product: '', analysis: '', country: '', sector: '', industry: '', year: '', q: '', sort: 'recent', page: 1 };
  const ui = { expanded: {}, collapsed: {}, find: {} };
  let facets = null, lastTotal = 0;
  const SKELETON = '<div class="sk-row" aria-hidden="true"></div>'.repeat(6);   // placeholders until the first list arrives

  // ── State from URL ──
  const u0 = new URLSearchParams(location.search);
  if (STATUSES.includes(u0.get('status'))) state.status = u0.get('status');
  if (/^[a-z_]{2,40}$/.test(u0.get('analysis') || '')) state.analysis = u0.get('analysis');
  if (PRODUCTS.includes(u0.get('product'))) state.product = u0.get('product');
  if (u0.get('country')) state.country = u0.get('country').toLowerCase().slice(0, 60);
  if (u0.get('industry')) state.industry = u0.get('industry').toLowerCase().slice(0, 60);
  if (SECTOR_KEYS.includes(u0.get('sector'))) state.sector = u0.get('sector');
  if (/^\d{4}$/.test(u0.get('year') || '')) state.year = u0.get('year');
  if (u0.get('q')) state.q = u0.get('q').slice(0, 60);
  if (u0.get('sort') === 'oldest') state.sort = 'oldest';
  const p0 = parseInt(u0.get('page'), 10); if (p0 > 1) state.page = p0;
  if (searchEl) searchEl.value = state.q;

  function syncUrl() {
    const u = new URL(location.href);
    ['status', 'product', 'analysis', 'country', 'sector', 'industry', 'year', 'q'].forEach(k => { if (state[k]) u.searchParams.set(k, state[k]); else u.searchParams.delete(k); });
    if (state.sort !== 'recent') u.searchParams.set('sort', state.sort); else u.searchParams.delete('sort');
    if (state.page > 1) u.searchParams.set('page', state.page); else u.searchParams.delete('page');
    u.searchParams.delete('filter');
    history.replaceState(null, '', u.pathname + u.search);
  }
  function setFilter(group, value) {
    if (!FILTERS.includes(group)) return;
    const v = state[group] === value ? '' : value;
    if (group === 'status') state.status = STATUSES.includes(v) ? v : '';
    else if (group === 'analysis') state.analysis = v; else if (group === 'product') state.product = PRODUCTS.includes(v) ? v : '';
    else if (group === 'country') state.country = v; else if (group === 'industry') state.industry = v;
    else if (group === 'sector') state.sector = SECTOR_KEYS.includes(v) ? v : '';
    else state.year = v;
    state.page = 1;
    load();
  }
  function clearAll() {
    state.status = state.product = state.analysis = state.country = state.sector = state.industry = state.year = state.q = '';
    state.page = 1;
    if (searchEl) searchEl.value = '';
    load();
  }
  const anyFilter = () => ['status', 'product', 'analysis', 'country', 'sector', 'industry', 'year', 'q'].some(k => state[k]);

  // ── Facets ──
  function labelFor(group, value) {
    if (group === 'status') return t(value === 'soon' ? 'statusSoon' : 'statusPub');
    if (group === 'analysis') return R.analysis(value);
    if (group === 'product') return t('prod_' + value);
    if (group === 'country') return R.country(value);
    if (group === 'industry') return (facets && facets.industryLabels && facets.industryLabels[value]) || R.sector(value);
    if (group === 'sector') return t('sector_' + value);
    return String(value);
  }
  function options(group) {
    if (!facets) return [];   // no counts yet: show no options rather than zeros
    const f = facets;
    let list;
    if (group === 'status') list = [['published', f.totalPublished || 0], ['soon', f.totalSoon || 0]];
    else if (group === 'analysis') list = Object.entries(f.analyses || {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    else if (group === 'product') list = PRODUCTS.map(v => [v, (f.products || {})[v] || 0]).filter(([v, n]) => n > 0 || state.product === v);
    else if (group === 'country') list = Object.entries(f.countries || {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    else if (group === 'sector') list = SECTOR_KEYS.map(k => [k, (f.sectors || {})[k] || 0]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    else list = Object.entries(f.years || {}).sort((a, b) => String(b[0]).localeCompare(String(a[0])));
    list = list.map(([v, n]) => ({ value: String(v), n, label: labelFor(group, v) }));
    if (state[group] && !list.some(o => o.value === state[group])) list.unshift({ value: state[group], n: 0, label: labelFor(group, state[group]) });
    return list;
  }
  const GROUP_LABEL = { status: 'status', analysis: 'analysis', product: 'productType', country: 'market', sector: 'sector', year: 'year' };
  function groupHtml(group, where) {
    const all = options(group);
    if (!all.length) return '';
    const find = (ui.find[group] || '').toLowerCase();
    let opts = find ? all.filter(o => o.label.toLowerCase().includes(find) || o.value.includes(find)) : all;
    const long = !find && opts.length > LIST_LIMIT && !ui.expanded[group];
    if (long) opts = opts.filter((o, i) => i < LIST_LIMIT || o.value === state[group]);
    const searchable = group === 'country' && all.length > LIST_LIMIT;
    const id = where + '-' + group;
    return '<div class="fgrp' + (ui.collapsed[group] ? ' collapsed' : '') + '" data-group="' + group + '">' +
      '<button type="button" class="fgrp-head" aria-expanded="' + !ui.collapsed[group] + '" aria-controls="' + id + '">' +
        esc(t(GROUP_LABEL[group])) + ic('down') + '</button>' +
      '<div class="fgrp-body" id="' + id + '">' +
        (searchable ? '<label class="fgrp-find">' + ic('search') + '<input type="search" data-find="' + group + '" value="' + esc(ui.find[group] || '') + '" placeholder="' + esc(t(group === 'country' ? 'searchMarkets' : 'searchSectors')) + '" aria-label="' + esc(t(group === 'country' ? 'searchMarkets' : 'searchSectors')) + '"></label>' : '') +
        opts.map(o =>
          '<label class="fopt' + (o.n === 0 ? ' zero' : '') + '"><input type="checkbox" data-filter="' + group + '" value="' + esc(o.value) + '"' + ((group === 'status' ? (state.status || 'published') : state[group]) === o.value ? ' checked' : '') + '>' +
          '<span class="lbl">' + esc(o.label) + '</span>' +
          '<span class="n">' + o.n + '</span></label>').join('') +
        (!find && all.length > LIST_LIMIT
          ? '<button type="button" class="r-link fgrp-more" data-more="' + group + '">' + esc(t(ui.expanded[group] ? 'showLess' : 'showMore')) + ic('down') + '</button>' : '') +
      '</div></div>';
  }
  function filtersHtml(where) { return GROUPS.map(g => groupHtml(g, where)).join(''); }

  // ── Skeleton ──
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

  const $ = s => app.querySelector(s);
  const rowsEl = $('.lib2-rows'), pagerEl = $('.pager');

  function renderFilters() {
    app.querySelectorAll('.lib2-filters').forEach(box => {
      const active = document.activeElement && box.contains(document.activeElement) && document.activeElement.dataset.find;
      box.innerHTML = filtersHtml(box.dataset.where);
      if (active) {   // keep typing focus in the option search box
        const inp = box.querySelector('[data-find="' + active + '"]');
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      }
    });
    const on = anyFilter();
    app.querySelectorAll('[data-clear]').forEach(b => { b.hidden = !on; });
    const nSel = FILTERS.filter(g => state[g]).length;
    $('.fcount').textContent = nSel ? ' (' + nSel + ')' : '';
    $('.lib2-active').innerHTML = FILTERS.filter(g => state[g]).map(g =>
      '<button type="button" data-filter="' + g + '" value="' + esc(state[g]) + '">' + esc(labelFor(g, state[g])) + ic('x') + '</button>').join('');
    $('[data-sort]').value = state.sort;
  }

  function coverHtml(it, isNew) {
    const c = it.cover;
    // The rendered cover slide (16:9, title included); the wide art if that image is missing, the portrait art for older covers.
    return '<div class="cover-thumb">' +
      (c && c.slide ? '<img src="' + esc(c.slide) + '" alt="" loading="lazy" decoding="async" width="800" height="450" data-fallback="' + esc(c.wide) + '">'
         : c ? '<img src="' + esc(c.sm || c.thumb) + '" alt="" loading="lazy" decoding="async" width="228" height="304" data-fallback="' + esc(c.thumb) + '">'
         : '<div class="ph"><b>KIRA</b><span>' + esc(R.country(it.country)) + ' ' + esc(it.industryLabel || R.sector(it.industry)) + '</span></div>') +
      (isNew ? '<span class="tag-new">' + esc(t('newTag')) + '</span>' : '') +
    '</div>';
  }
  function rowHtml(it) {
    const isNew = it.published_at && (Date.now() - new Date(it.published_at).getTime()) < 30 * 864e5;
    const title = it.title || String(it.slug || '').replace(/-/g, ' ');
    const chips = [it.industry ? it.industryLabel || R.sector(it.industry) : '', it.analysis ? R.analysis(it.analysis) : ''].filter(Boolean);
    const pages = it.pages ? '<span>' + ic('pages') + esc(t('nPages', it.pages)) + '</span>' : '';
    return '<a class="lrow' + (it.cover && it.cover.slide ? ' lrow-slide' : '') + '" href="/' + locale + '/reports/' + encodeURIComponent(it.slug) + '">' +
      coverHtml(it, isNew) +
      '<div class="lrow-body">' +
        '<div class="lrow-chips">' + chips.map(c => '<span class="chip">' + esc(c) + '</span>').join('') + (it.superseded_by ? '<span class="chip" title="/' + locale + '/reports/' + esc(it.superseded_by) + '">' + esc(t('newerTag')) + '</span>' : '') + '</div>' +
        '<h3>' + esc(title) + '</h3>' +
        (it.hook ? '<p class="lrow-hook">' + esc(it.hook) + '</p>' : '') +
        (it.excerpt ? '<p>' + esc(it.excerpt) + '</p>' : '') +
        '<div class="meta">' +
          '<span>' + ic('doc') + esc(t(it.type === 'M' ? 'prod_market' : it.type || 'D')) + '</span>' + pages +
          (it.published_at ? '<span>' + ic('cal') + esc(R.date(it.published_at)) + '</span>' : '') +
          (it.country ? '<span>' + ic('globe') + esc(R.country(it.country)) + '</span>' : '') +
        '</div>' +
      '</div>' +
      '<div class="go"><span class="r-btn r-btn-outline">' + esc(t('viewReport')) + ic('arrow') + '</span>' +
        '<span class="ic-chev">' + ic('chev') + '</span></div>' +
    '</a>';
  }
  // An expert transcript: the same row with its picture and a link to the transcript page.
  function interviewRowHtml(it) {
    const chips = [t('prod_interview'), it.industryLabel || it.industry || ''].filter(Boolean);
    return '<a class="lrow" href="/' + locale + '/experts/transcripts/' + encodeURIComponent(it.slug) + '">' +
      '<div class="cover-thumb xt-img">' + (it.thumb
        ? '<img src="' + esc(it.thumb) + '" alt="" loading="lazy" decoding="async" width="228" height="304">'
        : '<div class="ph"><b>KIRA</b><span>' + esc(R.country(it.country)) + ' ' + esc(it.industryLabel || it.industry || '') + '</span></div>') + '</div>' +
      '<div class="lrow-body">' +
        '<div class="lrow-chips">' + chips.map(c => '<span class="chip">' + esc(c) + '</span>').join('') + '</div>' +
        '<h3>' + esc(it.title) + '</h3>' +
        (it.excerpt ? '<p>' + esc(it.excerpt) + '</p>' : '') +
        '<div class="meta">' + (it.published_at ? '<span>' + ic('cal') + esc(R.date(it.published_at)) + '</span>' : '') +
          (it.country ? '<span>' + ic('globe') + esc(R.country(it.country)) + '</span>' : '') + '</div>' +
      '</div>' +
      '<div class="go"><span class="r-btn r-btn-outline">' + esc(t('readInterview')) + ic('arrow') + '</span><span class="ic-chev">' + ic('chev') + '</span></div>' +
    '</a>';
  }
  // A topic still in the production queue: same row, a ribbon instead of a cover, "Get notified" instead of "View".
  function soonRowHtml(it) {
    const chips = [it.industryLabel || it.industry || '', it.planned ? t('plannedTag') : ''].filter(Boolean);   // the "Coming soon" ribbon on the cover already says it
    return '<a class="lrow soonrow" href="/' + locale + '/reports/' + encodeURIComponent(it.slug) + '">' +
      '<div class="cover-thumb soon"><div class="ph"><b>KIRA</b><span>' + esc(R.country(it.country)) + ' ' + esc(it.industryLabel || it.industry || '') + '</span></div><span class="ribbon">' + esc(t('soonTag')) + '</span></div>' +
      '<div class="lrow-body">' +
        '<div class="lrow-chips">' + chips.map(c => '<span class="chip">' + esc(c) + '</span>').join('') + '</div>' +
        '<h3>' + esc(it.title) + '</h3>' +
        (it.hook ? '<p class="lrow-hook">' + esc(it.hook) + '</p>' : '') +
        '<div class="meta">' + (it.country ? '<span>' + ic('globe') + esc(R.country(it.country)) + '</span>' : '') +
          (it.year ? '<span>' + ic('cal') + esc(it.year) + '</span>' : '') + '</div>' +
      '</div>' +
      '<div class="go"><span class="r-btn r-btn-outline">' + esc(t('getNotified')) + ic('arrow') + '</span><span class="ic-chev">' + ic('chev') + '</span></div>' +
    '</a>';
  }
  function emptyHtml() {
    return '<div class="r-empty"><div class="r-empty-ic">' + ic('search') + '</div>' +
      '<h3>' + esc(t('noneTitle')) + '</h3><p>' + esc(t('noneBody')) + '</p>' +
      '<div class="acts"><button type="button" class="r-btn r-btn-primary" data-clear>' + esc(t('clearFilters')) + '</button>' +
      '<a class="r-btn r-btn-outline" href="/' + locale + '/library">' + esc(t('browseAll')) + '</a></div></div>';
  }
  // Page links, not buttons: crawlers follow <a href="?page=N"> (the other query params stay). syncUrl() has already
  // written the current filters into location.search when this runs, so the links keep them.
  function pageHref(n) {
    const u = new URLSearchParams(location.search);
    if (n > 1) u.set('page', String(n)); else u.delete('page');
    return location.pathname + (u.toString() ? '?' + u : '');
  }
  function pagerHtml(pages) {
    if (pages <= 1) return '';
    const p = state.page, set = new Set([1, pages, p - 1, p, p + 1].filter(n => n >= 1 && n <= pages));
    const nums = [...set].sort((a, b) => a - b);
    const step = (n, off, label, inner) => off
      ? '<a aria-disabled="true" aria-label="' + esc(label) + '">' + inner + '</a>'
      : '<a href="' + esc(pageHref(n)) + '" data-page="' + n + '" aria-label="' + esc(label) + '">' + inner + '</a>';
    let out = step(p - 1, p === 1, t('prev'), '<span style="transform:scaleX(-1);display:inline-flex">' + ic('chev') + '</span>');
    nums.forEach((n, i) => {
      if (i && n - nums[i - 1] > 1) out += '<span class="gap">…</span>';
      out += '<a href="' + esc(pageHref(n)) + '" data-page="' + n + '"' + (n === p ? ' aria-current="page"' : '') + '>' + n + '</a>';
    });
    return out + step(p + 1, p === pages, t('next'), ic('chev'));
  }

  // Search with no (or few) library hits: planned topics, or a placeholder topic for a
  // market + industry KIRA covers, or a request form (api/topic-search, migration 029).
  // Only the first no-hit search of a query per tab session counts as demand.
  function firstTime(q) {
    try {
      const seen = JSON.parse(sessionStorage.getItem('kiraSearched') || '[]');
      if (seen.includes(q)) return false;
      seen.push(q); sessionStorage.setItem('kiraSearched', JSON.stringify(seen.slice(-50)));
    } catch (_e) { /* storage blocked: count it */ }
    return true;
  }
  async function addSoon(my, empty) {
    const cs = window.kiraComingSoon;
    if (!cs || state.q.length < 3 || state.page > 1) return;
    let items = [];
    try {
      const r = await fetch('/api/topic-search', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: state.q, unmet: empty && firstTime(state.q.toLowerCase()), locale })
      });
      if (r.ok) items = (await r.json()).items || [];
    } catch (_e) { /* the library list stays usable without it */ }
    if (my !== seq) return;
    const html = items.length ? cs.strip(items) : (empty ? cs.requestBox(state.q) : '');
    if (html) rowsEl.insertAdjacentHTML('beforeend', html);
  }

  let seq = 0;
  async function load() {
    const my = ++seq;
    syncUrl();
    renderFilters();
    rowsEl.style.opacity = '.55';
    const qs = new URLSearchParams({ locale, sort: state.sort, limit: String(PAGE), offset: String((state.page - 1) * PAGE), status: state.status || 'published', with: 'interviews' });   // Published by default; Coming soon via the Status filter
    ['product', 'analysis', 'country', 'sector', 'industry', 'year', 'q'].forEach(k => { if (state[k]) qs.set(k, state[k]); });
    try {
      const r = await fetch('/api/library-list?' + qs);
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json();
      if (my !== seq) return;
      facets = d.facets || facets;
      lastTotal = d.total || 0;
      const countKey = state.product === 'report' ? 'reports' : 'results';   // the mixed list is not all reports
      const pages = Math.max(1, Math.ceil(lastTotal / PAGE));
      if (state.page > pages) { state.page = pages; return load(); }
      renderFilters();
      $('.lib2-count').innerHTML = '<strong>' + esc(t(countKey, lastTotal)) + '</strong>' + (pages > 1 ? '<span class="pg">(' + esc(t('page', state.page, pages)) + ')</span>' : '');
      $('.lib2-mobilebar .cnt').textContent = t(countKey, lastTotal);
      app.querySelector('[data-showres]').textContent = t('showResults', lastTotal);
      rowsEl.innerHTML = (d.items || []).length ? d.items.map(it => (it.soon ? soonRowHtml(it) : it.interview ? interviewRowHtml(it) : rowHtml(it))).join('') : emptyHtml();
      pagerEl.innerHTML = pagerHtml(pages);
      if (state.q && !(d.items || []).length) addSoon(my, true);   // coming-soon topics now list inline; this adds request forms
    } catch (_e) {
      if (my !== seq) return;
      rowsEl.innerHTML = '<div class="r-empty"><p>' + esc(t('loadError')) + '</p></div>';
    } finally {
      if (my === seq) rowsEl.style.opacity = '';
    }
  }

  // ── Events (delegated; filter markup is re-rendered on every load) ──
  // Small list thumbnail missing (older cover): fall back to the full thumbnail once.
  app.addEventListener('error', e => {
    const img = e.target;
    if (img.tagName === 'IMG' && img.dataset.fallback) { const f = img.dataset.fallback; delete img.dataset.fallback; img.src = f; }
  }, true);
  app.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.filter) setFilter(el.dataset.filter, el.value);
    else if (el.matches('[data-sort]')) { state.sort = el.value === 'oldest' ? 'oldest' : 'recent'; state.page = 1; load(); }
  });
  app.addEventListener('input', e => {
    const g = e.target.dataset.find;
    if (g && GROUPS.includes(g)) { ui.find[g] = e.target.value.slice(0, 40); renderFilters(); }
  });
  app.addEventListener('click', e => {
    const a = e.target.closest('a[data-page]');
    if (a) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;   // let "open in new tab" work
      e.preventDefault();
      const n = parseInt(a.dataset.page, 10);
      if (n >= 1) { state.page = n; load(); app.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      return;
    }
    const b = e.target.closest('button, [data-close]');
    if (!b) return;
    if (b.matches('.lib2-active [data-filter]')) return setFilter(b.dataset.filter, b.value);
    if (b.hasAttribute('data-clear')) return clearAll();
    if (b.matches('.fgrp-head')) { const g = b.parentElement.dataset.group; if (GROUPS.includes(g)) { ui.collapsed[g] = !ui.collapsed[g]; renderFilters(); } return; }
    if (b.dataset.more && GROUPS.includes(b.dataset.more)) { ui.expanded[b.dataset.more] = !ui.expanded[b.dataset.more]; renderFilters(); return; }
    if (b.dataset.open) return openSheet(b.dataset.open);
    if (b.hasAttribute('data-applysort')) {
      const v = (app.querySelector('input[name="msort"]:checked') || {}).value;
      state.sort = v === 'oldest' ? 'oldest' : 'recent'; state.page = 1; closeSheets(); load(); return;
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
    app.querySelectorAll('.sheet.open').forEach(s => s.classList.remove('open'));
    document.body.style.overflow = '';
    if (lastFocus) lastFocus.focus();
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheets(); });

  // ── Search (hero) ──
  let timer = null;
  function runSearch() { state.q = (searchEl.value || '').trim().slice(0, 60); state.page = 1; load(); }
  if (searchEl) searchEl.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(runSearch, 300); });
  if (searchForm) searchForm.addEventListener('submit', e => { e.preventDefault(); clearTimeout(timer); runSearch(); });

  load();
})();
