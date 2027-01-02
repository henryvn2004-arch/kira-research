// ============================================================
// KIRA RESEARCH — api/_lib/industry-i18n.js
// JA / KO / ZH names for industry names, keyed by the lowercase English name: published report labels
// (living_reports.industry) below; topic and transcript names in ./industry-i18n-more.js. Display only: slugs, URLs and filter values stay English. A new label without a
// row here falls back to the sector name or English; add it below and to tests/industry-i18n.test.mjs.
// ============================================================
import { MORE } from './industry-i18n-more.js';
import { sectorOfText } from './sectors.js';
import { sectorKeyLabel } from './geo-i18n.js';
import { tw } from './tw.js';

const NAMES = {
  // label: [ja, ko, zh]
  'agriculture & agribusiness': ['農業・アグリビジネス', '농업·농식품 산업', '农业与农业综合企业'],
  'ai services': ['AIサービス', 'AI 서비스', 'AI 服务'],
  'anime ip': ['アニメIP', '애니메이션 IP', '动漫 IP'],
  'apparel': ['アパレル', '의류', '服装'],
  'aquaculture': ['水産養殖', '양식업', '水产养殖'],
  'automotive & mobility': ['自動車・モビリティ', '자동차·모빌리티', '汽车与出行'],
  'automotive parts': ['自動車部品', '자동차 부품', '汽车零部件'],
  'aviation': ['航空', '항공', '航空'],
  'bakery': ['ベーカリー', '베이커리', '烘焙'],
  'banking': ['銀行', '은행', '银行业'],
  'beauty & personal care': ['美容・パーソナルケア', '뷰티·퍼스널케어', '美容与个人护理'],
  'business process outsourcing': ['ビジネス・プロセス・アウトソーシング（BPO）', '업무 프로세스 아웃소싱(BPO)', '业务流程外包（BPO）'],
  'cannabis': ['大麻', '대마', '大麻'],
  'cement': ['セメント', '시멘트', '水泥'],
  'coffee': ['コーヒー', '커피', '咖啡'],
  'cold chain': ['コールドチェーン', '콜드체인', '冷链'],
  'condominium': ['コンドミニアム', '콘도미니엄', '公寓住宅'],
  'construction': ['建設', '건설', '建筑'],
  'coworking': ['コワーキング', '공유오피스', '联合办公'],
  'cross-border payments': ['クロスボーダー決済', '국경 간 결제', '跨境支付'],
  'cybersecurity': ['サイバーセキュリティ', '사이버 보안', '网络安全'],
  'dairy': ['乳製品', '유제품', '乳制品'],
  'data centers & cloud': ['データセンター・クラウド', '데이터센터·클라우드', '数据中心与云服务'],
  'defense': ['防衛', '방위산업', '国防工业'],
  'digital assets': ['デジタル資産', '디지털 자산', '数字资产'],
  'digital banking': ['デジタルバンキング', '디지털 뱅킹', '数字银行'],
  'e-commerce': ['EC（電子商取引）', '이커머스', '电子商务'],
  'edtech': ['エドテック', '에듀테크', '教育科技'],
  'education': ['教育', '교육', '教育'],
  'eldercare': ['高齢者介護', '노인 돌봄', '养老照护'],
  'energy': ['エネルギー', '에너지', '能源'],
  'ev': ['電気自動車（EV）', '전기차(EV)', '电动汽车'],
  'family office': ['ファミリーオフィス', '패밀리오피스', '家族办公室'],
  'fintech & payments': ['フィンテック・決済', '핀테크·결제', '金融科技与支付'],
  'fmcg': ['日用消費財（FMCG）', '일용소비재(FMCG)', '快速消费品'],
  'food & beverage': ['食品・飲料', '식음료', '食品与饮料'],
  'food manufacturing': ['食品製造', '식품 제조', '食品制造'],
  'food service': ['外食', '외식', '餐饮服务'],
  'green finance': ['グリーンファイナンス', '녹색금융', '绿色金融'],
  'halal beauty': ['ハラール美容', '할랄 뷰티', '清真美妆'],
  'halal food': ['ハラール食品', '할랄 식품', '清真食品'],
  'healthcare': ['ヘルスケア', '헬스케어', '医疗健康'],
  'hospitals': ['病院', '병원', '医院'],
  'insurance': ['保険', '보험', '保险'],
  'legal services': ['法務サービス', '법률 서비스', '法律服务'],
  'logistics': ['物流', '물류', '物流'],
  'm&a': ['M&A', 'M&A', '并购'],
  'medical devices': ['医療機器', '의료기기', '医疗器械'],
  'medical tourism': ['医療ツーリズム', '의료관광', '医疗旅游'],
  'mining': ['鉱業', '광업', '采矿业'],
  'mining services': ['鉱業関連サービス', '광업 서비스', '矿业服务'],
  'mobile gaming': ['モバイルゲーム', '모바일 게임', '手机游戏'],
  'nickel-battery': ['ニッケル・電池', '니켈·배터리', '镍与电池'],
  'palm oil': ['パーム油', '팜유', '棕榈油'],
  'petrochemicals': ['石油化学', '석유화학', '石油化工'],
  'pharmaceuticals': ['医薬品', '제약', '医药'],
  'private credit': ['プライベートクレジット', '사모대출', '私募信贷'],
  'private equity': ['プライベートエクイティ', '사모펀드', '私募股权'],
  'property development': ['不動産開発', '부동산 개발', '房地产开发'],
  'quick service restaurants': ['ファストフード', '퀵서비스 레스토랑(QSR)', '快餐'],
  'real estate': ['不動産', '부동산', '房地产'],
  'renewable energy': ['再生可能エネルギー', '재생에너지', '可再生能源'],
  'retail': ['小売', '유통·소매', '零售'],
  'rice': ['コメ', '쌀', '大米'],
  'rubber': ['ゴム', '고무', '橡胶'],
  'saas': ['SaaS', 'SaaS', 'SaaS'],
  'sake': ['日本酒', '사케', '清酒'],
  'semiconductor hbm': ['半導体HBM', '반도체 HBM', '半导体 HBM'],
  'semiconductors': ['半導体', '반도체', '半导体'],
  'shipbuilding': ['造船', '조선', '造船'],
  'snack foods': ['スナック菓子', '스낵 식품', '休闲食品'],
  'software & it services': ['ソフトウェア・ITサービス', '소프트웨어·IT 서비스', '软件与 IT 服务'],
  'solar': ['太陽光発電', '태양광', '太阳能'],
  'streaming': ['動画・音楽配信', '스트리밍', '流媒体'],
  'telemedicine': ['遠隔医療', '원격의료', '远程医疗'],
  'textile': ['繊維', '섬유', '纺织'],
  'tourism & hospitality': ['観光・ホスピタリティ', '관광·숙박', '旅游与酒店'],
  'wealth management': ['ウェルスマネジメント', '자산관리', '财富管理'],
  'wellness': ['ウェルネス', '웰니스', '康养'],
  'wine': ['ワイン', '와인', '葡萄酒'],
};
for (const line of MORE.trim().split('\n')) {
  const [name, ...names] = line.split('|');
  NAMES[name.toLowerCase()] ||= names;
}
const COL = { ja: 0, ko: 1, zh: 2 };

// The translated name, or null (English pages and unknown labels).
export const industryLabel = (name, loc) => {
  if (loc === 'tw') { const zh = industryLabel(name, 'zh'); return zh && tw(zh); }
  return (loc in COL && NAMES[String(name || '').toLowerCase()]?.[COL[loc]]) || null;
};

// For free-text names that grow every day (expert transcripts): the exact name, else its translated sector.
export const industryTextLabel = (name, loc) => industryLabel(name, loc) || sectorKeyLabel(sectorOfText(name), loc);
// Insights write the name as a slug at times ("food-and-beverage", "anime-ip").
export const insightIndustryLabel = (name, loc) => industryLabel(name, loc) || industryTextLabel(String(name || '').replace(/-and-/g, ' & ').replace(/-/g, ' '), loc) || undefined;
