// Clean card / summary text before it leaves the server (QC 2026-12-16).
//   cleanLede(s)    drops the report template's kicker label that leaked into the stored lede ("The tension: …",
//                   "The contradiction: …", "The hook has a two-part answer: …"), so cards start on the finding itself.
//   cutWords(s, n)  shortens at a word boundary and ends with "…"; text that was already stored cut mid-word
//                   ("… rather tha") loses the broken word and gets the "…" too.
const LABEL = /^\s*(?:the\s+)?(?:tension|contradiction|answer|short answer|bottom line|so what|hook[^:]{0,40})\s*:\s*/i;
const END = /[.!?…。！？」』）)"”'’%\d]$/;

export function cleanLede(s) {
  if (s == null) return s;
  const t = String(s).replace(LABEL, '');
  return t === String(s) ? t : t.charAt(0).toUpperCase() + t.slice(1);
}

export function cutWords(s, n) {
  if (s == null) return s;
  let t = String(s).replace(/\s+/g, ' ').trim();
  if (n && t.length > n) {
    t = t.slice(0, n);
    const sp = t.lastIndexOf(' ');
    if (sp > n * 0.6) t = t.slice(0, sp);            // whole words (CJK text has no spaces: cut at the limit)
    return t.replace(/[\s,;:、，；：-]+$/, '') + '…';
  }
  if (END.test(t)) return t;
  const sp = t.lastIndexOf(' ');                      // stored already cut mid-word
  if (sp > t.length * 0.6) t = t.slice(0, sp);
  return t.replace(/[\s,;:、，；：-]+$/, '') + '…';
}

export const cardText = (s, n) => (s == null || s === '' ? null : cutWords(cleanLede(s), n));

// A preview with text cut from the finished report (lede or paragraphs).
export const hasPreviewText = (pv) => !!(pv && typeof pv === 'object' && (pv.lede || (Array.isArray(pv.paragraphs) && pv.paragraphs.length)));
