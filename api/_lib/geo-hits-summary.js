// ============================================================
// KIRA RESEARCH — api/_lib/geo-hits-summary.js
// Turns the JSON of the SQL function admin_geo_hits_summary (migration 090) into the shape the GEO page reads:
//   { bots:[{name,kind,total,days:{YYYY-MM-DD:n}}], top_paths:[{path,total}], referrals:[{src,visits}] }
// ============================================================
export function shapeGeoSummary(s) {
  const bots = new Map();
  for (const r of (s && s.bots) || []) {
    const k = `${r.name}|${r.kind}`;
    if (!bots.has(k)) bots.set(k, { name: r.name, kind: r.kind, total: 0, days: {} });
    const b = bots.get(k);
    const n = Number(r.n) || 0;
    b.total += n;
    b.days[r.day] = (b.days[r.day] || 0) + n;
  }
  return {
    bots: [...bots.values()].sort((a, b) => b.total - a.total),
    top_paths: ((s && s.top_paths) || []).map(p => ({ path: p.path, total: Number(p.total) || 0 })),
    referrals: ((s && s.referrals) || []).map(r => ({ src: r.src, visits: Number(r.visits) || 0 }))
  };
}
