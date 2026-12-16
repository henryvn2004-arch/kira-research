// ============================================================
// KIRA RESEARCH — api/admin-ops.js
// One-screen "operations" answer for the owner: what inventory KIRA has, whether each automated
// production stream (cloud Routines, crons) is alive, and what gaps exist (missing images, locales).
//
//   GET /api/admin-ops → { generated_at, streams, crons, inventory, gaps, schedules }
//
// Reads only: count queries (HEAD + Prefer: count=exact) and a few one-row "newest" lookups, plus a few
// narrow single-column reads for small tables. Streams are judged from the data (like cron-pipeline-watch).
// Auth: Bearer <supabase-jwt>, email in ADMIN_EMAILS (same as api/admin-health.js).
// ============================================================

import { getConfig } from './_lib/config.js';

const SUPABASE_URL         = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;
const ADMIN_EMAILS         = (process.env.ADMIN_EMAILS || '')
  .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

const HEADERS = { apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_KEY}` };

// Expected schedules, Vietnam time (static text).
export const SCHEDULES = {
  reports:  'Daily 08:53, 10:53, 12:53 (3 fires)',
  experts:  'Daily 20:25',
  insights: 'Daily 16:17',
  planned:  'Daily 14:37',
  moves:    'Daily 09:47',
  planner:  'Mondays 07:52'
};

async function sb(path) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: HEADERS });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  return r.json();
}

// Every row of a list read. PostgREST caps one response at 1,000 rows (the project's max-rows), so a
// `limit=20000` alone silently returns the first 1,000; page with offset until a short page comes back.
async function sbAll(path) {
  const PAGE = 1000, out = [];
  for (let off = 0; off < 50000; off += PAGE) {
    const rows = await sb(`${path}&limit=${PAGE}&offset=${off}&order=id`);
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

// Row count without reading rows. null when the table or column is not there.
export async function count(path, mode = 'exact') {
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { method: 'HEAD', headers: { ...HEADERS, Prefer: `count=${mode}` } });
    if (!r.ok) return null;
    const m = (r.headers.get('content-range') || '').match(/\/(\d+)$/);
    return m ? Number(m[1]) : null;
  } catch (_) { return null; }
}

const safe = (p) => p.catch(() => null);

async function verifyBearer(req) {
  const m = (req.headers['authorization'] || '').match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${m[1]}` } });
    if (!r.ok) return null;
    const u = await r.json();
    return u && u.email ? { id: u.id, email: u.email.toLowerCase() } : null;
  } catch (_) { return null; }
}

// green: within the limit's 75 %; amber: within the limit; red: beyond it or never.
export function trafficLight(hours, limit) {
  if (hours == null) return 'red';
  if (hours > limit) return 'red';
  if (hours > limit * 0.75) return 'amber';
  return 'green';
}

export const hoursSince = (iso) => (iso ? Math.round((Date.now() - Date.parse(iso)) / 36e5 * 10) / 10 : null);

export function tally(rows, key) {
  const out = {};
  for (const r of rows || []) { const k = r[key] == null ? 'none' : r[key]; out[k] = (out[k] || 0) + 1; }
  return out;
}

