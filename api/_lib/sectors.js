// Library sector groups: the ~30 report industry codes (living_reports.industry_code,
// docs/naming_convention.md) folded into 12 groups for the library filter.
// Labels per locale live in public/js/research-i18n.js (sector_<key>).
export const SECTORS = {
  food:       ['FNB', 'AGR', 'FSV'],               // food, beverage & agriculture
  consumer:   ['RTL', 'CPG', 'ECM', 'BTY'],        // consumer & retail
  finance:    ['FIN', 'BNK', 'INS', 'WLT', 'CAP'], // financial services
  tech:       ['SFT', 'DCT', 'SEM', 'MED'],        // technology, media & telecom
  health:     ['HLT', 'MDV', 'PHA', 'CAR'],        // healthcare & life sciences
  property:   ['RES', 'CON'],                      // real estate & construction
  auto:       ['AUT'],                             // automotive & mobility
  logistics:  ['LOG', 'AVI'],                      // transport & logistics
  energy:     ['ENR', 'MIN', 'CHM'],               // energy & resources
  industrial: ['MFG'],                             // industrials & manufacturing
  travel:     ['TRV'],                             // tourism & hospitality
  services:   ['EDU', 'PRO']                       // education & professional services
};

const BY_CODE = Object.fromEntries(Object.entries(SECTORS).flatMap(([k, codes]) => codes.map(c => [c, k])));

export function sectorOf(industryCode) {
  return BY_CODE[String(industryCode || '').toUpperCase()] || null;
}

// Free-text industry names (transcripts: "Medical devices (surgical disposables)"; insights: "fintech-and-payments",
// "oil and gas") folded into the same 12 sectors, at read time; the stored values stay as written. First rule that
// matches wins, so the order matters (see tests/sector-text.test.mjs). Nothing matched = null ("Other").
const TEXT_RULES = [
  ['health',     /pharma|medic|health|hospital|diagnos|vaccin|clinical|aesthetic|eldercare|wellness|supplement|in-vitro|nutrition|cannabis/],
  ['finance',    /bank|financ|payment|fintech|insurance|capital market|wealth|credit|private[- ]equity|family-office|digital-assets|\bm-and-a\b|islamic|lending/],
  ['services',   /education|edtech|legal|professional services|staffing|hr services|market research|corporate social|testing|waste|\bbpo\b/],
  ['logistics',  /logistic|transport|shipping|shipbuilding|aviation|airline|cold[- ]chain|express|fleet|telematics/],
  ['auto',       /lubricant|automotive|\bautos?\b|vehicle|\bev\b|tyre|tire|motorcycle|pickup|golf|batteries/],
  ['property',   /real[- ]estate|property|condominium|industrial estates|construction|cement|building|steel|landscape|elevator|escalator|facilities|infrastructure/],
  ['travel',     /touris|hotel|hospitality|travel|\bmice\b|leisure/],
  ['tech',       /software|saas|\bit services|cyber|data[- ]cent|cloud|semiconductor|memory chips|\bai\b|mobile phone|telecom|gaming|streaming|anime/],
  ['food',       /food|beverage|\bbeer\b|sake|wine|alcohol|coffee|\btea\b|dairy|rice|seed|feed|aquaculture|agri|palm oil|edible oil|sugar|bakery|snack|confectionery|f&b|farm|halal-food/],
  ['energy',     /energy|\boil\b|\bgas\b|\blng\b|power|solar|renewable|mining|mineral|nickel|coal|nuclear|petrochem|refining|\bfuel|rare earth|clean tech|chemical/],
  ['consumer',   /retail|consumer|cosmetic|beauty|skin|personal care|household|home |appliance|e-?commerce|fmcg|apparel|footwear|garment|textile|lingerie|sporting|greeting|stationery|fashion|\bpet\b|baby|supermarket/],
  ['industrial', /manufactur|machinery|equipment|lighting|industrial|\btools?\b|electronic|adhesive|component|signage|graphic|generator|trade/],
];

export function sectorOfText(text) {
  const s = String(text || '').toLowerCase();
  if (!s) return null;
  for (const [key, re] of TEXT_RULES) if (re.test(s)) return key;
  return null;
}
