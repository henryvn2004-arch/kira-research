#!/usr/bin/env node
// ---------------------------------------------------------------
// scripts/queue.mjs — report production queue CLI (Postgres, replaces data/report_queue.csv)
//
// The batch runner (prompts/batch_runner.md) and the admin Pipeline page share ONE queue:
// Supabase tables `report_queue` + `report_queue_events` (migration 031).
//
//   queue.mjs recover                        revert stale *_in_progress claims          → recovered=<N>
//   queue.mjs sync-topics                    approved topics → pending rows; priority = requested band (readers who asked by
//                                            email, first asked first, api/_lib/queue-band.js), else demand, then planner score;
//                                            pending rows refreshed, rows of merged topics parked → added=<N>
//   queue.mjs next [--model <m>] [--id <id>] pick the most-advanced row and CLAIM it    → one JSON line, or "none"
//                                            (--id: only that row, to chain its next stage in the same fire)
//   queue.mjs advance <id> <status> [--paths "a|b"] [--model <m>] [--cost <usd>]   stage succeeded
//   queue.mjs fail <id> "<message>" [--paths "a|b"] [--model <m>]                  stage failed → status=error
//   queue.mjs import <csv>                   one-off: load the old CSV (upsert, idempotent)
//
// Claiming is compare-and-swap (PATCH ... WHERE status = <picked status>), so two overlapping
// fires can never claim the same row. Needs SUPABASE_URL + SUPABASE_SERVICE_KEY.
// ---------------------------------------------------------------
import fs from 'fs';
import { getConfig } from '../../../api/_lib/config.js';
import { requestedPriority } from '../../../api/_lib/queue-band.js';   // owner settings (/en/admin/config); defaults apply if unreachable

const URL = (process.env.SUPABASE_URL || process.env.KIRA_SUPABASE_URL);
const KEY = (process.env.SUPABASE_SERVICE_KEY || process.env.KIRA_SUPABASE_SERVICE_KEY);
// stuck-claim threshold: owner setting pipeline.stale_minutes (default 150, above the 90-min EN cap)
const LANGS = process.env.QUEUE_TARGET_LANGUAGES || 'en,ja,ko,zh';

// picked status → [claim status, stage]; order = pick priority (most advanced first, backfill last)
// 2026-12-14: JA, KO and ZH translate in parallel in ONE stage `tr` (claim status `tr_in_progress`). en_done is its normal
// entry; ja_done / ko_done only exist for rows that were in flight under the old sequential flow and now go through `tr` too
// (the stage skips every language whose file already exists and passes the gates). The old *_in_progress statuses are no
// longer claimed, but stale ones from before the change are still recovered (PRIOR).
const ROUTE = [
  ['ko_done',     'tr_in_progress', 'tr'],
  ['ja_done',     'tr_in_progress', 'tr'],
  ['en_done',     'tr_in_progress', 'tr'],
  ['pending',     'en_in_progress', 'en'],
  ['zh_backfill', 'zh_in_progress', 'zh_backfill'],
];
const PRIOR = { en_in_progress: 'pending', tr_in_progress: 'en_done', ja_in_progress: 'en_done', ko_in_progress: 'ja_done', zh_in_progress: 'ko_done' };
const STAGE_OF = { en_in_progress: 'en', tr_in_progress: 'tr', ja_in_progress: 'ja', ko_in_progress: 'ko', zh_in_progress: 'zh' };

if (!URL || !KEY) { console.error('queue: SUPABASE_URL / SUPABASE_SERVICE_KEY missing'); process.exit(2); }

