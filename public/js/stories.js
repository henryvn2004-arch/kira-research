// Use-case slider (all locales). Homepage: all cards. Other pages: set data-product="library" on the
// #home-stories element to show only that product's cards. Works with or without /js/research-i18n.js.
//
// The cards below are use-case SCENARIOS, not client quotes: no company names, logos or
// quotation marks. To show real testimonials, add an item of kind 'testimonial' (only with
// the client's written permission); the slider renders it with a quote, a name and a company.
// Keep either kind of item in this array, in the order shown. One list feeds every page: the homepage shows the
// items without `home: false`; the library page shows every item of its own product.
//
//   { kind: 'testimonial', product: 'library',
//     quote:   { en: '...', ja: '...', ko: '...', zh: '...' },
//     name:    'Full name',
//     role:    { en: 'Director, ...', ja: '...', ko: '...', zh: '...' },
//     company: 'Company name',
//     country: { en: 'Japan', ja: '日本', ko: '일본', zh: '日本' } }
(function () {
  const root = document.getElementById('home-stories');
  if (!root) return;
  const R = window.kiraR || {};
  const esc = R.esc || (s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'));
  const first = location.pathname.split('/')[1];
  const locale = R.locale || (['en', 'ja', 'ko', 'zh', 'tw'].includes(first) ? first : 'en');
  const prod = root.dataset.product || '';
  const HEAD = {
  "eyebrow": {
    "en": "USE CASES",
    "ja": "活用シーン",
    "ko": "활용 사례",
    "zh": "使用场景"
  },
  "title": {
    "en": "How teams use KIRA Research",
    "ja": "チームはKIRA Researchをこう使う",
    "ko": "팀은 KIRA Research를 이렇게 씁니다",
    "zh": "团队如何使用KIRA Research"
  },
  "sub": {
    "en": "Reports and expert interview transcripts, applied to the decisions that market-development, business-development and strategy teams face.",
    "ja": "レポートと専門家インタビュー記録を、市場開発・事業開発・戦略の各チームが直面する意思決定に役立てる場面です。",
    "ko": "보고서와 전문가 인터뷰 녹취록을 시장개발·사업개발·전략 팀이 마주하는 의사결정에 적용하는 장면입니다.",
    "zh": "把研究报告与专家访谈纪要，用于市场开拓、业务拓展与战略团队面对的决策。"
  },
  "prev": {
    "en": "Previous",
    "ja": "前へ",
    "ko": "이전",
    "zh": "上一张"
  },
  "next": {
    "en": "Next",
    "ja": "次へ",
    "ko": "다음",
    "zh": "下一张"
  }
};
  const PRODUCT = {
  "library": {
    "en": "Research reports",
    "ja": "リサーチレポート",
    "ko": "리서치 보고서",
    "zh": "研究报告"
  }
};
  const ITEMS = [
    {
      "kind": "scenario",
      "product": "library",
      "role": {
        "en": "Director, Market Development",
        "ja": "マーケット開発ディレクター",
        "ko": "시장개발 디렉터",
        "zh": "市场开拓总监"
      },
      "org": {
        "en": "Japanese manufacturer",
        "ja": "日本のメーカー",
        "ko": "일본 제조업체",
        "zh": "日本制造企业"
      },
      "title": {
        "en": "Choosing which market comes first",
        "ja": "最初に進出する市場を選ぶ",
        "ko": "가장 먼저 진출할 시장 고르기",
        "zh": "选择优先进入哪个市场"
      },
      "body": {
        "en": "Reads reports on several ASEAN markets side by side, with the same structure and sourcing, to shortlist where to enter first before committing travel and budget.",
        "ja": "複数のASEAN市場のレポートを、同じ構成・同じ出典基準で並べて読み、渡航や予算を投じる前に、最初に参入する市場を絞り込みます。",
        "ko": "여러 ASEAN 시장의 보고서를 같은 구성과 같은 출처 기준으로 나란히 읽고, 출장과 예산을 투입하기 전에 가장 먼저 진출할 시장을 추립니다.",
        "zh": "把多个东南亚市场的报告按相同结构与来源标准并排阅读，在投入差旅与预算之前，先筛出优先进入的市场。"
      }
    },
    {
      "kind": "scenario",
      "product": "library",
      "role": {
        "en": "Director, Overseas Expansion",
        "ja": "海外展開ディレクター",
        "ko": "해외진출 디렉터",
        "zh": "海外拓展总监"
      },
      "org": {
        "en": "Chinese electronics maker",
        "ja": "中国の電子機器メーカー",
        "ko": "중국 전자기기 제조업체",
        "zh": "中国电子产品制造商"
      },
      "title": {
        "en": "Briefing the board on a new market",
        "ja": "新市場について取締役会に説明する",
        "ko": "새 시장에 대해 이사회에 보고하기",
        "zh": "向董事会汇报新市场"
      },
      "body": {
        "en": "Builds the board paper on the report's sourced figures and competitor analysis, so every number can be traced back to where it came from.",
        "ja": "出典付きの数値と競合分析を取締役会資料の土台にし、すべての数字を根拠までたどれるようにします。",
        "ko": "출처가 명시된 수치와 경쟁 분석을 이사회 자료의 토대로 삼아, 모든 숫자를 근거까지 추적할 수 있게 합니다.",
        "zh": "以附有来源的数据和竞争分析作为董事会材料的基础，每一个数字都能追溯到出处。"
      }
    },
    {
      "kind": "scenario",
      "product": "library",
      "role": {
        "en": "Director, Strategy & Market Intelligence",
        "ja": "戦略・市場情報ディレクター",
        "ko": "전략·시장정보 디렉터",
        "zh": "战略与市场情报总监"
      },
      "org": {
        "en": "German machinery group",
        "ja": "ドイツの機械メーカーグループ",
        "ko": "독일 기계 그룹",
        "zh": "德国机械集团"
      },
      "title": {
        "en": "Keeping a regional watch-list current",
        "ja": "地域のウォッチリストを最新に保つ",
        "ko": "지역 관심 목록을 최신으로 유지하기",
        "zh": "保持区域关注清单的更新"
      },
      "body": {
        "en": "Follows new reports and short insights on target sectors across markets, so the regional plan keeps pace with what is changing.",
        "ja": "対象業界について各市場の新しいレポートや短いインサイトを追い、地域計画が変化に遅れないようにします。",
        "ko": "대상 산업에 대한 각 시장의 새 보고서와 짧은 인사이트를 따라가며, 지역 계획이 변화를 놓치지 않도록 합니다.",
        "zh": "持续关注目标行业在各市场的新报告与短篇洞察，让区域计划跟上变化。"
      }
    },
    {
      "kind": "scenario",
      "product": "library",
      "role": {
        "en": "Director, Strategy",
        "ja": "戦略ディレクター",
        "ko": "전략 디렉터",
        "zh": "战略总监"
      },
      "org": {
        "en": "Regional HQ of a European chemicals group",
        "ja": "欧州化学グループの地域統括拠点",
        "ko": "유럽 화학 그룹의 지역 본부",
        "zh": "欧洲化工集团的区域总部"
      },
      "title": {
        "en": "Comparing sector economics across markets",
        "ja": "市場間で業界の収益構造を比べる",
        "ko": "시장 간 산업 수익 구조 비교하기",
        "zh": "跨市场比较行业经济性"
      },
      "body": {
        "en": "Reads sector reports for several markets to compare structure, competitors and entry conditions on a common footing.",
        "ja": "複数市場の業界レポートを読み、構造、競合、参入条件を同じ基準で比較します。",
        "ko": "여러 시장의 산업 보고서를 읽고 구조, 경쟁사, 진입 조건을 같은 기준으로 비교합니다.",
        "zh": "阅读多个市场的行业报告，在同一基础上比较结构、竞争对手与进入条件。"
      }
    },
    {
      "kind": "scenario",
      "product": "library",
      "role": {
        "en": "Director, Corporate Strategy",
        "ja": "経営戦略ディレクター",
        "ko": "기업전략 디렉터",
        "zh": "公司战略总监"
      },
      "org": {
        "en": "Australian financial-services firm",
        "ja": "オーストラリアの金融サービス会社",
        "ko": "호주 금융 서비스 기업",
        "zh": "澳大利亚金融服务公司"
      },
      "title": {
        "en": "Screening Asia for the next market",
        "ja": "次の市場をアジアから絞り込む",
        "ko": "다음 시장을 아시아에서 추리기",
        "zh": "在亚洲范围内筛选下一个市场"
      },
      "body": {
        "en": "Uses market and sector reports as a first screen before deciding where deeper work is worth commissioning.",
        "ja": "市場・業界レポートを最初のスクリーニングに使い、どこに追加調査を依頼する価値があるかを判断します。",
        "ko": "시장·산업 보고서를 1차 선별에 활용해, 어디에 추가 조사를 의뢰할 가치가 있는지 판단합니다.",
        "zh": "把市场与行业报告作为初步筛选，再决定哪些方向值得委托更深入的研究。"
      }
    },
    {
      "kind": "scenario",
      "product": "library",
      "home": false,
      "role": {
        "en": "Director, Market Development",
        "ja": "マーケット開発ディレクター",
        "ko": "시장개발 디렉터",
        "zh": "市场开拓总监"
      },
      "org": {
        "en": "Japanese consumer-goods maker",
        "ja": "日本の消費財メーカー",
        "ko": "일본 소비재 제조업체",
        "zh": "日本消费品制造商"
      },
      "title": {
        "en": "Putting a sourced number in the budget paper",
        "ja": "予算資料に根拠のある数字を載せる",
        "ko": "예산 자료에 출처가 있는 수치 넣기",
        "zh": "在预算材料中放入有出处的数字"
      },
      "body": {
        "en": "Takes the market-size figure and its source from the executive summary, so the budget proposal rests on a number that can be checked.",
        "ja": "エグゼクティブサマリーから市場規模の数値と出典を取り、予算の提案が確認できる数字に基づくようにします。",
        "ko": "요약본에서 시장 규모 수치와 출처를 가져와, 예산 제안이 확인할 수 있는 숫자에 근거하도록 합니다.",
        "zh": "从执行摘要中取得市场规模数据及其来源，使预算提案建立在可核查的数字之上。"
      }
    },
    {
      "kind": "scenario",
      "product": "library",
      "home": false,
      "role": {
        "en": "Director, Overseas Expansion",
        "ja": "海外展開ディレクター",
        "ko": "해외진출 디렉터",
        "zh": "海外拓展总监"
      },
      "org": {
        "en": "Korean electronics maker",
        "ja": "韓国の電機メーカー",
        "ko": "한국 전자기기 제조업체",
        "zh": "韩国电子产品制造商"
      },
      "title": {
        "en": "Reading the rules before calling counsel",
        "ja": "弁護士に相談する前に規制を読む",
        "ko": "법률 자문 전에 규제 읽어 보기",
        "zh": "咨询律师之前先读监管部分"
      },
      "body": {
        "en": "Reads the regulation section to learn which approvals a product is likely to need, so the first conversation with local counsel starts from the right questions.",
        "ja": "規制の章を読み、製品にどの認可が必要になりそうかを把握しておくことで、現地の弁護士との最初の相談を適切な問いから始めます。",
        "ko": "규제 항목을 읽고 제품에 어떤 인허가가 필요할지 파악해 두어, 현지 변호사와의 첫 상담을 올바른 질문으로 시작합니다.",
        "zh": "先阅读监管章节，了解产品可能需要哪些审批，让与当地律师的第一次沟通从正确的问题开始。"
      }
    },
    {
      "kind": "scenario",
      "product": "library",
      "home": false,
      "role": {
        "en": "Director, Strategy",
        "ja": "戦略ディレクター",
        "ko": "전략 디렉터",
        "zh": "战略总监"
      },
      "org": {
        "en": "Swiss healthcare company",
        "ja": "スイスのヘルスケア企業",
        "ko": "스위스 헬스케어 기업",
        "zh": "瑞士医疗健康企业"
      },
      "title": {
        "en": "Seeing who competes in each market",
        "ja": "市場ごとに競合の顔ぶれを確かめる",
        "ko": "시장별로 경쟁사 구도 확인하기",
        "zh": "看清每个市场的竞争格局"
      },
      "body": {
        "en": "Reads the competitor sections for two markets in turn to see which names appear in both and where the field is thin.",
        "ja": "二つの市場の競合の章を続けて読み、両方に登場する企業はどこか、手薄な領域はどこかを確かめます。",
        "ko": "두 시장의 경쟁사 항목을 이어서 읽고, 양쪽에 모두 나오는 기업이 어디이고 경쟁이 약한 영역이 어디인지 확인합니다.",
        "zh": "依次阅读两个市场的竞争对手章节，看哪些企业在两地都出现，哪些领域竞争较弱。"
      }
    },
    {
      "kind": "scenario",
      "product": "library",
      "home": false,
      "role": {
        "en": "Director, International Business",
        "ja": "国際事業ディレクター",
        "ko": "국제사업 디렉터",
        "zh": "国际业务总监"
      },
      "org": {
        "en": "Chinese e-commerce platform",
        "ja": "中国のEC事業者",
        "ko": "중국 이커머스 플랫폼 기업",
        "zh": "中国电商平台企业"
      },
      "title": {
        "en": "Looking for the next market for a proven product",
        "ja": "実績のある商品の次の市場を探す",
        "ko": "검증된 상품의 다음 시장 찾기",
        "zh": "为已验证的产品寻找下一个市场"
      },
      "body": {
        "en": "Compares demand and channel sections across several markets to decide where a product that already sells at home should go next.",
        "ja": "複数の市場の需要とチャネルの章を比べ、本国で売れている商品を次にどこへ展開するかを決めます。",
        "ko": "여러 시장의 수요와 유통 채널 항목을 비교해, 본국에서 이미 팔리는 상품을 다음에 어디로 보낼지 정합니다.",
        "zh": "对比多个市场的需求与渠道章节，决定在本国已畅销的产品下一步进入哪里。"
      }
    },
    {
      "kind": "scenario",
      "product": "library",
      "home": false,
      "role": {
        "en": "Director, Market Development",
        "ja": "マーケット開発ディレクター",
        "ko": "시장개발 디렉터",
        "zh": "市场开拓总监"
      },
      "org": {
        "en": "French retailer",
        "ja": "フランスの小売企業",
        "ko": "프랑스 소매 기업",
        "zh": "法国零售企业"
      },
      "title": {
        "en": "Checking a price assumption",
        "ja": "価格の前提を確かめる",
        "ko": "가격 가정 점검하기",
        "zh": "检验价格假设"
      },
      "body": {
        "en": "Sets the price and channel data in the report against internal assumptions before the pricing meeting.",
        "ja": "価格会議の前に、レポートの価格・チャネルのデータを社内の前提と突き合わせます。",
        "ko": "가격 회의 전에 보고서의 가격·채널 데이터를 내부 가정과 맞춰 봅니다.",
        "zh": "在定价会议之前，把报告中的价格与渠道数据与内部假设逐一对照。"
      }
    },
    {
      "kind": "scenario",
      "product": "library",
      "home": false,
      "role": {
        "en": "Director, Business Development",
        "ja": "事業開発ディレクター",
        "ko": "사업개발 디렉터",
        "zh": "业务拓展总监"
      },
      "org": {
        "en": "Japanese trading company",
        "ja": "日本の商社",
        "ko": "일본 종합상사",
        "zh": "日本综合商社"
      },
      "title": {
        "en": "Understanding the partner landscape",
        "ja": "提携先の顔ぶれを把握する",
        "ko": "제휴 파트너 지형 파악하기",
        "zh": "了解合作方格局"
      },
      "body": {
        "en": "Uses the report's competitor and distribution sections to understand which kinds of partners operate in the market before any decision is made.",
        "ja": "レポートの競合と流通の章を使い、判断に入る前に、その市場にどのような種類のパートナーが存在するかを把握します。",
        "ko": "보고서의 경쟁사와 유통 항목을 활용해, 결정을 내리기 전에 그 시장에 어떤 유형의 파트너가 있는지 파악합니다.",
        "zh": "利用报告中的竞争与分销章节，在做出决定之前了解该市场中有哪些类型的合作方。"
      }
    },
    {
      "kind": "scenario",
      "product": "library",
      "home": false,
      "role": {
        "en": "Director, Strategic Planning",
        "ja": "戦略企画ディレクター",
        "ko": "전략기획 디렉터",
        "zh": "战略规划总监"
      },
      "org": {
        "en": "Dutch logistics group",
        "ja": "オランダの物流グループ",
        "ko": "네덜란드 물류 그룹",
        "zh": "荷兰物流集团"
      },
      "title": {
        "en": "Updating last year's plan",
        "ja": "昨年の計画を見直す",
        "ko": "작년 계획 갱신하기",
        "zh": "更新去年的规划"
      },
      "body": {
        "en": "Reads the refreshed edition and its refresh date to see what has changed in a market since the last planning cycle.",
        "ja": "更新版とその更新日を読み、前回の計画サイクル以降に市場で何が変わったかを確かめます。",
        "ko": "갱신판과 갱신 날짜를 읽고, 지난 계획 주기 이후 시장에서 무엇이 달라졌는지 확인합니다.",
        "zh": "阅读更新版及其更新日期，了解自上一轮规划以来市场发生了哪些变化。"
      }
    },
    {
      "kind": "scenario",
      "product": "library",
      "home": false,
      "role": {
        "en": "Director, Corporate Strategy",
        "ja": "経営戦略ディレクター",
        "ko": "기업전략 디렉터",
        "zh": "公司战略总监"
      },
      "org": {
        "en": "Korean food company",
        "ja": "韓国の食品企業",
        "ko": "한국 식품 기업",
        "zh": "韩国食品企业"
      },
      "title": {
        "en": "Reading in the team's own language",
        "ja": "チームの言語で読む",
        "ko": "팀의 언어로 읽기",
        "zh": "用团队自己的语言阅读"
      },
      "body": {
        "en": "Reads the Korean edition so the people who decide work from the same figures and sources as the people who did the research.",
        "ja": "韓国語版を読むことで、意思決定する人が、調査した人と同じ数値・同じ出典に基づいて判断できるようにします。",
        "ko": "한국어판을 읽어, 의사결정자가 조사한 사람과 같은 수치와 출처를 바탕으로 판단하도록 합니다.",
        "zh": "阅读韩文版，让决策的人与做研究的人依据同样的数据和来源。"
      }
    },
    {
      "kind": "scenario",
      "product": "library",
      "home": false,
      "role": {
        "en": "Director, Market Development",
        "ja": "マーケット開発ディレクター",
        "ko": "시장개발 디렉터",
        "zh": "市场开拓总监"
      },
      "org": {
        "en": "Taiwanese machinery maker",
        "ja": "台湾の機械メーカー",
        "ko": "대만 기계 제조업체",
        "zh": "台湾机械制造商"
      },
      "title": {
        "en": "Opening a file on a new country",
        "ja": "新しい国のファイルを始める",
        "ko": "새로운 나라의 파일 시작하기",
        "zh": "为新国家建立资料档案"
      },
      "body": {
        "en": "Starts with the free executive summary and buys the full report only for the markets that pass a first look.",
        "ja": "無料のエグゼクティブサマリーから読み始め、最初の確認を通った市場についてだけ全文レポートを購入します。",
        "ko": "무료 요약본부터 읽기 시작해, 1차 검토를 통과한 시장의 전체 보고서만 구매합니다.",
        "zh": "先读免费的执行摘要，只为通过初步筛选的市场购买完整报告。"
      }
    },
    {
      "kind": "scenario",
      "product": "library",
      "home": false,
      "role": {
        "en": "Director, Strategy & Market Intelligence",
        "ja": "戦略・市場情報ディレクター",
        "ko": "전략·시장정보 디렉터",
        "zh": "战略与市场情报总监"
      },
      "org": {
        "en": "British professional-services firm",
        "ja": "英国の専門サービス会社",
        "ko": "영국 전문 서비스 기업",
        "zh": "英国专业服务公司"
      },
      "title": {
        "en": "Giving a kick-off workshop a common reference",
        "ja": "キックオフ会議に共通の土台を用意する",
        "ko": "킥오프 워크숍에 공통 기준 마련하기",
        "zh": "为启动研讨会提供共同参照"
      },
      "body": {
        "en": "Circulates a sector report before a cross-functional workshop on a new market, so everyone starts from the same facts.",
        "ja": "新しい市場に関する部門横断のワークショップの前に業界レポートを配り、全員が同じ事実から議論を始められるようにします。",
        "ko": "새로운 시장에 대한 부서 간 워크숍 전에 산업 보고서를 배포해, 모두가 같은 사실에서 출발하도록 합니다.",
        "zh": "在围绕新市场的跨部门研讨会之前分发行业报告，让所有人从同样的事实出发。"
      }
    }
  ];
  const PAGE_HEAD = {
    "library": {
      "title": {
        "en": "How teams use our reports",
        "ja": "チームはレポートをこう使う",
        "ko": "팀은 보고서를 이렇게 씁니다",
        "zh": "团队如何使用我们的报告"
      },
      "sub": {
        "en": "Where the library fits in market-development, business-development and strategy work.",
        "ja": "市場開発・事業開発・戦略の業務で、ライブラリが役立つ場面です。",
        "ko": "시장개발·사업개발·전략 업무에서 라이브러리가 쓰이는 장면입니다.",
        "zh": "资料库在市场开拓、业务拓展与战略工作中的应用场景。"
      }
    }
  };
  if (window.kiraTw) window.kiraTw.fill([HEAD, ITEMS, PAGE_HEAD, PRODUCT]);
  if (PAGE_HEAD[prod]) Object.assign(HEAD, PAGE_HEAD[prod]);
  const LIST = prod ? ITEMS.filter(i => i.product === prod) : ITEMS.filter(i => i.home !== false);
  const pick = o => (o && (o[locale] || o.en)) || '';
  const ICON = {
    library: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>'
  };
  const svg = p => '<svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  const QUOTE = '<svg class="st-q" viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M10 6C6.7 7.3 4 10 4 14.5V19h6v-6H7c.1-2.2 1.3-3.6 3-4.5zm10 0c-3.3 1.3-6 4-6 8.5V19h6v-6h-3c.1-2.2 1.3-3.6 3-4.5z"/></svg>';
  const chevron = d => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>';

  function card(it) {
    const chip = '<span class="st-chip">' + svg(ICON[it.product] || ICON.library) + esc(pick(PRODUCT[it.product])) + '</span>';
    if (it.kind === 'testimonial') {
      return '<article class="st-card st-real">' + chip + QUOTE +
        '<p class="st-quote">' + esc(pick(it.quote)) + '</p>' +
        '<footer><b>' + esc(it.name) + '</b><span>' + esc(pick(it.role)) + '</span><span>' + esc(it.company) + (it.country ? ' · ' + esc(pick(it.country)) : '') + '</span></footer></article>';
    }
    return '<article class="st-card">' + chip +
      '<h3>' + esc(pick(it.title)) + '</h3><p>' + esc(pick(it.body)) + '</p>' +
      '<footer><b>' + esc(pick(it.role)) + '</b><span>' + esc(pick(it.org)) + '</span></footer></article>';
  }

  root.classList.add('st-sec');
  if (prod) root.classList.add('st-solo');
  root.innerHTML =
    '<div class="st-head"><div><div class="st-eyebrow">' + esc(pick(HEAD.eyebrow)) + '</div><h2>' + esc(pick(HEAD.title)) + '</h2><p>' + esc(pick(HEAD.sub)) + '</p></div>' +
      '<div class="st-nav"><button type="button" class="st-prev" aria-label="' + esc(pick(HEAD.prev)) + '">' + chevron('M15 6l-6 6 6 6') + '</button>' +
      '<button type="button" class="st-next" aria-label="' + esc(pick(HEAD.next)) + '">' + chevron('M9 6l6 6-6 6') + '</button></div></div>' +
    '<div class="st-track" tabindex="0" role="region" aria-label="' + esc(pick(HEAD.title)) + '">' + LIST.map(card).join('') + '</div>' +
    '<div class="st-dots" aria-hidden="true"></div>';

  const track = root.querySelector('.st-track'), prev = root.querySelector('.st-prev'), next = root.querySelector('.st-next'), dots = root.querySelector('.st-dots');
  const pages = () => Math.max(1, Math.ceil((track.scrollWidth - 4) / track.clientWidth));
  const page = () => Math.round(track.scrollLeft / Math.max(1, track.scrollWidth - track.clientWidth) * (pages() - 1));
  function sync() {
    const n = pages();
    root.classList.toggle('st-static', n < 2);
    if (dots.children.length !== n) dots.innerHTML = Array.from({ length: n }, (_, i) => '<i data-i="' + i + '"></i>').join('');
    const p = page();
    Array.from(dots.children).forEach((d, i) => d.classList.toggle('on', i === p));
    prev.disabled = track.scrollLeft < 4;
    next.disabled = track.scrollLeft > track.scrollWidth - track.clientWidth - 4;
  }
  const by = dir => track.scrollBy({ left: dir * track.clientWidth * 0.9, behavior: 'smooth' });
  prev.addEventListener('click', () => by(-1));
  next.addEventListener('click', () => by(1));
  track.addEventListener('keydown', e => { if (e.key === 'ArrowRight') { e.preventDefault(); by(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); by(-1); } });
  let raf = 0;
  track.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(sync); }, { passive: true });
  window.addEventListener('resize', sync);
  sync();
})();
