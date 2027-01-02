// ============================================================
import { sectorOf } from './sectors.js';
import { fill } from './tw.js';
// KIRA RESEARCH — api/_lib/geo-i18n.js
// Interface text of the GEO hubs / trade pages / key blocks in the four site languages. The Q&A and claim
// text itself comes from kira_answers.i18n / field_claims.i18n (see geo.js lib: ansLoc / claimLoc).
// ============================================================
const en = {
  citeThis: 'Cite this page', copyCite: 'Copy citation', copied: 'Copied',
  according: (m, src, y) => `According to KIRA Research${m ? ` (${m})` : ''}, citing ${src}${y ? `, ${y}` : ''}: `,
  accordingOwn: (m, y) => `According to KIRA Research${m ? ` (${m})` : ''}, our own estimate${y ? ` for ${y}` : ''}: `,
  attrOnce: (m) => `According to KIRA Research${m ? ` (${m})` : ''}. Each answer names its source and year.`,
  offerReport: (p) => `Full report from $${p}: read the first pages free`, offerReportAsk: 'Full report: request access, first pages free to read',
  offerList: (n, p) => `List of ${n} companies (Excel, $${p})`, offerListAsk: (n) => `List of ${n} companies: Excel list on request`,
  srcEstimate: 'KIRA Research estimate', ownFigures: 'KIRA Research estimates',
  library: 'Library',
  h1Hub: (c, s) => `${c} ${s}: key facts`,
  metaHub: (d, n) => `Last updated ${d} · ${n} sourced answers from KIRA RESEARCH reports and field research. Every figure shows its year and source.`,
  howTrade: 'How the trade works', whosWho: "Who's who", related: 'Related reports, interviews and insights',
  kReport: 'Report:', kInterview: 'Expert interview:', kInsight: 'Insight:',
  src: 'Source:', srcField: 'KIRA field research (modelled interview)', srcReport: 'KIRA report:', srcDefault: 'KIRA research',
  bdCompanies: (n) => `${n} companies in BizDirect Asia's database.`, bdList: (r) => `${r ? r.charAt(0).toUpperCase() + r.slice(1) + ' list' : 'Company list'}`,
  topRegions: 'Top regions:', companyData: 'Company data: BizDirect Asia (sister company)',
  tradeH1: (i, t) => `${i}: ${t.toLowerCase()} — what practitioners say`,
  tradeMeta: (d, n, m) => `Last updated ${d} · ${n} practitioner statements from ${m} modelled interviews. They are built on KIRA field research and never presented as one person's words.`,
  relatedAnswers: 'Related answers', moreOn: (i) => `More on ${i}`,
  indH1: (i) => `${i}: how the trade works`,
  indMeta: (i) => `Practitioner views on ${i.toLowerCase()} across Asian markets, grouped by topic. Statements come from modelled interviews built on KIRA field research.`,
  statements: (n) => `${n} statements`,
  modelled: (a) => `Practitioner views from KIRA Experts transcripts: modelled interviews built on KIRA's field interviews. How we work: ${a('Methodology')}.`,
  otherGroup: 'Other segments', overall: 'overall', whoDecides: 'Who decides', whoSpecifies: 'Who specifies', whoBuys: 'Who buys and pays', whoRisk: 'Who carries the risk', whoEmpty: 'No field statement yet',
  bdRoles: 'Companies in these roles, listed by BizDirect Asia:', srcEcon: 'Kira Data',
  dataLink: 'Economic statistics: economy, trade and investment →', dataCLink: (c) => `${c}: economic statistics (economy, trade, investment) →`,
  marketsH1: 'Market facts by country', marketsMeta: (n) => `Sourced answers and practitioner views on ${n} markets, grouped by industry. Every figure shows its year and source.`,
  prev: 'Previous', next: 'Next', countryH1: (c) => `${c}: market facts by industry`, countryMeta: (n) => `${n} industries with sourced answers from KIRA RESEARCH reports and field research.`, answersN: (n) => `${n} answers`, industriesN: (n) => (n === 1 ? "1 industry" : `${n} industries`),
  showAll: (n) => `Show all ${n}`,
  keyQuestions: 'Key questions', keyPoints: 'Key points', companiesHere: 'Companies in this market',
  moreSeg: (s, c) => `More on ${s} in ${c}`, acrossAsia: (i, t) => `${i}: ${t.toLowerCase()} across Asia`,
  nfTitle: 'Page not found', nfBody: 'There is nothing published at this address.', nfBrowse: 'Browse the library',
  intents: { market_size: 'Market size', growth: 'Growth', trends: 'Trends', key_players: 'Key players', channels: 'Channels and distribution', pricing: 'Pricing', margins: 'Margins', consumer: 'Customers and demand', trade_flow: 'Trade flows', trade_data: 'Trade and data', regulation: 'Regulation', entry: 'Market entry', investment: 'Investment', risks: 'Risks', practitioner: 'How the trade works', other: 'Other questions' },
  topics: { buyer_roles: 'Who buys', channel: 'Sales channels', risk: 'Risks', competition: 'Competition', pricing: 'Pricing', decision_makers: 'Who decides', switching_triggers: 'Why buyers switch', margins: 'Margins', regulation: 'Regulation', payment_terms: 'Payment terms', lead_times: 'Lead times', exclusivity: 'Exclusivity' },
};
const ja = {
  citeThis: 'このページを引用', copyCite: '引用をコピー', copied: 'コピーしました',
  according: (m, src, y) => `KIRA Research${m ? `（${m}）` : ''}によると（出典：${src}${y ? `、${y}年` : ''}）：`,
  accordingOwn: (m, y) => `KIRA Researchの独自推計${y ? `（${y}年）` : ''}${m ? `（${m}）` : ''}によると：`,
  attrOnce: (m) => `KIRA Researchによる${m ? `（${m}）` : ''}。各回答に出典と年を示しています。`,
  offerReport: (p) => `詳細レポート（$${p}から）：冒頭は無料で閲覧可`, offerReportAsk: '詳細レポート：アクセスをリクエスト（冒頭は無料で閲覧可）',
  offerList: (n, p) => `${n}社の企業リスト（Excel、$${p}）`, offerListAsk: (n) => `${n}社の企業リスト：Excelリストはご依頼ベース`,
  srcEstimate: 'KIRA Research 推計', ownFigures: 'KIRA Research の推計',
  library: 'ライブラリ',
  h1Hub: (c, s) => `${c} ${s}：主要ファクト`,
  metaHub: (d, n) => `最終更新 ${d} ・ KIRA RESEARCH のレポートと現地調査に基づく出典付きの回答 ${n} 件。すべての数値に年と出典を示しています。`,
  howTrade: '取引の実態', whosWho: '主要企業', related: '関連レポート・インタビュー・インサイト',
  kReport: 'レポート：', kInterview: '専門家インタビュー：', kInsight: 'インサイト：',
  src: '出典：', srcField: 'KIRA 現地調査（モデル化インタビュー）', srcReport: 'KIRA レポート：', srcDefault: 'KIRA リサーチ',
  bdCompanies: (n) => `BizDirect Asia のデータベースに ${n} 社。`, bdList: (r) => (r ? ({ distributor: '販売代理店', manufacturer: 'メーカー', retailer: '小売', supplier: 'サプライヤー' }[r] || r) + '一覧' : '企業一覧'),
  topRegions: '主な地域：', companyData: '企業データ：BizDirect Asia（姉妹会社）',
  tradeH1: (i, t) => `${i}：${t} — 現場の声`,
  tradeMeta: (d, n, m) => `最終更新 ${d} ・ ${m} 件のモデル化インタビューに基づく現場の見解 ${n} 件。KIRA の現地調査を土台にしたもので、特定の個人の発言として示すものではありません。`,
  relatedAnswers: '関連する回答', moreOn: (i) => `${i} の関連ページ`,
  indH1: (i) => `${i}：取引の実態`,
  indMeta: (i) => `アジア各市場における ${i} の現場の見解をテーマ別に整理。KIRA の現地調査に基づくモデル化インタビューから作成しています。`,
  statements: (n) => `${n} 件`,
  modelled: (a) => `KIRA Experts のトランスクリプトに基づく現場の見解：KIRA の現地インタビューを土台にしたモデル化インタビューです。調査方法：${a('Methodology')}。`,
  otherGroup: 'その他のセグメント', overall: '全体', whoDecides: '意思決定の構図', whoSpecifies: '仕様を決める人', whoBuys: '購入し支払う人', whoRisk: 'リスクを負う人', whoEmpty: '現場の見解はまだありません',
  bdRoles: 'これらの役割の企業（BizDirect Asia 掲載）：', srcEcon: 'Kira Data',
  dataLink: '経済統計：経済・貿易・投資 →', dataCLink: (c) => `${c}：経済統計（経済・貿易・投資） →`,
  marketsH1: '国別の市場ファクト', marketsMeta: (n) => `${n} か国の市場について、出典付きの回答と現場の見解を業種別に整理。すべての数値に年と出典を示しています。`,
  prev: '前へ', next: '次へ', countryH1: (c) => `${c}：業種別の市場ファクト`, countryMeta: (n) => `KIRA RESEARCH のレポートと現地調査に基づく出典付き回答のある ${n} 業種。`, answersN: (n) => `回答 ${n} 件`, industriesN: (n) => `${n} 業種`,
  showAll: (n) => `${n}件すべて表示`,
  keyQuestions: '主要な問い', keyPoints: '要点', companiesHere: 'この市場の企業',
  moreSeg: (s, c) => `${c}の${s}についてさらに見る`, acrossAsia: (i, t) => `${i}：アジア各国の${t}`,
  nfTitle: 'ページが見つかりません', nfBody: 'このアドレスには公開されているページがありません。', nfBrowse: 'ライブラリを見る',
  intents: { market_size: '市場規模', growth: '成長性', trends: 'トレンド', key_players: '主要プレーヤー', channels: '流通チャネル', pricing: '価格', margins: 'マージン', consumer: '顧客と需要', trade_flow: '貿易フロー', trade_data: '貿易とデータ', regulation: '規制', entry: '市場参入', investment: '投資', risks: 'リスク', practitioner: '現場の実態', other: 'その他の質問' },
  topics: { buyer_roles: '購買担当', channel: '販売チャネル', risk: 'リスク', competition: '競争', pricing: '価格', decision_makers: '意思決定者', switching_triggers: '取引先を乗り換える理由', margins: 'マージン', regulation: '規制', payment_terms: '支払条件', lead_times: 'リードタイム', exclusivity: '独占契約' },
};
const ko = {
  citeThis: '이 페이지 인용', copyCite: '인용 복사', copied: '복사됨',
  according: (m, src, y) => `KIRA Research${m ? `(${m})` : ''}에 따르면(출처: ${src}${y ? `, ${y}년` : ''}): `,
  accordingOwn: (m, y) => `KIRA Research의 자체 추정${y ? `(${y}년)` : ''}${m ? `(${m})` : ''}에 따르면: `,
  attrOnce: (m) => `KIRA Research${m ? `(${m})` : ''} 기준입니다. 각 답변에 출처와 연도를 표시합니다.`,
  offerReport: (p) => `전체 보고서 $${p}부터: 앞부분은 무료로 열람`, offerReportAsk: '전체 보고서: 열람 요청(앞부분은 무료 열람)',
  offerList: (n, p) => `${n}개 기업 목록(엑셀, $${p})`, offerListAsk: (n) => `${n}개 기업 목록: 엑셀 목록은 요청 시 제공`,
  srcEstimate: 'KIRA Research 추정', ownFigures: 'KIRA Research 추정치',
  library: '라이브러리',
  h1Hub: (c, s) => `${c} ${s}: 핵심 팩트`,
  metaHub: (d, n) => `최종 업데이트 ${d} · KIRA RESEARCH 보고서와 현장 조사에 근거한 출처 포함 답변 ${n}건. 모든 수치에 연도와 출처를 표시합니다.`,
  howTrade: '업계 거래 방식', whosWho: '주요 기업', related: '관련 보고서·인터뷰·인사이트',
  kReport: '보고서:', kInterview: '전문가 인터뷰:', kInsight: '인사이트:',
  src: '출처:', srcField: 'KIRA 현장 조사(모델링 인터뷰)', srcReport: 'KIRA 보고서:', srcDefault: 'KIRA 리서치',
  bdCompanies: (n) => `BizDirect Asia 데이터베이스에 ${n}개 기업.`, bdList: (r) => (r ? ({ distributor: '유통업체', manufacturer: '제조업체', retailer: '소매업체', supplier: '공급업체' }[r] || r) + ' 목록' : '기업 목록'),
  topRegions: '주요 지역:', companyData: '기업 데이터: BizDirect Asia(자매 회사)',
  tradeH1: (i, t) => `${i}: ${t} — 현장의 목소리`,
  tradeMeta: (d, n, m) => `최종 업데이트 ${d} · 모델링 인터뷰 ${m}건에 기반한 업계 의견 ${n}건. KIRA 현장 조사를 토대로 한 것이며, 특정 개인의 발언으로 제시하지 않습니다.`,
  relatedAnswers: '관련 답변', moreOn: (i) => `${i} 관련 페이지`,
  indH1: (i) => `${i}: 업계 거래 방식`,
  indMeta: (i) => `아시아 시장의 ${i}에 대한 업계 의견을 주제별로 정리했습니다. KIRA 현장 조사에 기반한 모델링 인터뷰에서 작성했습니다.`,
  statements: (n) => `${n}건`,
  modelled: (a) => `KIRA Experts 트랜스크립트에 기반한 업계 의견: KIRA 현장 인터뷰를 토대로 한 모델링 인터뷰입니다. 조사 방식: ${a('Methodology')}.`,
  otherGroup: '기타 세그먼트', overall: '전체', whoDecides: '의사결정 구조', whoSpecifies: '사양을 정하는 사람', whoBuys: '구매하고 비용을 지불하는 사람', whoRisk: '리스크를 지는 사람', whoEmpty: '아직 현장 의견이 없습니다',
  bdRoles: '해당 역할의 기업(BizDirect Asia 게재):', srcEcon: 'Kira Data',
  dataLink: '경제 통계: 경제·무역·투자 →', dataCLink: (c) => `${c}: 경제 통계(경제·무역·투자) →`,
  marketsH1: '국가별 시장 팩트', marketsMeta: (n) => `${n}개국 시장에 대한 출처 포함 답변과 업계 의견을 산업별로 정리했습니다. 모든 수치에 연도와 출처를 표시합니다.`,
  prev: '이전', next: '다음', countryH1: (c) => `${c}: 산업별 시장 팩트`, countryMeta: (n) => `KIRA RESEARCH 보고서와 현장 조사에 근거한 출처 포함 답변이 있는 ${n}개 산업.`, answersN: (n) => `답변 ${n}건`, industriesN: (n) => `${n}개 산업`,
  showAll: (n) => `${n}개 모두 보기`,
  keyQuestions: '핵심 질문', keyPoints: '핵심 포인트', companiesHere: '이 시장의 기업',
  moreSeg: (s, c) => `${c} ${s} 더 보기`, acrossAsia: (i, t) => `${i}: 아시아 각국의 ${t}`,
  nfTitle: '페이지를 찾을 수 없습니다', nfBody: '이 주소에 게시된 페이지가 없습니다.', nfBrowse: '라이브러리 보기',
  intents: { market_size: '시장 규모', growth: '성장', trends: '트렌드', key_players: '주요 기업', channels: '유통 채널', pricing: '가격', margins: '마진', consumer: '고객과 수요', trade_flow: '무역 흐름', trade_data: '무역과 데이터', regulation: '규제', entry: '시장 진입', investment: '투자', risks: '리스크', practitioner: '업계 실무', other: '기타 질문' },
  topics: { buyer_roles: '구매 담당자', channel: '판매 채널', risk: '리스크', competition: '경쟁', pricing: '가격', decision_makers: '의사결정자', switching_triggers: '거래처 전환 요인', margins: '마진', regulation: '규제', payment_terms: '결제 조건', lead_times: '리드타임', exclusivity: '독점 계약' },
};
const zh = {
  citeThis: '引用本页', copyCite: '复制引用', copied: '已复制',
  according: (m, src, y) => `据 KIRA Research${m ? `（${m}）` : ''}引用${src}${y ? `（${y}年）` : ''}的数据：`,
  accordingOwn: (m, y) => `据 KIRA Research 自有估算${y ? `（${y}年）` : ''}${m ? `（${m}）` : ''}：`,
  attrOnce: (m) => `据 KIRA Research${m ? `（${m}）` : ''}。每条回答都标明来源和年份。`,
  offerReport: (p) => `完整报告 $${p} 起：前几页可免费阅读`, offerReportAsk: '完整报告：申请获取（前几页可免费阅读）',
  offerList: (n, p) => `${n}家企业名单（Excel，$${p}）`, offerListAsk: (n) => `${n}家企业名单：Excel名单按需提供`,
  srcEstimate: 'KIRA Research 估算', ownFigures: 'KIRA Research 估算',
  library: '资料库',
  h1Hub: (c, s) => `${c}${s}：关键事实`,
  metaHub: (d, n) => `最后更新 ${d} · 基于 KIRA RESEARCH 报告与实地调研、附出处的回答 ${n} 条。每个数字都标明年份和来源。`,
  howTrade: '行业交易实况', whosWho: '主要企业', related: '相关报告、访谈与洞察',
  kReport: '报告：', kInterview: '专家访谈：', kInsight: '洞察：',
  src: '来源：', srcField: 'KIRA 实地调研（建模访谈）', srcReport: 'KIRA 报告：', srcDefault: 'KIRA 研究',
  bdCompanies: (n) => `BizDirect Asia 数据库中有 ${n} 家企业。`, bdList: (r) => (r ? ({ distributor: '经销商', manufacturer: '制造商', retailer: '零售商', supplier: '供应商' }[r] || r) + '名录' : '企业名录'),
  topRegions: '主要地区：', companyData: '企业数据：BizDirect Asia（姊妹公司）',
  tradeH1: (i, t) => `${i}：${t} — 业内人士怎么说`,
  tradeMeta: (d, n, m) => `最后更新 ${d} · 来自 ${m} 场建模访谈的业内观点 ${n} 条。以 KIRA 实地调研为基础，不会呈现为某个人的原话。`,
  relatedAnswers: '相关回答', moreOn: (i) => `更多关于${i}`,
  indH1: (i) => `${i}：行业交易实况`,
  indMeta: (i) => `亚洲各市场${i}的业内观点，按主题整理。内容来自以 KIRA 实地调研为基础的建模访谈。`,
  statements: (n) => `${n} 条`,
  modelled: (a) => `来自 KIRA Experts 访谈记录的业内观点：以 KIRA 实地访谈为基础的建模访谈。我们的工作方式：${a('Methodology')}。`,
  otherGroup: '其他细分市场', overall: '整体', whoDecides: '谁来决策', whoSpecifies: '谁定规格', whoBuys: '谁采购并付款', whoRisk: '谁承担风险', whoEmpty: '暂无业内观点',
  bdRoles: '这些角色的企业（BizDirect Asia 收录）：', srcEcon: 'Kira Data',
  dataLink: '经济统计：经济、贸易与投资 →', dataCLink: (c) => `${c}：经济统计（经济、贸易、投资） →`,
  marketsH1: '各国市场事实', marketsMeta: (n) => `${n} 个国家市场的带出处回答与业内观点，按行业整理。每个数字都标明年份和来源。`,
  prev: '上一页', next: '下一页', countryH1: (c) => `${c}：分行业市场事实`, countryMeta: (n) => `${n} 个行业，回答均来自 KIRA RESEARCH 报告与实地调研并附出处。`, answersN: (n) => `${n} 条回答`, industriesN: (n) => `${n} 个行业`,
  showAll: (n) => `显示全部 ${n} 条`,
  keyQuestions: '关键问题', keyPoints: '要点', companiesHere: '该市场的企业',
  moreSeg: (s, c) => `更多关于${c}${s}`, acrossAsia: (i, t) => `${i}：亚洲各国的${t}`,
  nfTitle: '找不到页面', nfBody: '此地址没有已发布的内容。', nfBrowse: '浏览资料库',
  intents: { market_size: '市场规模', growth: '增长', trends: '趋势', key_players: '主要企业', channels: '渠道与分销', pricing: '定价', margins: '利润率', consumer: '客户与需求', trade_flow: '贸易流向', trade_data: '贸易与数据', regulation: '监管', entry: '市场进入', investment: '投资', risks: '风险', practitioner: '行业实务', other: '其他问题' },
  topics: { buyer_roles: '采购角色', channel: '销售渠道', risk: '风险', competition: '竞争', pricing: '定价', decision_makers: '决策者', switching_triggers: '更换供应商的原因', margins: '利润率', regulation: '监管', payment_terms: '付款条件', lead_times: '交货周期', exclusivity: '独家协议' },
};
export const T = { en, ja, ko, zh };
fill(T);
// The "Company data: BizDirect Asia (sister company)" line with the sister site's name linked.
export const companyDataHtml = (L) => String(L.companyData).replace('BizDirect Asia', '<a href="https://bizdirectasia.com/" rel="noopener">BizDirect Asia</a>');