async function sb(path, method = 'GET', body, prefer) {
  const r = await fetch(`${URL}/rest/v1/${path}`, {
    method,
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
const enc = encodeURIComponent;
const nowIso = () => new Date().toISOString();
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const event = (e) => sb('report_queue_events', 'POST', e).catch(err => console.error(`queue: event log failed (${err.message})`));
const secondsSince = (iso) => (iso ? Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000)) : null);

async function recover() {
  const STALE_MIN = await getConfig('pipeline.stale_minutes');
  const cutoff = new Date(Date.now() - STALE_MIN * 60000).toISOString();
  const rows = await sb(`report_queue?status=in.(en_in_progress,tr_in_progress,ja_in_progress,ko_in_progress,zh_in_progress)&or=(claimed_at.is.null,claimed_at.lt.${cutoff})&select=*`);
  let n = 0;
  for (const r of rows) {
    const strike2 = /auto-recovered/.test(r.error_log || '');
    const backfill = r.status === 'zh_in_progress' && (/\bzh-backfill\b/.test(r.error_log || '') || (r.output_paths || '').trim() !== '');
    const to = strike2 ? 'error' : (backfill ? 'zh_backfill' : PRIOR[r.status]);
    const note = strike2
      ? `second-strike auto-recover skipped ${nowIso()}: ${r.status} re-stale; manual review`
      : `auto-recovered ${nowIso()}: ${r.status} stale > ${STALE_MIN}min`;
    const upd = await sb(`report_queue?id=eq.${enc(r.id)}&status=eq.${r.status}`, 'PATCH',
      { status: to, claimed_at: null, error_log: (r.error_log ? r.error_log + ' · ' : '') + note, updated_at: nowIso() }, 'return=representation');
    if (upd.length) { n++; await event({ queue_id: r.id, stage: 'recover', outcome: 'recovered', from_status: r.status, to_status: to, note }); }
  }
  console.log(`recovered=${n}`);
}

async function syncTopics() {
  const approved = await sb('topics?status=eq.approved&select=id,slug,country_code,industry_id,year,title,priority_score&order=decided_at.asc&limit=1000');
  const industries = await sb('tax_industries?select=id,name,parent_id&limit=5000');
  const demand = new Map();
  const firstAsked = new Map();     // slug -> when a reader first asked for it by email
  try {
    const reqs = await sb('topic_requests?select=created_at,topic:topics(slug)&topic_id=not.is.null&limit=10000');
    for (const r of reqs) {
      const sl = r.topic && r.topic.slug;
      if (sl && (!firstAsked.has(sl) || r.created_at < firstAsked.get(sl))) firstAsked.set(sl, r.created_at);
    }
    const wReq = await getConfig('topics.demand_weight_request'), wSearch = await getConfig('topics.demand_weight_search');
    for (const r of reqs) if (r.topic && r.topic.slug) demand.set(r.topic.slug, (demand.get(r.topic.slug) || 0) + wReq);
    const searched = await sb('topics?select=slug,search_count&search_count=gt.0&limit=10000');
    for (const t of searched) demand.set(t.slug, (demand.get(t.slug) || 0) + t.search_count * wSearch);
  } catch (e) { console.error(`queue: demand unavailable (${e.message})`); }
  // The report-name vocabulary knows level-1 industries only: a level-2 segment is written under its parent.
  const indById = new Map(industries.map(i => [i.id, i]));
  const indName = new Map(industries.map(i => [i.id, (indById.get(i.parent_id) || i).name]));
  // Priority: a topic a reader asked for by email goes to the requested band (first asked, first made, so the
  // date promised to each reader holds); everything else = search demand first, then the planner's priority_score.
  const score = new Map(approved.map(t => [t.slug, t.priority_score || 0]));
  const prio = (slug) => firstAsked.has(slug)
    ? requestedPriority(firstAsked.get(slug))
    : Math.round((demand.get(slug) || 0) * 100) + (score.get(slug) || 0);
  const existing = new Set((await sb('report_queue?select=id&limit=100000')).map(r => r.id));
  const fresh = approved.filter(t => !existing.has(t.slug)).map(t => ({
    id: t.slug, topic: t.title, country: t.country_code, industry: indName.get(t.industry_id) || '', year: t.year,
    target_languages: LANGS, status: 'pending', priority: prio(t.slug)
  }));
  if (fresh.length) await sb('report_queue', 'POST', fresh, 'resolution=ignore-duplicates');
  // Pending rows: refresh title + industry when the topic was edited after queueing, park rows of topics
  // merged into a broader one (status rejected + signals.merged_into), and raise priority to current
  // demand (admin-set higher values are kept). Claimed or finished rows are never touched.
  let bumped = 0, refreshed = 0, parked = 0;
  const pending = await sb('report_queue?status=eq.pending&select=id,topic,industry,priority,error_log&limit=100000');
  const live = new Map((await sb('topics?status=in.(approved,queued)&select=slug,title,industry_id,priority_score&limit=10000'))
    .map(t => [t.slug, t]));
  const merged = new Map((await sb('topics?status=eq.rejected&signals->>merged_into=not.is.null&select=slug,signals&limit=10000'))
    .map(t => [t.slug, t.signals.merged_into]));
  for (const r of pending) {
    if (merged.has(r.id)) {
      await sb(`report_queue?id=eq.${enc(r.id)}&status=eq.pending`, 'PATCH',
        { status: 'hold', error_log: (r.error_log ? r.error_log + ' · ' : '') + `merged into ${merged.get(r.id)}`, updated_at: nowIso() });
      parked++; continue;
    }
    const t = live.get(r.id);
    const patch = {};
    if (t) {
      const ind = indName.get(t.industry_id) || '';
      if (t.title && t.title !== r.topic) patch.topic = t.title;
      if (ind && ind !== r.industry) patch.industry = ind;
      score.set(r.id, t.priority_score || 0);
    }
    const d = prio(r.id);
    if (d > r.priority) { patch.priority = d; bumped++; }
    if (patch.topic || patch.industry) refreshed++;
    if (Object.keys(patch).length) await sb(`report_queue?id=eq.${enc(r.id)}`, 'PATCH', { ...patch, updated_at: nowIso() });
  }
  const now = nowIso();
  for (const t of approved) await sb(`topics?id=eq.${t.id}&status=eq.approved`, 'PATCH', { status: 'queued', queued_at: now });
  if (parked || refreshed) console.error(`queue: parked=${parked} refreshed=${refreshed}`);
  console.log(`added=${fresh.length + bumped}`);
}

async function next() {
  const model = arg('--model') || null;
  const only = arg('--id') ? `&id=eq.${enc(arg('--id'))}` : '';
  for (const [picked, claim, stage] of ROUTE) {
    const rows = await sb(`report_queue?status=eq.${picked}${only}&order=priority.desc,position.asc&limit=1&select=*`);
    if (!rows.length) continue;
    const r = rows[0];
    let log = r.error_log || '';
    if (picked === 'zh_backfill' && !/\bzh-backfill\b/.test(log)) log = (log ? log + ' · ' : '') + 'zh-backfill';
    const got = await sb(`report_queue?id=eq.${enc(r.id)}&status=eq.${picked}`, 'PATCH',
      { status: claim, claimed_at: nowIso(), error_log: log, attempts: r.attempts + 1, updated_at: nowIso() }, 'return=representation');
    if (!got.length) continue;               // lost the race: try the next candidate
    await event({ queue_id: r.id, stage, outcome: 'claimed', from_status: picked, to_status: claim, model });
    console.log(JSON.stringify({ id: r.id, topic: r.topic, country: r.country, industry: r.industry, year: r.year,
      target_languages: r.target_languages, stage, picked_status: picked, claim_status: claim,
      output_paths: r.output_paths, error_log: log, has_zh: r.target_languages.split(',').map(s => s.trim()).includes('zh') }));
    return;
  }
  console.log('none');
}

async function finish(id, status, note, outcome) {
  const [r] = await sb(`report_queue?id=eq.${enc(id)}&select=*`);
  if (!r) { console.error(`queue: unknown id ${id}`); process.exit(2); }
  const paths = arg('--paths');
  const patch = { status, claimed_at: null, updated_at: nowIso() };
  if (paths !== undefined) patch.output_paths = paths;
  if (status === 'done') { patch.date_completed = nowIso().slice(0, 10); patch.error_log = ''; }
  if (status === 'error') { patch.date_completed = nowIso().slice(0, 10); patch.error_log = (/\bzh-backfill\b/.test(r.error_log || '') ? 'zh-backfill · ' : '') + note; }
  await sb(`report_queue?id=eq.${enc(id)}`, 'PATCH', patch);
  const cost = arg('--cost');
  await event({ queue_id: id, stage: STAGE_OF[r.status] || (/zh-backfill/.test(r.error_log || '') ? 'zh_backfill' : 'admin'), outcome,
    from_status: r.status, to_status: status, model: arg('--model') || null,
    duration_s: secondsSince(r.claimed_at), cost_usd: cost ? Number(cost) : null, note: outcome === 'error' ? note : null });
  console.log(`ok id=${id} status=${status}`);
}

function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.length > 1);
}

