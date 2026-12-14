// KIRA RESEARCH — public/js/admin-ops.js
// Renders /en/admin/ops: Streams (traffic lights), Inventory (tiles), Gaps. Data: GET /api/admin-ops.
(async function () {
while (!window.kiraAuth) await new Promise(r => setTimeout(r, 20));

const user = await window.kiraAuth.getUser();
if (!user) {
  sessionStorage.setItem('kira_redirect_after_login', window.location.pathname);
  window.location.href = '/auth.html';
  throw new Error('halt');
}
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

document.getElementById('admin-me').innerHTML = esc(user.email) + ' · <a href="#" id="signout-link">sign out</a>';
document.getElementById('signout-link').addEventListener('click', async e => {
  e.preventDefault();
  await window.db.auth.signOut();
  window.location.href = '/auth.html';
});

const root = document.getElementById('admin-root');

async function api(path) {
  const session = (await window.db.auth.getSession()).data.session;
  if (!session) throw new Error('no_session');
  const r = await fetch(path, { headers: { Authorization: `Bearer ${session.access_token}` } });
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || String(r.status)); }
  return r.json();
}

const ago = (h) => h == null ? 'never' : h < 1 ? 'under an hour ago' : h < 48 ? Math.round(h) + ' h ago' : Math.round(h / 24) + ' d ago';
const num = (n) => n == null ? 'n/a' : Number(n).toLocaleString('en-US');
const LIGHT = { green: 'Running', amber: 'Slowing', red: 'Silent' };

function streamCard(s) {
  const counts = [];
  if (s.last_24h != null) counts.push(`<span><b>${num(s.last_24h)}</b> last 24 h</span>`);
  if (s.last_7d != null) counts.push(`<span><b>${num(s.last_7d)}</b> last 7 d</span>`);
  if (s.errors) counts.push(`<span style="color:#B42318"><b>${s.errors}</b> in error</span>`);
  return `<div class="op-card"><div class="op-top"><b><i class="op-dot ${s.status}"></i>${esc(s.label)}</b>
    <span class="hl-pill ${s.status === 'green' ? 'ok' : s.status === 'amber' ? 'warn' : 'bad'}" style="font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;background:${s.status === 'green' ? '#E6F4EA' : s.status === 'amber' ? '#FFF4DB' : '#FDE8E6'};color:${s.status === 'green' ? '#067647' : s.status === 'amber' ? '#8A5A00' : '#B42318'}">${LIGHT[s.status]}</span></div>
    <div class="hl-sub">Last activity: ${ago(s.hours_since)}${s.last_at ? ' (' + esc(new Date(s.last_at).toLocaleString()) + ')' : ''} · alert after ${s.limit_hours} h</div>
    ${counts.length ? '<div class="op-stats">' + counts.join('') + '</div>' : ''}
    <div class="hl-sub">${esc(s.note || '')}</div>
    <div class="op-sched">Expected: ${esc(s.schedule)} (Vietnam time)</div></div>`;
}

function tile(n, label, sub) {
  return `<div class="op-tile"><div class="n">${num(n)}</div><div class="l">${esc(label)}</div>${sub ? `<div class="s">${esc(sub)}</div>` : ''}</div>`;
}
const joinCounts = (o) => o ? Object.keys(o).sort().map(k => `${k} ${num(o[k])}`).join(' · ') : '';
const sum = (o) => o ? Object.values(o).reduce((a, b) => a + b, 0) : null;

function inventory(inv) {
  const t = [];
  const r = inv.reports;
  t.push(tile(r.published, 'Reports published', `${num(r.all_4_locales)} with all 4 languages · ${num(r.draft)} draft · ${num(r.retired)} retired`));
  if (inv.queue) t.push(tile(sum(inv.queue), 'Report queue rows', joinCounts(inv.queue)));
  if (inv.topics) t.push(tile(sum(inv.topics), 'Topics', joinCounts(inv.topics)));
  const x = inv.transcripts;
  t.push(tile(x.published, 'Transcripts published', `${num(x.ja_ko_zh_complete)} with JA, KO, ZH · ${num(x.draft)} draft · ${num(x.retired)} retired`));
  if (inv.insights) {
    for (const cat of Object.keys(inv.insights).sort()) {
      const o = inv.insights[cat];
      t.push(tile(sum(o), `Insights: ${cat === 'none' ? 'no category' : cat}`, joinCounts(o)));
    }
  }
  t.push(tile(inv.market_maps.total, 'Market maps', `${num(inv.market_maps.indexable)} indexable`));
  t.push(tile(inv.entities, 'Companies (entities)'));
  if (inv.company_events) t.push(tile(sum(inv.company_events), 'Company moves', joinCounts(inv.company_events)));
  t.push(tile(inv.econ.indicators, 'Econ indicators', `${num(inv.econ.series_estimate)} data rows (estimate)`));
  return '<div class="op-tiles">' + t.join('') + '</div>';
}

function gap(g) {
  const bad = g.count != null && g.count > 0;
  const items = (g.items || []).length ? `<div class="hl-sub">e.g. ${g.items.map(i => esc(i.slug) + ' (' + i.missing.join(', ') + ')').join(' · ')}</div>` : '';
  return `<div class="op-gap"><div><b>${esc(g.label)}</b><div class="hl-sub">${esc(g.note)}</div>${items}</div>
    <div class="c ${g.count == null ? '' : bad ? 'bad' : 'ok'}">${num(g.count)}</div></div>`;
}

function crons(list) {
  if (!list.length) return '<div class="hl-empty">No scheduled job has run yet.</div>';
  return list.map(c => `<div class="op-card"><div class="op-top"><b><i class="op-dot ${c.status}"></i>${esc(c.job)}</b><span class="hl-sub">${ago(c.hours_since)}</span></div>
    ${c.detail ? `<div class="hl-sub">${esc(c.detail)}</div>` : ''}</div>`).join('');
}

async function load() {
  try {
    const d = await api('/api/admin-ops');
    const red = d.streams.filter(s => s.status === 'red').length + d.crons.filter(c => c.status === 'red').length;
    root.innerHTML = `<div class="hl-head"><h1>Operations</h1><span class="hl-sub">${red ? red + ' thing(s) need a look' : 'All streams look fine'} · updated ${esc(new Date(d.generated_at).toLocaleTimeString())} · <a href="#" id="op-reload">refresh</a></span></div>
      <h2 class="hl-sec">Streams<small>is each automated job still producing?</small></h2>
      ${d.streams.map(streamCard).join('')}
      <h2 class="hl-sec">Inventory<small>what KIRA has</small></h2>
      ${inventory(d.inventory)}
      <h2 class="hl-sec">Gaps<small>things to fix</small></h2>
      ${d.gaps.map(gap).join('')}
      <h2 class="hl-sec">Scheduled jobs<small>latest run of each Vercel cron</small></h2>
      ${crons(d.crons)}
      <p class="hl-note">Judged from the data itself. Limits come from Settings (Pipeline watch); the schedules are the times the Routines are set to fire. More detail on <a href="/en/admin/health">Health</a> and <a href="/en/admin/pipeline">Pipeline</a>.</p>`;
    document.getElementById('op-reload').addEventListener('click', e => { e.preventDefault(); root.innerHTML = '<div class="hl-empty">Loading…</div>'; load(); });
  } catch (err) {
    root.innerHTML = `<div class="hl-empty">Could not load: ${esc(err.message)}</div>`;
  }
}
load();

})();
