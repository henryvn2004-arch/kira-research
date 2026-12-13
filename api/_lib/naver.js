// ============================================================
// KIRA RESEARCH — api/_lib/naver.js
// Naver Search Advisor ownership tag. Naver reads the RAW HTML of the home page, so the tags are added on the server
// (api/home.js) from env NAVER_SITE_VERIFICATION. The codes are never committed. No env or a malformed value: no tag.
// The env may hold several codes separated by commas or spaces (one per Naver account or registered site): each gets its
// own <meta>, so a second registration does not take the first one's tag away.
// ============================================================
const TOKEN_RE = /^[A-Za-z0-9_-]{8,128}$/;

export const naverTokens = (env = process.env) => {
  const parts = String(env.NAVER_SITE_VERIFICATION || '').split(/[\s,]+/).filter(Boolean);
  return [...new Set(parts.filter(t => TOKEN_RE.test(t)))].slice(0, 5);
};

export function injectNaver(html, tokens) {
  const list = (Array.isArray(tokens) ? tokens : [tokens]).filter(t => t && TOKEN_RE.test(t));
  if (!list.length || !html || html.includes('naver-site-verification')) return html;
  const tags = list.map(t => `  <meta name="naver-site-verification" content="${t}" />\n`).join('');
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${tags}</head>`) : html;
}

// First valid code only (kept for callers and tests written for a single code).
export const naverToken = (env = process.env) => naverTokens(env)[0] || '';