// Reports (or transcripts) that have each of `locales` published in the translations table.
export function localeCoverage(baseIds, trRows, locales) {
  const byId = new Map();
  for (const t of trRows || []) {
    if (!byId.has(t.id)) byId.set(t.id, new Set());
    byId.get(t.id).add(t.locale);
  }
  let complete = 0; const missing = [];
  for (const b of baseIds) {
    const have = byId.get(b.id) || new Set();
    const lack = locales.filter(l => !have.has(l));
    if (!lack.length) complete++; else missing.push({ slug: b.slug, missing: lack });
  }
  return { complete, incomplete: missing.length, missing: missing.slice(0, 10) };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'GET')     { res.status(405).json({ error: 'method_not_allowed' }); return; }

  const user = await verifyBearer(req);
  if (!user)                              { res.status(401).json({ error: 'unauthenticated' }); return; }
  if (ADMIN_EMAILS.length === 0)          { res.status(500).json({ error: 'admin_not_configured' }); return; }
  if (!ADMIN_EMAILS.includes(user.email)) { res.status(403).json({ error: 'not_admin' }); return; }

  try {
    const now = Date.now();
    const d1 = encodeURIComponent(new Date(now - 864e5).toISOString());
    const d7 = encodeURIComponent(new Date(now - 7 * 864e5).toISOString());
    const [rLim, eLim, iLim] = await Promise.all([
      getConfig('watch.reports_idle_hours'), getConfig('watch.experts_idle_hours'), getConfig('watch.insights_idle_hours')
    ]);

    const [
      repEv, repPub, repPub1, repPub7, queueRows, expNewest, exp1, exp7, insNewest, ins1, ins7,
      movesRev, plannedNewest, runs, repBase, repTr, trBase, trTr, topicRows, insRows, eventRows,
      mapsTotal, mapsIdx, entities, indicators, series,
      repNoCover, trNoThumb, insNoCoverComm, insNoCoverOther
    ] = await Promise.all([
      safe(sb('report_queue_events?select=at,stage,outcome&stage=neq.admin&order=at.desc&limit=1')),
      count('living_reports?status=eq.published'),
      count(`living_reports?status=eq.published&published_at=gte.${d1}`),
      count(`living_reports?status=eq.published&published_at=gte.${d7}`),
      safe(sbAll('report_queue?select=status')),
      safe(sb('expert_transcripts?select=created_at&order=created_at.desc&limit=1')),
      count(`expert_transcripts?created_at=gte.${d1}`),
      count(`expert_transcripts?created_at=gte.${d7}`),
      safe(sb('insights?select=created_at&category=eq.commentary&order=created_at.desc&limit=1')),
      count(`insights?category=eq.commentary&created_at=gte.${d1}`),
      count(`insights?category=eq.commentary&created_at=gte.${d7}`),
      safe(sb('company_events?select=reviewed_at&reviewed_by=eq.routine&order=reviewed_at.desc.nullslast&limit=1')),
      safe(sb('topics?select=signals&signals->planned->>planned_at=not.is.null&order=signals->planned->>planned_at.desc&limit=1')),
      safe(sb('job_runs?select=job,ok,detail,at&order=at.desc&limit=400')),
      safe(sbAll('living_reports?select=id,slug&status=eq.published')),
      safe(sbAll('report_translations?select=id:report_id,locale&status=eq.published')),
      safe(sbAll('expert_transcripts?select=id,slug&status=eq.published')),
      safe(sbAll('expert_transcript_translations?select=id:transcript_id,locale&status=eq.published')),
      safe(sbAll('topics?select=status')),
      safe(sbAll('insights?select=status,category')),
      safe(sbAll('company_events?select=status')),
      count('market_maps'),
      count('market_maps?indexable=eq.true'),
      count('entities'),
      count('econ_indicators'),
      count('econ_series', 'estimated'),
      count('living_reports?status=eq.published&cover_url=is.null'),
      count('expert_transcripts?status=eq.published&thumb_url=is.null'),
      count('insights?status=eq.published&category=eq.commentary&cover_url=is.null'),
      count('insights?status=eq.published&category=neq.commentary&cover_url=is.null')
    ]);

    // ---- streams ----
    const lastRun = (job) => (runs || []).find(r => r.job === job) || null;
    const queueTally = tally(queueRows, 'status');
    const reportsLast = repEv && repEv[0] ? repEv[0].at : null;
    const planned = plannedNewest && plannedNewest[0] && plannedNewest[0].signals && plannedNewest[0].signals.planned
      ? plannedNewest[0].signals.planned.planned_at : null;
    const movesLast = movesRev && movesRev[0] ? movesRev[0].reviewed_at : null;
    const plannerRun = lastRun('topic-planner');

    const mk = (key, label, last, limit, counts, extra = {}) => {
      const hours = hoursSince(last);
      return { key, label, schedule: SCHEDULES[key], last_at: last || null, hours_since: hours, limit_hours: limit,
        status: trafficLight(hours, limit), ...counts, ...extra };
    };
    const streams = [
      mk('reports', 'Report Generator', reportsLast, rLim,
        { last_24h: repPub1, last_7d: repPub7, note: `published in the last 24 h / 7 d; ${queueTally.error || 0} queue row(s) in error` },
        { errors: queueTally.error || 0 }),
      mk('experts', 'Experts builder', expNewest && expNewest[0] && expNewest[0].created_at, eLim,
        { last_24h: exp1, last_7d: exp7, note: 'transcripts created' }),
      mk('insights', 'Insight builder (commentary)', insNewest && insNewest[0] && insNewest[0].created_at, iLim,
        { last_24h: ins1, last_7d: ins7, note: 'commentary columns created' }),
      mk('planned', 'Planned contents', planned ? planned + 'T12:00:00Z' : null, 60,
        { note: planned ? `newest planned_at ${planned} (date only)` : 'no planned contents found' }),
      mk('moves', 'Moves review', movesLast, 60, { note: 'newest company move reviewed by the Routine' }),
      (() => {
        const hours = plannerRun ? hoursSince(plannerRun.at) : null;
        const st = !plannerRun ? 'red' : !plannerRun.ok ? 'red' : trafficLight(hours, 192);
        return { key: 'planner', label: 'Weekly topic planner', schedule: SCHEDULES.planner, last_at: plannerRun ? plannerRun.at : null,
          hours_since: hours, limit_hours: 192, status: st, note: plannerRun ? (plannerRun.ok ? 'last run ok' : 'last run failed: ' + (plannerRun.detail || '')) : 'no run recorded (job_runs)' };
      })()
    ];

    // ---- crons: latest job_runs row per job ----
    const seen = new Set(); const crons = [];
    for (const r of runs || []) {
      if (seen.has(r.job)) continue; seen.add(r.job);
      const weekly = /^(econ-refresh(?!-daily)|geo-econ|topic-planner)/.test(r.job);
      const limit = weekly ? 192 : 50;
      const hours = hoursSince(r.at);
      crons.push({ job: r.job, ok: r.ok, last_at: r.at, hours_since: hours, detail: r.detail,
        status: !r.ok ? 'red' : trafficLight(hours, limit) });
    }
    crons.sort((a, b) => ({ red: 0, amber: 1, green: 2 }[a.status] - { red: 0, amber: 1, green: 2 }[b.status]) || a.job.localeCompare(b.job));

    // ---- inventory ----
    const repCov = repBase && repTr ? localeCoverage(repBase, repTr, ['en', 'ja', 'ko', 'zh']) : null;
    const trCov = trBase && trTr ? localeCoverage(trBase, trTr, ['ja', 'ko', 'zh']) : null;
    const insByCat = {};
    for (const r of insRows || []) {
      const k = `${r.category || 'none'}`; insByCat[k] = insByCat[k] || {};
      insByCat[k][r.status] = (insByCat[k][r.status] || 0) + 1;
    }
    const [repDraft, repRetired, trPub, trDraft, trRetired] = await Promise.all([
      count('living_reports?status=eq.draft'), count('living_reports?status=eq.retired'),
      count('expert_transcripts?status=eq.published'), count('expert_transcripts?status=eq.draft'), count('expert_transcripts?status=eq.retired')
    ]);
    const inventory = {
      reports: { published: repPub, draft: repDraft, retired: repRetired, all_4_locales: repCov ? repCov.complete : null },
      queue: queueRows ? queueTally : null,
      topics: topicRows ? tally(topicRows, 'status') : null,
      transcripts: { published: trPub, draft: trDraft, retired: trRetired, ja_ko_zh_complete: trCov ? trCov.complete : null },
      insights: insRows ? insByCat : null,
      market_maps: { total: mapsTotal, indexable: mapsIdx },
      entities,
      company_events: eventRows ? tally(eventRows, 'status') : null,
      econ: { indicators, series_estimate: series }
    };

    // ---- gaps ----
    const gaps = [
      { key: 'report_cover', label: 'Published reports without a cover image', count: repNoCover, note: 'Cover generation (OPENAI_API_KEY on the Routine) or upload-cover.mjs did not run.' },
      { key: 'transcript_thumb', label: 'Published transcripts without a thumbnail', count: trNoThumb, note: 'The listing falls back to an initials tile.' },
      { key: 'insight_cover_commentary', label: 'Published commentary insights without a cover', count: insNoCoverComm, note: 'Commentary columns need a cover for cards and sharing.' },
      { key: 'insight_cover_other', label: 'Other published insights without a cover', count: insNoCoverOther, note: 'Report-page insights; backfill-covers.mjs fills these.' },
      { key: 'report_locale', label: 'Published reports missing a language', count: repCov ? repCov.incomplete : null, note: 'Needs all of EN, JA, KO, ZH published.', items: repCov ? repCov.missing : [] },
      { key: 'transcript_locale', label: 'Published transcripts missing JA, KO or ZH', count: trCov ? trCov.incomplete : null, note: 'Translations are written after the English text.', items: trCov ? trCov.missing : [] }
    ];

    res.status(200).json({ generated_at: new Date().toISOString(), streams, crons, inventory, gaps, schedules: SCHEDULES });
  } catch (err) {
    console.error('[admin-ops] error:', err.message);
    res.status(500).json({ error: 'server_error' });
  }
}
