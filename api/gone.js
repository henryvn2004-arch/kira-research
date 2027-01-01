// ============================================================
// KIRA RESEARCH — api/gone.js
//   GET /api/gone?loc=en   (vercel.json rewrites /<loc>/companies/* and /<loc>/chain/* here)
// 410 Gone + noindex for sections taken off the site (2026-12-17, owner: Paddle review). Links to the library.
// ============================================================
import { LOCALES, esc } from './_lib/ssr.js';
import { fill } from './_lib/tw.js';

const T = {
  en: { lang: 'en', h: 'This page has been removed', p: 'This section is no longer published on KIRA Research.', a: 'Browse the research library' },
  ja: { lang: 'ja', h: 'このページは削除されました', p: 'このセクションはKIRA Researchでの公開を終了しました。', a: 'リサーチライブラリを見る' },
  ko: { lang: 'ko', h: '이 페이지는 삭제되었습니다', p: '이 섹션은 더 이상 KIRA Research에 게시되지 않습니다.', a: '리서치 라이브러리 보기' },
  zh: { lang: 'zh-Hans', h: '此页面已删除', p: 'KIRA Research 已不再发布此栏目。', a: '浏览研究库' },
};
fill(T);

export function gonePage(loc = 'en') {
  const t = T[loc] || T.en, l = T[loc] ? loc : 'en';
  return `<!doctype html><html lang="${t.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(t.h)} | KIRA Research</title><meta name="robots" content="noindex,follow"><link rel="stylesheet" href="/css/kira.css"><style>.mm{max-width:1120px;margin:0 auto;padding:40px 16px}.mm h1{font-size:28px}.mm a{color:var(--primary)}</style></head><body><main class="mm"><h1>${esc(t.h)}</h1><p class="dek">${esc(t.p)} <a href="/${l}/library">${esc(t.a)} →</a></p></main><script src="/js/nav.js" defer></script></body></html>`;
}

export default function handler(req, res) {
  const q = req.query || {};
  const loc = LOCALES.includes(q.loc) ? q.loc : 'en';
  res.setHeader('X-Robots-Tag', 'noindex, follow');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=3600');
  res.status(410).send(gonePage(loc));
}
