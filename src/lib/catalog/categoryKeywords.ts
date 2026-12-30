/**
 * 지출·카드 혜택 텍스트를 카테고리로 분류하는 키워드 규칙.
 * Gemini SDK에 의존하는 importerParser에서 분리해, 카드 갤러리처럼 첫 화면에서
 * 쓰이는 모듈(cardConverter, catalogIndex)이 AI SDK 번들을 끌어오지 않도록 합니다.
 */

// 한국어 지출 카테고리 매핑 규칙
export const KEYWORD_MAP: { [category: string]: string[] } = {
  cafe: ["스타벅스", "스벅", "투썸", "이디야", "EDIYA", "커피", "메가커피", "빽다방", "폴바셋", "할리스", "뚜레쥬르", "카페", "디저트", "베이커리", "빵집", "설빙"],
  convenience: ["GS25", "CU", "세븐일레븐", "이마트24", "미니스톱", "편의점"],
  transport: ["택시", "버스", "지하철", "철도", "코레일", "SRT", "KTX", "티머니", "캐시비", "카카오T", "카카오택시", "타다", "대중교통"],
  mobile: ["SKT", "KT", "LGU+", "LG U+", "엘지유플러스", "알뜰폰", "통신요금", "통신비", "휴대폰요금"],
  onlineShopping: ["쿠팡", "네이버쇼핑", "네이버페이", "스마트스토어", "네이버스마트스토어", "G마켓", "지마켓", "11번가", "SSG", "옥션", "마켓컬리", "컬리", "위메프", "티몬", "배송", "택배"],
  mart: ["이마트", "홈플러스", "롯데마트", "농협하나로", "하나로마트", "슈퍼마켓", "슈퍼", "마트", "다이소", "노브랜드", "코스트코", "트레이더스"],
  dining: ["식당", "맛집", "푸드", "고기집", "갈비", "삼겹살", "국밥", "찌개", "치킨", "피자", "족발", "보쌈", "스시", "초밥", "반점", "짜장면", "파스타", "배달의민족", "배민", "요기요", "쿠팡이츠", "KFC", "아웃백", "한식", "양식", "중식", "일식"],
  culture: ["넷플릭스", "유튜브", "premium", "디즈니", "티빙", "웨이브", "CGV", "롯데시네마", "메가박스", "영화관", "멜론", "지니", "티켓", "공연", "연극"],
  gas: ["주유소", "GS칼텍스", "칼텍스", "SK에너지", "엔크린", "에쓰오일", "S-OIL", "오일뱅크", "주유", "충전소"],
};

/**
 * 카드 혜택 문구에만 쓰는 카테고리 일반어 ("온라인쇼핑 5% 할인", "영화예매 10% 할인", "이동통신요금 1만원 할인").
 * 결제 내역의 가맹점 이름 분류에는 쓰지 않습니다. ("OO정보통신" 같은 상호가 통신비로 잡히지 않도록)
 */
export const BENEFIT_TEXT_KEYWORDS: { [category: string]: string[] } = {
  transport: ["교통"],
  mobile: ["통신", "알뜰모바일"],
  onlineShopping: ["온라인쇼핑", "온라인 쇼핑", "온라인몰", "인터넷쇼핑", "인터넷 쇼핑", "홈쇼핑", "소셜커머스", "오픈마켓"],
  mart: ["할인점"],
  dining: ["음식점", "외식", "레스토랑", "배달"],
  culture: ["영화", "OTT", "스트리밍", "음원"],
};

// 일반어 및 복합 브랜드명 부분 문자열 오탐 방지 예외 패턴
const KEYWORD_FALSE_POSITIVE_PATTERNS: Record<string, RegExp> = {
  통신: /정보통신|통신판매/gi,
  마트: /스마트|하이마트/gi,
  버스: /메타버스|유니버스|옴니버스|캔버스|위버스|멤버스/gi,
  지니: /엔지니어/gi,
  KT: /KT&G/gi,
  쿠팡: /쿠팡이츠/gi,
  이마트: /이마트24|하이마트/gi,
};

const KEYWORD_REGEX_CACHE = new Map<string, RegExp>();

/** 정규식 특수문자를 이스케이프합니다. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 영문 키워드 앞뒤에 알파벳/숫자가 이어 붙는 것을 막는 단어 경계 패턴을 반환합니다. */
export function alphaWordBoundary(keyword: string): { prefix: string; suffix: string } {
  const startsWithAlpha = /^[A-Za-z]/.test(keyword);
  const endsWithAlpha = /[A-Za-z]$/.test(keyword);
  const endsWithDigit = /\d$/.test(keyword);

  return {
    prefix: startsWithAlpha ? "(?<![A-Za-z])" : "",
    suffix: endsWithAlpha ? "(?![A-Za-z])" : endsWithDigit ? "(?!\\d)" : "",
  };
}

/**
 * 카테고리 키워드 매칭 헬퍼 함수
 * - 영문 약어 키워드(KT, CU, SSG, KTX, SRT 등)에 영문 단어 경계((?<![A-Za-z])...(?![A-Za-z])) 적용
 * - 일반어에 포함되는 키워드(스마트 -> 마트 오탐 등) 예외 제거 후 매칭
 */
export function matchesCategoryKeyword(text: string, keyword: string): boolean {
  if (!text || !keyword) return false;

  const exclusionPattern = KEYWORD_FALSE_POSITIVE_PATTERNS[keyword];
  const targetText = exclusionPattern ? text.replace(exclusionPattern, " ") : text;

  // 영문/숫자 경계가 필요 없는 순수 한글 키워드는 includes 패스트패스 사용
  if (!/[A-Za-z0-9]/.test(keyword)) {
    return targetText.includes(keyword);
  }

  let regex = KEYWORD_REGEX_CACHE.get(keyword);
  if (!regex) {
    const { prefix, suffix } = alphaWordBoundary(keyword);
    regex = new RegExp(`${prefix}${escapeRegExp(keyword)}${suffix}`, "i");
    KEYWORD_REGEX_CACHE.set(keyword, regex);
  }

  return regex.test(targetText);
}
