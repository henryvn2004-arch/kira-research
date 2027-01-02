// PostgREST answers at most 1,000 rows per request (the project's max-rows), so `limit=20000` alone
// silently returns the first 1,000. pagedAll reads a whole list by paging with limit/offset.
//
//   read(path)  fetches one request and returns its rows as an array
//   path        the query without limit/offset/order (select, filters)
//   order       a UNIQUE ordering, e.g. 'id' or 'confidence.desc,id.asc' (a non-unique order can repeat or skip rows)
//
// Stops at the first short page. `max` is a safety stop, not a cap to rely on.
export async function pagedAll(read, path, { order = 'id', page = 1000, max = 200000 } = {}) {
  const out = [];
  const sep = path.includes('?') ? '&' : '?';
  for (let off = 0; off < max; off += page) {
    const rows = await read(`${path}${sep}order=${order}&limit=${page}&offset=${off}`);
    out.push(...rows);
    if (rows.length < page) break;
  }
  return out;
}

// One condition inside `or=(...)` on a name as written in the data. Quoted, because a comma or bracket in the name would end the
// condition; encoded, because "&" would end the parameter ("Food, beverage & agriculture").
export const orEq = (column, value) => `${column}.eq.${encodeURIComponent('"' + String(value).replace(/[\\"]/g, '\\$&') + '"')}`;
