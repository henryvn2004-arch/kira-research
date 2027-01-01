// Preview paragraphs of a report's hook page (first exhibit page), for build-publish-sql.mjs.
// Three layouts are read, in this order: cards (12.5px boxes), a commentary column (its <p> paragraphs),
// a big number (value + label + context). The commentary and big-number boxes of the "hero" layout carry a
// style attribute (<div class="commentary" style="...">), so the class is matched with optional attributes.
export function hookParagraphs(hook, text, noTags) {
  const cards = [...hook.matchAll(/<div style="font-size:\s*12\.5px[^"]*">([\s\S]*?)<\/div>/g)].map(m => noTags(text(m[1])));
  const commentary = (hook.match(/<div class="commentary"[^>]*>([\s\S]*?)<\/div>/) || [])[1] || '';
  const paras = [...commentary.matchAll(/<p>([\s\S]*?)<\/p>/g)].map(m => noTags(text(m[1])));
  // The big number ends where the exhibit starts (classic layout) or where the commentary starts (hero layout).
  const bn = (hook.match(/<div class="big-number"[^>]*>([\s\S]*?)<\/div>\s*(?=<div class="(?:exhibit|commentary)")/) || [])[1] || '';
  const bnPart = c => noTags(text((bn.match(new RegExp(`<div class="${c}"[^>]*>([\\s\\S]*?)</div>`)) || [])[1] || ''));
  const bnPara = [bnPart('value') && bnPart('label') ? `${bnPart('value')}: ${bnPart('label')}.` : '', bnPart('context')].filter(Boolean).join(' ');
  return (cards.length >= 3 ? cards.slice(1, 3) : cards.length ? cards.slice(0, 2) : paras.length ? paras.slice(0, 2) : [bnPara]).filter(Boolean);
}
