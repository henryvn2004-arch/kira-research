// Library list page (all locales). Needs /js/research-i18n.js first.
// Search, filters, counts and pages come from one call, /api/library-list (database function library_search()).
// Tabs: "All" shows the best few of each kind (industry reports, market reports, interviews, coming soon); every other tab is a
// full paged list of one kind. Filters and the search keep their value between tabs, and everything is in the address.
(function () {
  const R = window.kiraR, t = R.t, esc = R.esc, ic = R.icon, locale = R.locale;
  const PAGE = 20, TOP = 6, TOP_OF = { interview: 3, soon: 3 };   // rows a page; rows per kind in the "All" tab
  const TABS = ['report', 'market', 'interview', 'soon'];
  const GROUPS = ['analysis', 'country', 'sector', 'size', 'price', 'year'];   // sidebar groups
  const FILTERS = ['industry', ...GROUPS];                                     // + product / brand, set by the suggestion box and by links
  const SECTOR_KEYS = ['food', 'consumer', 'finance', 'tech', 'health', 'property', 'auto', 'logistics', 'energy', 'industrial', 'travel', 'services'];
  const BANDS = { price: ['u20', '20-39', '40-59', '60'], size: ['u50', '50-99', '100-499', '500'] };
  const SORTS = { match: 'sortMatch', recent: 'sortLatest', oldest: 'sortOldest', 'price-asc': 'sortPriceAsc', 'price-desc': 'sortPriceDesc' };
  const VALID = { analysis: /^[a-z_]{2,40}$/, year: /^\d{4}$/, country: /^[a-z -]{2,40}$/, industry: /^.{1,80}$/ };
  const LIST_LIMIT = 8;               // options shown before "Show more"
  const num = n => Number(n || 0).toLocaleString('en-US');
  const count = (key, n) => t(key, n).replace(String(n), num(n));   // "31,669 results"

  const app = document.getElementById('lib-app');
  const searchEl = document.getElementById('lib-search');
  const searchForm = document.getElementById('lib-search-form');
  if (!app) return;

  const state = { tab: '', analysis: '', country: '', sector: '', industry: '', size: '', price: '', year: '', q: '', sort: '', page: 1 };
  const ui = { expanded: {}, collapsed: {}, find: {} };
  let facets = null, lastTotal = 0;
  const SKELETON = '<div class="sk-row" aria-hidden="true"></div>'.repeat(6);   // placeholders until the first list arrives

  // ── State and address ── (?product=report|market|interview or ?status=soon is the tab)
  function ok(group, v) {
    if (group === 'sector') return SECTOR_KEYS.includes(v);
    return BANDS[group] ? BANDS[group].includes(v) : VALID[group].test(v);
  }
  function readUrl() {
    const u = new URLSearchParams(location.search);
    state.tab = u.get('status') === 'soon' ? 'soon' : TABS.includes(u.get('product')) ? u.get('product') : '';
    FILTERS.forEach(k => { const v = (u.get(k) || '').toLowerCase(); state[k] = v && ok(k, v) ? v : ''; });
    state.q = (u.get('q') || '').slice(0, 80);
    state.sort = SORTS[u.get('sort')] ? u.get('sort') : '';
    state.page = Math.max(1, parseInt(u.get('page'), 10) || 1);
    if (!state.tab && state.page > 1) state.tab = 'report';   // older links to page 2+ of the mixed list
    if (searchEl) searchEl.value = state.q;
  }
  function paramsOf(s) {
    const u = new URLSearchParams();
    if (s.tab === 'soon') u.set('status', 'soon'); else if (s.tab) u.set('product', s.tab);
    FILTERS.concat('q', 'sort').forEach(k => { if (s[k]) u.set(k, s[k]); });
    if (s.page > 1) u.set('page', s.page);
    return u.toString();
  }
  const hrefOf = change => { const q = paramsOf(Object.assign({}, state, { page: 1 }, change)); return location.pathname + (q ? '?' + q : ''); };
  function go(change) { Object.assign(state, { page: 1 }, change); history.pushState(null, '', hrefOf({ page: state.page })); return load(); }
  function setFilter(group, value) {
    if (FILTERS.includes(group)) go({ [group]: state[group] === value || !ok(group, value) ? '' : value });
  }
  function clearAll() {
    if (searchEl) searchEl.value = '';
    go(Object.fromEntries(FILTERS.concat('q', 'sort').map(k => [k, ''])));
  }
  const anyFilter = () => FILTERS.concat('q').some(k => state[k]);
  readUrl();

  // ── Facets ──
  function labelFor(group, value) {
    if (group === 'analysis') return R.analysis(value);
    if (group === 'country') return R.country(value);
    if (group === 'industry') return (facets && facets.industryLabels && facets.industryLabels[value]) || R.sector(value);
    if (group === 'price') { const [lo, hi] = value.replace('u', '-').split('-'); return t('priceBand', lo, hi); }   // 'u20' | '20-39' | '60'
    if (group === 'sector' || BANDS[group]) return t(group + '_' + value);
    return String(value);
  }
  const FACET = { analysis: 'analyses', country: 'countries', sector: 'sectors', size: 'sizes', price: 'prices', year: 'years' };
  function options(group) {
    if (!facets) return [];   // no counts yet: show no options rather than zeros
    const f = facets[FACET[group]] || {};
    let list = BANDS[group] ? BANDS[group].filter(k => f[k]).map(k => [k, f[k]]) : Object.entries(f);
    if (group === 'year') list.sort((a, b) => b[0].localeCompare(a[0]));
    else if (!BANDS[group]) list.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    list = list.map(([v, n]) => ({ value: v, n, label: labelFor(group, v) }));
    if (state[group] && !list.some(o => o.value === state[group])) list.unshift({ value: state[group], n: 0, label: labelFor(group, state[group]) });
    return list;
  }
  const GROUP_LABEL = { analysis: 'type', country: 'market', sector: 'sector', size: 'size', price: 'price', year: 'year' };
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
          '<label class="fopt' + (o.n === 0 ? ' zero' : '') + '"><input type="checkbox" data-filter="' + group + '" value="' + esc(o.value) + '"' + (state[group] === o.value ? ' checked' : '') + '>' +
          '<span class="lbl">' + esc(o.label) + '</span>' +
          '<span class="n">' + num(o.n) + '</span></label>').join('') +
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
        '<nav class="lib2-tabs" aria-label="' + esc(t('productType')) + '"></nav>' +
        '<div class="lib2-mobilebar">' +
          '<button type="button" class="r-btn r-btn-outline" data-open="filters">' + ic('filter') + esc(t('filters')) + '<span class="fcount"></span></button>' +
          '<button type="button" class="r-btn r-btn-outline" data-open="sort">' + esc(t('sort')) + ic('down') + '</button>' +
          '<span class="cnt"></span>' +
        '</div>' +
        '<div class="lib2-active"></div>' +
        '<div class="lib2-bar"><div class="lib2-count"></div>' +
          '<label class="lib2-sort">' + esc(t('sort')) + ' <select class="r-select" data-sort></select></label></div>' +
        '<p class="lib2-fixed" hidden></p>' +
        '<p class="lib2-wait" role="status" hidden></p>' +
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
        '<div class="sheet-body" data-sortopts></div>' +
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
    // Tabs with their counts under the current search and filters; a kind the library does not hold yet has no tab.
    const p = (facets && facets.products) || {}, n = { report: p.report, market: p.market, interview: p.interview, soon: facets && facets.totalSoon };
    TABS.forEach(k => { if (n[k]) seen.add(k); });
    const tab = (k, c) => '<a href="' + esc(hrefOf({ tab: k, size: '' })) + '" data-tab="' + k + '"' + (state.tab === k ? ' aria-current="page"' : '') + '>' + esc(t('tab_' + (k || 'all'))) + (c == null ? '' : '<span>' + num(c) + '</span>') + '</a>';
    $('.lib2-tabs').innerHTML = tab('') + TABS.filter(k => seen.has(k) || state.tab === k).map(k => tab(k, n[k] || 0)).join('');
    // Sorting applies to a full list; the "All" tab has its own order.
    const sorts = Object.keys(SORTS).filter(k => (k !== 'match' || state.q) && (k !== 'oldest' || state.tab !== 'soon')), cur = state.sort || (state.q ? 'match' : 'recent');
    app.classList.toggle('lib2-all', !state.tab);
    $('[data-sort]').innerHTML = sorts.map(k => '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + esc(t(SORTS[k])) + '</option>').join('');
    $('[data-sortopts]').innerHTML = sorts.map(k => '<label class="sortopt"><input type="radio" name="msort" value="' + k + '"' + (k === cur ? ' checked' : '') + '>' + esc(t(SORTS[k])) + '</label>').join('');
  }
  const seen = new Set();   // kinds that had at least one item since the page was opened: their tab stays when a filter empties them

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
          (it.companies ? '<span>' + ic('user') + esc(count('nCompanies', it.companies)) + '</span>' : '') +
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
        '<div class="meta">' + (it.country ? '<span>' + ic('globe') + esc(R.country(it.country)) + '</span>' : '') + '</div>' +
      '</div>' +
      '<div class="go"><span class="r-btn r-btn-outline">' + esc(t('getNotified')) + ic('arrow') + '</span><span class="ic-chev">' + ic('chev') + '</span></div>' +
    '</a>';
  }
  const anyRow = it => (it.soon ? soonRowHtml(it) : it.interview ? interviewRowHtml(it) : rowHtml(it));
  // The "All" tab: the best few of each kind under a heading with the way to the full list. A search puts the kind holding the exact product first.
  function sectionsHtml(items) {
    const of = {};
    items.forEach(it => (of[it.kind] = of[it.kind] || []).push(it));
    const rank = k => (state.q ? -Math.floor(((of[k][0] || {}).score || 0) / 200) : 0);
    const n = Object.assign({}, facets.products, { soon: facets.totalSoon });
    return TABS.filter(k => of[k]).sort((a, b) => rank(a) - rank(b)).map(k =>
      '<section class="lib2-sec" data-kind="' + k + '"><div class="lib2-sec-head"><h2>' + esc(t('tab_' + k)) + '</h2>' +
        '<a class="r-link" href="' + esc(hrefOf({ tab: k })) + '" data-tab="' + k + '">' + esc(count('seeAll', n[k])) + ic('arrow') + '</a></div>' +
        of[k].slice(0, TOP_OF[k] || TOP).map(anyRow).join('') + '</section>').join('');
  }
  const nearHtml = items => (items && items.length ? '<section class="lib2-sec lib2-near"><div class="lib2-sec-head"><h2>' + esc(t('nearest')) + '</h2></div>' + items.map(anyRow).join('') + '</section>' : '');
  function emptyHtml() {
    return '<div class="r-empty"><div class="r-empty-ic">' + ic('search') + '</div>' +
      '<h3>' + esc(t('noneTitle')) + '</h3><p>' + esc(t('noneBody')) + '</p>' +
      '<div class="acts"><button type="button" class="r-btn r-btn-primary" data-clear>' + esc(t('clearFilters')) + '</button>' +
      '<a class="r-btn r-btn-outline" href="/' + locale + '/library">' + esc(t('browseAll')) + '</a></div></div>';
  }
  // Page links, not buttons: crawlers follow <a href="?page=N">, with the current search and filters.
  const pageHref = n => hrefOf({ page: n });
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
  const soonSeen = new Map();   // query → topics, so that going back to a search does not ask again
  async function addSoon(my, empty) {
    const cs = window.kiraComingSoon, q = state.q;
    if (!cs || q.length < 3 || state.page > 1) return;
    let items = soonSeen.get(q) || [];
    if (!soonSeen.has(q)) try {
      const r = await fetch('/api/topic-search', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: state.q, unmet: empty && firstTime(state.q.toLowerCase()), locale })
      });
      if (r.ok) { items = (await r.json()).items || []; soonSeen.set(q, items); }
    } catch (_e) { /* the library list stays usable without it */ }
    if (my !== seq) return;
    const html = items.length ? cs.strip(items) : (empty ? cs.requestBox(state.q) : '');
    if (html) rowsEl.insertAdjacentHTML('beforeend', html);
  }

  // Answers are kept in memory: back, forward and switching tabs do not call again. The site allows a limited number of calls a
  // minute per visitor; when that is used up (429) nothing is asked until `pausedUntil`, and the list then tries again by itself.
  const KEEP = 40, KEEP_MS = 600000, WAITS = [20, 45];   // answers kept, for how long; seconds to wait when the server does not say (together longer than the 60 s window of the limit)
  const lists = new Map();
  let pausedUntil = 0;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function keep(map, key, d) { map.delete(key); map.set(key, { d, at: Date.now() }); if (map.size > KEEP) map.delete(map.keys().next().value); return d; }
  function kept(map, key) { const e = map.get(key); return e && Date.now() - e.at < KEEP_MS ? e.d : null; }
  function pause(r, wait) { pausedUntil = Date.now() + Math.min(Math.max(parseInt(r.headers.get('retry-after'), 10) || wait, 1), 60) * 1000; }
  function waiting(text) { const w = $('.lib2-wait'); w.hidden = !text; w.textContent = text || ''; }
  // The list for these parameters, or null when a newer load has started meanwhile.
  async function getList(key, my) {
    const have = kept(lists, key);
    if (have) return have;
    for (let n = 0; ; n++) {
      if (Date.now() < pausedUntil) { waiting(t('wait')); await sleep(pausedUntil - Date.now()); }
      if (my !== seq) return null;
      const r = await fetch('/api/library-list?' + key);
      if (r.ok) return keep(lists, key, await r.json());
      if (r.status !== 429 || n >= WAITS.length) throw new Error('http ' + r.status);
      pause(r, WAITS[n]);
    }
  }

  let seq = 0, shown = false;   // shown: a list is on screen
  async function load() {
    const my = ++seq;
    waiting('');
    renderFilters();
    rowsEl.style.opacity = '.55';
    const qs = new URLSearchParams({ locale, with: 'interviews', status: state.tab === 'soon' ? 'soon' : 'all' });
    if (state.tab) { qs.set('limit', PAGE); qs.set('offset', (state.page - 1) * PAGE); if (state.tab !== 'soon') { qs.set('product', state.tab); qs.set('status', 'published'); } } else qs.set('sections', TOP);
    FILTERS.concat('q').forEach(k => { if (state[k]) qs.set(k, state[k]); });
    if (state.sort && state.tab) qs.set('sort', state.sort);
    try {
      const d = await getList(qs.toString(), my);
      if (my !== seq) return;
      waiting(''); shown = true;
      facets = d.facets || facets;
      lastTotal = d.total || 0;
      const items = d.items || [], countKey = state.tab === 'report' || state.tab === 'market' ? 'reports' : 'results';
      const pages = state.tab ? Math.max(1, Math.ceil(lastTotal / PAGE)) : 1;
      if (state.page > pages) { state.page = pages; return load(); }
      renderFilters();
      $('.lib2-count').innerHTML = '<strong>' + esc(count(countKey, lastTotal)) + '</strong>' + (pages > 1 ? '<span class="pg">(' + esc(t('page', num(state.page), num(pages))) + ')</span>' : '');
      $('.lib2-mobilebar .cnt').textContent = count('results', lastTotal);
      app.querySelector('[data-showres]').textContent = count('showResults', lastTotal);
      const fixed = Object.entries(d.fixed || {}), fx = $('.lib2-fixed');   // a typing mistake was corrected: say so
      fx.hidden = !fixed.length;
      if (fixed.length) fx.textContent = t('showingFor', fixed.reduce((q, [a, b]) => q.replace(new RegExp(a.replace(/[^\p{L}\p{N}]/gu, '.'), 'iu'), b), state.q));
      rowsEl.innerHTML = (!items.length ? (d.nearest && d.nearest.length ? '' : emptyHtml()) : state.tab ? items.map(anyRow).join('') : sectionsHtml(items)) + nearHtml(d.nearest);
      pagerEl.innerHTML = pagerHtml(pages);
      if (state.q && !items.length) addSoon(my, true);   // request form, or planned topics the list does not know
    } catch (_e) {
      if (my !== seq) return;
      if (shown) return waiting(t('loadError'));   // the rows that were there stay, greyed: they are the previous list
      rowsEl.innerHTML = '<div class="r-empty"><p>' + esc(t('loadError')) + '</p></div>';
    }
    rowsEl.style.opacity = '';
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
    else if (el.matches('[data-sort]') && SORTS[el.value]) go({ sort: el.value });
  });
  app.addEventListener('input', e => {
    const g = e.target.dataset.find;
    if (g && GROUPS.includes(g)) { ui.find[g] = e.target.value.slice(0, 40); renderFilters(); }
  });
  app.addEventListener('click', e => {
    const a = e.target.closest('a[data-page], a[data-tab]');
    if (a) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;   // let "open in new tab" work
      e.preventDefault();
      const inTabs = a.closest('.lib2-tabs');   // asked now: go() draws the tabs again and `a` is then outside the page
      if (a.dataset.tab != null) go({ tab: a.dataset.tab, size: a.dataset.tab === 'market' ? state.size : '' }); else go({ page: parseInt(a.dataset.page, 10) || 1 });
      if (!inTabs) app.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
      closeSheets(); if (SORTS[v]) go({ sort: v }); return;
    }
    if (b.hasAttribute('data-close')) closeSheets();
  });
  let lastFocus = null;
  function openSheet(name) {
    const s = app.querySelector('[data-sheet="' + (name === 'sort' ? 'sort' : 'filters') + '"]');
    if (!s) return;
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
  window.addEventListener('popstate', () => { readUrl(); load(); });

  // ── Search box ── Typing opens suggestions (products, brands, markets, with their number of reports); a suggestion sets exact
  // filters, Enter or the button searches the words as typed.
  const SUG_MAX = 40, SUG_SHOW = 8, SUG_WAIT = 300;   // most suggestions the server sends, and the box shows; pause in the typing before it is asked
  const sugs = new Map();
  let box = null, opts = [], at = -1, timer = null, asked = 0, call = null;
  const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase();
  // While one word is being typed on, a shorter answer that was complete (fewer than SUG_MAX) already holds the longer one.
  // null = ask the server (nothing fits here: it also knows other languages and typing mistakes).
  function fromShorter(q) {
    for (let i = q.length - 1; i > 0 && !/\s/.test(q[i]); i--) {
      const have = kept(sugs, q.slice(0, i));
      if (!have) continue;
      if (have.length >= SUG_MAX) return null;
      const words = q.split(/\s+/);
      const fit = have.filter(o => {
        const name = ' ' + fold([o.label, o.key, o.t === 'country' ? R.country(o.key) : '', o.country, o.country && R.country(o.country)].join(' '));
        return words.every(w => name.includes(/^[\x00-\u024f]*$/.test(w) ? ' ' + w : w));
      });
      return fit.length ? fit : null;
    }
    return null;
  }
  function closeBox() { at = -1; opts = []; if (box) { box.hidden = true; box.innerHTML = ''; } searchEl.setAttribute('aria-expanded', 'false'); searchEl.removeAttribute('aria-activedescendant'); }
  function runSearch() { clearTimeout(timer); asked++; closeBox(); go({ q: (searchEl.value || '').trim().slice(0, 80), sort: '' }); }
  function choose(o) {
    clearTimeout(timer); asked++; closeBox();
    searchEl.value = '';
    // From an unfiltered "All" view, so that the list has as many results as the suggestion said.
    go(Object.assign(Object.fromEntries(FILTERS.concat('q', 'tab').map(k => [k, ''])), o.t === 'country' ? { country: o.key } : { industry: o.key, country: o.country || '' }));
  }
  function mark(i) {
    at = i;
    box.querySelectorAll('[role="option"]').forEach((el, k) => el.setAttribute('aria-selected', String(k === at)));
    if (at >= 0) searchEl.setAttribute('aria-activedescendant', 'lib-sug-' + at); else searchEl.removeAttribute('aria-activedescendant');
  }
  async function suggest() {
    const q = fold(searchEl.value.trim()), my = ++asked;
    if (call) call.abort();
    if (q.length < (/^[\x00-\u024f]*$/.test(q) ? 2 : 1)) return closeBox();
    try {
      let items = kept(sugs, q) || fromShorter(q);
      if (!items) {
        if (Date.now() < pausedUntil) return closeBox();
        call = new AbortController();
        const r = await fetch('/api/library-suggest?' + new URLSearchParams({ locale, q }), { signal: call.signal });
        if (r.status === 429) pause(r, WAITS[0]);
        items = r.ok ? keep(sugs, q, (await r.json()).items || []) : [];
      }
      if (my !== asked) return;
      if (!items.length) return closeBox();
      items = opts = items.slice(0, SUG_SHOW); at = -1;
      box.innerHTML = items.map((o, i) => '<div role="option" id="lib-sug-' + i + '" data-i="' + i + '" aria-selected="false"><span class="k">' + esc(t('sug_' + o.t)) + '</span><b>' +
        esc(o.t === 'country' ? R.country(o.key) : o.label || R.label(o.key)) + (o.country ? ' <i>· ' + esc(R.country(o.country)) + '</i>' : '') + '</b><span class="n">' + esc(count('results', o.n)) + '</span></div>').join('');
      box.hidden = false; searchEl.setAttribute('aria-expanded', 'true');
    } catch (_e) { if (my === asked) closeBox(); }
  }
  if (searchEl && searchForm) {
    box = document.createElement('div');
    box.className = 'r-suggest'; box.id = 'lib-suggest'; box.hidden = true;
    box.setAttribute('role', 'listbox'); box.setAttribute('aria-label', t('suggestions'));
    searchForm.appendChild(box);
    Object.entries({ role: 'combobox', autocomplete: 'off', 'aria-autocomplete': 'list', 'aria-controls': 'lib-suggest', 'aria-expanded': 'false' }).forEach(([k, v]) => searchEl.setAttribute(k, v));
    searchEl.addEventListener('input', () => { clearTimeout(timer); if (!searchEl.value && state.q) return runSearch(); timer = setTimeout(suggest, SUG_WAIT); });
    searchEl.addEventListener('keydown', e => {
      if (e.isComposing || box.hidden) return;   // Enter while choosing Japanese / Chinese characters is not ours
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = opts.length + 1; mark((at + 1 + (e.key === 'ArrowDown' ? 1 : n - 1)) % n - 1); }
      else if (e.key === 'Enter' && at >= 0) { e.preventDefault(); choose(opts[at]); }
      else if (e.key === 'Escape') { e.stopPropagation(); closeBox(); }
    });
    box.addEventListener('mousedown', e => e.preventDefault());   // keep the focus in the input
    box.addEventListener('click', e => { const o = e.target.closest('[data-i]'); if (o) choose(opts[+o.dataset.i]); });
    searchEl.addEventListener('blur', () => { clearTimeout(timer); asked++; closeBox(); });
    searchForm.addEventListener('submit', e => { e.preventDefault(); runSearch(); });
  }

  load();
})();
