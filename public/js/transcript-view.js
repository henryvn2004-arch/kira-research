// One Kira Experts transcript (/<locale>/experts/transcripts/<slug> → _view.html).
// /api/transcript gives the summary and the free opening; a signed-in, entitled reader
// also gets the full dialogue from /api/transcript-content. Locked turns are never sent
// to other readers: the page draws placeholder lines under a blur instead. A reader who bought it
// (PayPal, /api/transcript-buy, when the setting is on) gets the full text like an admin does.
(async function () {
  const root = document.getElementById('tv-root');
  if (!root) return;
  // "Tell me when it is on sale" form in the lock box (also present in the server-rendered page): posts to /api/waitlist.
  root.addEventListener('submit', async (e) => {
    const f = e.target.closest('form.tv-wl');
    if (!f) return;
    e.preventDefault();
    const msg = f.querySelector('.tv-wl-msg'), btn = f.querySelector('button');
    const email = (f.elements.email.value || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = 'Please enter a valid email address.'; return; }
    btn.disabled = true; msg.textContent = '';
    try {
      const r = await fetch('/api/waitlist', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, hp: f.elements.hp.value, plan: 'not-sure', locale: 'en', source: 'transcript', report: ('tr-' + (f.dataset.slug || '')).slice(0, 60), report_slug: f.dataset.slug || '' }) });
      if (r.status === 429) { btn.disabled = false; msg.textContent = 'Too many tries. Please retry in a few minutes.'; return; }
      if (!r.ok) throw new Error(r.status);
      f.innerHTML = '<p class="tv-wl-done">Thank you. We will email you when this transcript goes on sale.</p>';
    } catch (_e) { btn.disabled = false; msg.textContent = 'Could not save your email. Please retry.'; }
  });
  const R = window.kiraR;
  const ic = (n) => (R && R.icon ? R.icon(n) : '');
  const parts = location.pathname.split('/').filter(Boolean);
  const locale = ['en', 'ja', 'ko', 'zh', 'tw'].includes(parts[0]) ? parts[0] : 'en';
  const slug = (parts[3] || '').replace(/\/$/, '');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TAG = /\[([NF]\d+)\]/g;

  function fail(title, body) {
    root.innerHTML = '<div class="r-empty" style="margin-block:64px"><h3>' + esc(title) + '</h3>' + (body ? '<p>' + esc(body) + '</p>' : '') +
      '<a class="r-btn r-btn-outline" href="/en/experts/transcripts/">Browse all transcripts</a></div>';
  }
  if (!/^[a-z0-9][a-z0-9-]+$/.test(slug)) return fail('Transcript not found');

  let data;
  try {
    const r = await fetch('/api/transcript?slug=' + encodeURIComponent(slug) + '&locale=' + locale);
    if (r.status === 404) return fail('Transcript not found', 'It may have been moved or retired.');
    if (!r.ok) throw new Error(r.status);
    data = await r.json();
  } catch (_e) {
    return fail('Could not load this transcript', 'Please retry in a moment.');
  }

  const whenReady = async () => { for (let i = 0; i < 100 && !window.kiraAuth; i++) await new Promise((res) => setTimeout(res, 20)); };

  // Back from PayPal (?paypal=success&token=ORDER): capture the order, then fall through to load the full text.
  // No sign-in needed: the server files the purchase under the payer's PayPal email and signs this browser in
  // (/js/checkout.js). The order id only asks the server to finish a payment; it checks the order with PayPal.
  let paidNote = '';
  let paidEmail = '';
  try {
    await whenReady();
    const K = window.kiraCheckout;
    const orderId = K.orderFromUrl();
    if (orderId) {
      root.innerHTML = '<div class="r-empty" style="margin-block:64px"><h3>' + esc(K.t('finalising', locale)) + '</h3><p>' + esc(K.t('dontClose', locale)) + '</p></div>';
      const fin = await K.finish({ endpoint: '/api/transcript-buy', orderId, item: 'transcript', id: slug, name: data.title || slug });
      history.replaceState({}, '', location.pathname);
      paidNote = fin.ok ? 'ok' : 'failed';
      paidEmail = fin.guestEmail || '';
    } else if (K.cancelSeen('transcript')) {
      history.replaceState({}, '', location.pathname);
    }
  } catch (_e) { paidNote = 'failed'; }

  // Full text for entitled readers (admins, and readers who bought this transcript).
  let full = null;
  try {
    await whenReady();
    const session = window.db ? (await window.db.auth.getSession()).data.session : null;
    // A guest buyer has no session: the purchase-scoped token of THIS transcript opens it.
    const headers = Object.assign({}, window.kiraCheckout.guestHeaders('transcript', slug), session ? { Authorization: 'Bearer ' + session.access_token } : {});
    if (session || headers['X-Guest-Token']) {
      const r = await fetch('/api/transcript-content?slug=' + encodeURIComponent(slug) + '&locale=' + locale, { headers });
      if (r.ok) full = await r.json();
    }
  } catch (_e) { /* the free view still works */ }

  const sections = full ? full.sections : data.sections;
  const sources = full ? full.sources : data.sources;
  const locked = !full && data.lockedTurns > 0;
  const buy = locked && !!(data.purchase && data.purchase.enabled);
  const subOn = locked && !!(data.subscription && data.subscription.enabled);

  // Markers are numbered in order of first use on the page.
  const order = [];
  const note = (t) => { if (!order.includes(t)) order.push(t); };
  data.summary.forEach((s) => [...s.matchAll(TAG)].forEach((m) => note(m[1])));
  sections.forEach((s) => s.turns.forEach((t) => [...t.text.matchAll(TAG)].forEach((m) => note(m[1]))));
  const chips = (text) => esc(text).replace(TAG, (_m, t) => {
    const src = sources[t];
    if (!src) return '';
    return '<a class="tv-chip ' + (t[0] === 'N' ? 'src' : 'fw') + '" href="#ref-' + t + '" title="' + esc(src.claim) + '">' + (order.indexOf(t) + 1) + '</a>';
  });

  const secHtml = sections.map((s, i) => {
    let prevA = false;
    const turns = s.turns.map((t) => {
      if (t.who === 'A' && prevA) return '<p>' + chips(t.text) + '</p>';
      const open = prevA ? '</div>' : '';
      prevA = t.who === 'A';
      return open + (t.who === 'Q'
        ? '<div class="tv-turn q"><div class="tv-who"><span class="tv-av q">KA</span>KIRA Analyst</div><p>' + esc(t.text) + '</p></div>'
        : '<div class="tv-turn a"><div class="tv-who"><span class="tv-av a">EX</span>Expert</div><p>' + chips(t.text) + '</p>');
    }).join('') + (prevA ? '</div>' : '');
    return '<section class="tv-sec" id="s' + (i + 1) + '"><h3><span class="no">' + String(i + 1).padStart(2, '0') + '</span>' + esc(s.title) + '</h3>' + turns + '</section>';
  }).join('');

  // Only while transcripts are free (the API sends it then): reports of the same country and sector.
  const related = data.related ? '<p class="tv-related"><a href="' + esc(data.related.href) + '">' + esc(data.related.label) + '</a></p>' : '';

  const toc = (full ? sections.map((s) => ({ title: s.title, locked: false })) : data.toc).map((t, i) =>
    '<li><a href="#' + (t.locked && !data.sections[i] ? 'tv-locked' : 's' + (i + 1)) + '"' + (t.locked ? ' class="locked"' : '') + '><span>' + esc(t.title) + '</span>' +
    (t.locked ? '<span class="lk">' + ic('lock') + '</span>' : '') + '</a></li>').join('');

  // Which sections are (partly) hidden, e.g. "Sections 02–07".
  const lockedNos = data.toc.map((t, i) => (t.locked ? String(i + 1).padStart(2, '0') : '')).filter(Boolean);
  const lockedLabel = lockedNos.length < 2 ? 'Section ' + (lockedNos[0] || '') : 'Sections ' + lockedNos[0] + '–' + lockedNos[lockedNos.length - 1];
  const wlForm = '<form class="tv-wl" data-slug="' + esc(slug) + '" novalidate>' +
    '<input type="text" name="hp" value="" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px">' +
    '<label class="sr-only" for="tv-wl-email">Email</label><input type="email" id="tv-wl-email" name="email" placeholder="you@company.com" autocomplete="email" required>' +
    '<button class="r-btn r-btn-primary" type="submit">Tell me</button><p class="tv-wl-msg" role="status"></p></form>';

  const lockedHtml = !locked ? '' :
    '<div class="tv-locked" id="tv-locked">' +
      '<div class="tv-ghost" aria-hidden="true">' +
        Array.from({ length: 3 }, () => '<div class="h"></div>' +
          '<div class="gq"><div class="w"></div><div class="l" style="width:72%"></div></div>' +
          '<div class="ga"><div class="w"></div><div class="l"></div><div class="l"></div><div class="l" style="width:88%"></div><div class="l" style="width:61%"></div></div>').join('') +
      '</div>' +
      '<div class="tv-lock"><div class="tv-lock-card">' + ic('lock') +
        (buy
          ? '<h3>Read the full interview</h3>' +
            '<p>You have read the opening ' + (data.totalTurns - data.lockedTurns) + ' of ' + data.totalTurns + ' turns. Buy the full transcript, with every marked source, for $' + data.purchase.price + '. One purchase covers every language it is published in.</p>' +
            window.kiraCheckout.licenceHtml(data.purchase.price, locale) +
            '<button class="r-btn r-btn-primary" id="tv-buy" type="button">Buy full transcript — $' + data.purchase.price + '</button>' +
            '<p class="alt" style="font-size:12px" data-co-t="guestNote" data-co-loc="' + locale + '">' + esc(window.kiraCheckout.t('guestNote', locale)) + '</p>' +
            (window.kiraBuyCopy ? window.kiraBuyCopy.block('transcript', { length_label: data.length_label }) : '') +
            (subOn ? '<button class="r-btn r-btn-outline" id="tv-subscribe" type="button">Or subscribe — $' + data.subscription.price + '/month, every transcript and report included</button>' : '')
          : '<h3>Read the full interview</h3>' +
            '<p>' + esc(lockedLabel) + ' open when transcripts go on sale. Leave your email and we will tell you.</p>' +
            wlForm +
            (subOn ? '<button class="r-btn r-btn-outline" id="tv-subscribe" type="button">Or subscribe — $' + data.subscription.price + '/month</button>' : '')) +
        '<a class="alt" href="/auth.html?next=' + encodeURIComponent(location.pathname) + '&lang=' + locale + '" id="tv-signin">Already have access? Sign in</a>' +
      '</div></div>' +
    '</div>';

  const refs = order.filter((t) => sources[t]).map((t) => {
    const s = sources[t];
    const link = s.url ? ' · <a href="' + esc(s.url) + '" target="_blank" rel="noopener">link</a>' : '';
    return '<li id="ref-' + t + '"><span class="tv-chip static ' + (t[0] === 'N' ? 'src' : 'fw') + '">' + (order.indexOf(t) + 1) + '</span><div><div class="c">' + esc(s.claim) + '</div>' +
      '<div class="m">' + (t[0] === 'N' ? 'Public source' : 'KIRA field interviews') + ' · ' + esc(s.src) + link + '</div></div></li>';
  }).join('');
  const total = data.sourceCounts.public + data.sourceCounts.field;
  const hidden = total - order.filter((t) => sources[t]).length;

  const paidBanner = paidNote === 'ok' && full
    ? '<div class="tv-note" role="status"><b>Purchase complete.</b> The full transcript is unlocked below. ' + (paidEmail ? esc(window.kiraCheckout.t('doneGuest', locale).replace('{email}', paidEmail)) : 'A receipt is on its way to your email.') + '</div>'
    : paidNote ? '<div class="tv-note" role="alert"><b>We could not confirm your payment on this page.</b> If PayPal charged you, email hello@kiraresearch.com with the PayPal receipt and we will unlock it or refund you.</div>' : '';

  root.innerHTML = paidBanner +
    '<div class="tv-wrap">' +
      '<aside class="tv-side">' +
        '<div class="tv-card"><h4>Expert profile</h4><div class="tv-role">' + esc(data.expert_role) + '</div>' +
          '<div class="tv-etype">' + esc(data.expert_type) + ' · profile drawn from KIRA field interviews</div><p class="tv-profile">' + esc(data.expert_profile) + '</p></div>' +
        '<div class="tv-card"><h4>Contents</h4><ol class="tv-toc">' + toc + '</ol></div>' + related +
        '<div class="tv-card"><h4>How to read the markers</h4><div class="tv-legend">' +
          '<div><span class="tv-chip static src">1</span><span>Public source, 2024–2026. Every number comes from one of these (' + data.sourceCounts.public + ' in this transcript).</span></div>' +
          '<div><span class="tv-chip static fw">2</span><span>How the trade works, as practitioners described it in KIRA\'s interviews (' + data.sourceCounts.field + ').</span></div>' +
        '</div></div>' +
      '</aside>' +
      '<div>' +
        '<div class="tv-head"><div class="tv-kicker">' + esc(data.interview_type) + ' · Expert interview</div>' +
          '<h1>' + esc(data.title) + '</h1>' +
          '<dl class="tv-meta"><div><dt>Format</dt><dd>' + esc(data.format) + '</dd></div><div><dt>As of</dt><dd>' + esc(data.as_of) + '</dd></div>' +
            '<div><dt>Market</dt><dd>' + esc(data.market) + '</dd></div><div><dt>Industry</dt><dd>' + esc(data.industryLabel || data.industry) + '</dd></div>' +
            '<div><dt>Length</dt><dd>' + esc(data.length_label || '') + '</dd></div></dl>' +
          (data.companies.length ? '<div class="tv-tags"><span class="tv-tags-label">Sources cited:</span>' + data.companies.map((c) => '<span class="tv-tag">' + esc(c) + '</span>').join('') + '</div>' : '') +
          '<div class="tv-note"><b>' + esc(data.format) + '.</b> ' + esc(data.basis) + '</div>' +
        '</div>' +
        '<div class="tv-block"><h2>Summary</h2><ul class="tv-summary">' + data.summary.map((s) => '<li>' + chips(s) + '</li>').join('') + '</ul></div>' +
        '<div class="tv-block"><h2>Transcript</h2>' + secHtml + related + '</div>' +
        lockedHtml +
        '<div class="tv-block"><h2>Sources and basis</h2><ol class="tv-refs">' + refs + '</ol>' +
          (hidden > 0 ? '<p class="tv-refs-more">' + hidden + ' more sources are cited in the full transcript.</p>' : '') + '</div>' +
        '<div class="tv-block"><h2>About this transcript</h2><p class="tv-about">KIRA modelled interviews are built on our in-depth field interviews and follow the same question structure: business context, who decides, purchase criteria, channel economics, imports, regulation, technology and entry advice. Answers draw only on the sources listed. Channel-practice items reflect what practitioners told our analysts; sourced figures are current to their publication date.</p></div>' +
      '</div>' +
    '</div>';

  const buyBtn = document.getElementById('tv-buy');
  if (buyBtn) {
    const base = data.purchase.price;
    window.kiraCheckout.bindLicence(document, (lic) => { buyBtn.textContent = 'Buy full transcript — $' + window.kiraCheckout.licencePrice(base, lic); });
    buyBtn.addEventListener('click', async () => {
      buyBtn.disabled = true;
      const K = window.kiraCheckout;
      const res = await K.start({ endpoint: '/api/transcript-buy', body: { slug, locale }, item: 'transcript', id: slug, name: data.title || slug });
      if (res.error) { if (res.error !== 'waiver') alert(res.error === 'network' ? K.t('network', locale) : K.t('startFail', locale) + ' (' + res.error + ').'); buyBtn.disabled = false; }
    });
    window.kiraCheckout.focusBuy('tv-buy');   // ?buy=1 from emails
  }

  const subBtn = document.getElementById('tv-subscribe');
  if (subBtn) subBtn.addEventListener('click', async () => {
    subBtn.disabled = true;
    try {
      await whenReady();
      const session = window.db ? (await window.db.auth.getSession()).data.session : null;
      if (!session) {
        try { sessionStorage.setItem('kira_redirect_after_login', location.pathname); } catch (_e) { /* storage blocked */ }
        location.href = '/auth.html?msg=' + encodeURIComponent('Sign in to subscribe');
        return;
      }
      const r = await fetch('/api/subscription?action=create', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token }, body: JSON.stringify({ locale })
      });
      const b = await r.json().catch(() => ({}));
      if (r.status === 409) { location.href = '/' + locale + '/subscription'; return; }
      if (!r.ok || !b.approveUrl) { alert('Could not start the subscription (' + (b.error || r.status) + ').'); subBtn.disabled = false; return; }
      location.href = b.approveUrl;
    } catch (_e) { alert('Network error. Please retry.'); subBtn.disabled = false; }
  });

  // Head tags.
  const desc = data.blurb || '';
  document.title = data.title + ' — Kira Experts — KIRA Research';
  const set = (id, attr, v) => { const el = document.getElementById(id); if (el) el.setAttribute(attr, v); };
  set('meta-description', 'content', desc);
  set('meta-og-title', 'content', data.title);
  set('meta-og-description', 'content', desc);
  set('meta-canonical', 'href', 'https://kiraresearch.com/' + locale + '/experts/transcripts/' + slug);
})();