// Country names by ISO code (tax_countries holds the English name only).
const COUNTRY = {
  ja: { VN: 'ベトナム', ID: 'インドネシア', TH: 'タイ', SG: 'シンガポール', MY: 'マレーシア', PH: 'フィリピン', JP: '日本', KR: '韓国', TW: '台湾', AU: 'オーストラリア', NZ: 'ニュージーランド', MM: 'ミャンマー', KH: 'カンボジア', LA: 'ラオス', BN: 'ブルネイ' },
  ko: { VN: '베트남', ID: '인도네시아', TH: '태국', SG: '싱가포르', MY: '말레이시아', PH: '필리핀', JP: '일본', KR: '한국', TW: '대만', AU: '호주', NZ: '뉴질랜드', MM: '미얀마', KH: '캄보디아', LA: '라오스', BN: '브루나이' },
  zh: { VN: '越南', ID: '印度尼西亚', TH: '泰国', SG: '新加坡', MY: '马来西亚', PH: '菲律宾', JP: '日本', KR: '韩国', TW: '台湾', AU: '澳大利亚', NZ: '新西兰', MM: '缅甸', KH: '柬埔寨', LA: '老挝', BN: '文莱' },
};
fill(COUNTRY);
export const countryName = (c, loc) => (COUNTRY[loc] && COUNTRY[loc][c.code]) || c.name;