async function importCsv(file) {
  const [h, ...body] = parseCsv(fs.readFileSync(file, 'utf8'));
  const out = body.map(f => {
    const o = Object.fromEntries(h.map((k, i) => [k, f[i] || '']));
    return {
      id: o.id, topic: o.topic, country: o.country || null, industry: o.industry || null, year: o.year ? Number(o.year) : null,
      target_languages: o.target_languages || 'en,ja,ko', status: o.status || 'pending', output_paths: o.output_paths,
      date_added: o.date_added || nowIso().slice(0, 10), date_completed: o.date_completed || null,
      error_log: o.error_log, claimed_at: o.claimed_at || null
    };
  });
  for (let i = 0; i < out.length; i += 100) await sb('report_queue?on_conflict=id', 'POST', out.slice(i, i + 100), 'resolution=merge-duplicates');
  console.log(`imported=${out.length}`);
}

const [cmd, a1, a2] = process.argv.slice(2);
try {
  if (cmd === 'recover') await recover();
  else if (cmd === 'sync-topics') await syncTopics();
  else if (cmd === 'next') await next();
  else if (cmd === 'advance' && a1 && a2) await finish(a1, a2, '', 'ok');
  else if (cmd === 'fail' && a1 && a2) await finish(a1, 'error', a2, 'error');
  else if (cmd === 'import' && a1) await importCsv(a1);
  else { console.error('usage: queue.mjs recover | sync-topics | next | advance <id> <status> | fail <id> <msg> | import <csv>'); process.exit(2); }
} catch (e) {
  console.error(`queue: ${e.message}`);
  process.exit(1);
}