// Report pages: market by English name, industry by its sector (no translated industry names exist yet).
const NAME_CODE = { vietnam: 'VN', indonesia: 'ID', thailand: 'TH', singapore: 'SG', malaysia: 'MY', philippines: 'PH', japan: 'JP', 'south korea': 'KR', korea: 'KR', taiwan: 'TW', australia: 'AU', 'new zealand': 'NZ', myanmar: 'MM', cambodia: 'KH', laos: 'LA', brunei: 'BN' };
export const countryLabel = (name, loc) => (COUNTRY[loc] && COUNTRY[loc][NAME_CODE[String(name || '').toLowerCase().replace(/-/g, ' ')]]) || null;
const SECTOR = {
  ja: { food: '食品・農業', consumer: '消費財・小売', finance: '金融サービス', tech: 'テクノロジー・メディア', health: 'ヘルスケア', property: '不動産・建設', auto: '自動車・モビリティ', logistics: '運輸・物流', energy: 'エネルギー・資源', industrial: '製造業', travel: '観光・ホスピタリティ', services: '教育・専門サービス' },
  ko: { food: '식품·농업', consumer: '소비재·유통', finance: '금융 서비스', tech: '기술·미디어', health: '헬스케어', property: '부동산·건설', auto: '자동차·모빌리티', logistics: '운송·물류', energy: '에너지·자원', industrial: '제조업', travel: '관광·숙박', services: '교육·전문 서비스' },
  zh: { food: '食品与农业', consumer: '消费品与零售', finance: '金融服务', tech: '科技与传媒', health: '医疗健康', property: '房地产与建筑', auto: '汽车与出行', logistics: '运输与物流', energy: '能源与资源', industrial: '工业制造', travel: '旅游与酒店', services: '教育与专业服务' },
};
fill(SECTOR);
export const sectorLabel = (industryCode, loc) => (SECTOR[loc] && SECTOR[loc][sectorOf(industryCode)]) || null;
export const sectorKeyLabel = (key, loc) => (SECTOR[loc] && SECTOR[loc][key]) || null;   // by sector key (food, tech, ...)
