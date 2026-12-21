import type { CategoryId } from "@/types/card";
import { BENEFIT_TEXT_KEYWORDS, KEYWORD_MAP, matchesCategoryKeyword } from "@/lib/catalog/categoryKeywords";

/**
 * 특정 브랜드(가맹점)에서만 주는 혜택을 알아보기 위한 브랜드 목록.
 * "스타벅스 50% 할인"은 카페 전체가 아니라 스타벅스에서 쓴 돈에만 적용되므로, 계산할 때 따로 다룹니다.
 */
export interface MerchantBrand {
  /** 저장·계산에 쓰는 ID (화면 이름과 같음) */
  id: string;
  category: CategoryId;
  /** 혜택 문구·결제 내역에서 이 브랜드를 알아보는 낱말 */
  keywords: string[];
}

export const MERCHANT_BRANDS: MerchantBrand[] = [
  { id: "스타벅스", category: "cafe", keywords: ["스타벅스", "스벅"] },
  { id: "투썸플레이스", category: "cafe", keywords: ["투썸"] },
  { id: "커피빈", category: "cafe", keywords: ["커피빈"] },
  { id: "이디야", category: "cafe", keywords: ["이디야", "EDIYA"] },
  { id: "메가커피", category: "cafe", keywords: ["메가커피", "메가MGC"] },
  { id: "빽다방", category: "cafe", keywords: ["빽다방"] },
  { id: "폴바셋", category: "cafe", keywords: ["폴바셋"] },
  { id: "할리스", category: "cafe", keywords: ["할리스"] },
  { id: "뚜레쥬르", category: "cafe", keywords: ["뚜레쥬르"] },
  { id: "GS25", category: "convenience", keywords: ["GS25"] },
  { id: "CU", category: "convenience", keywords: ["CU"] },
  { id: "세븐일레븐", category: "convenience", keywords: ["세븐일레븐"] },
  { id: "이마트24", category: "convenience", keywords: ["이마트24"] },
  { id: "SKT", category: "mobile", keywords: ["SKT", "SK텔레콤"] },
  { id: "KT", category: "mobile", keywords: ["KT"] },
  { id: "LG U+", category: "mobile", keywords: ["LGU+", "LG U+", "엘지유플러스"] },
  { id: "알뜰폰", category: "mobile", keywords: ["알뜰폰", "KMVNO"] },
  { id: "쿠팡", category: "onlineShopping", keywords: ["쿠팡"] },
  { id: "네이버", category: "onlineShopping", keywords: ["네이버쇼핑", "네이버페이", "스마트스토어", "네이버"] },
  { id: "11번가", category: "onlineShopping", keywords: ["11번가"] },
  { id: "G마켓·옥션", category: "onlineShopping", keywords: ["G마켓", "지마켓", "옥션"] },
  { id: "SSG.COM", category: "onlineShopping", keywords: ["SSG"] },
  { id: "컬리", category: "onlineShopping", keywords: ["마켓컬리", "컬리"] },
  { id: "이마트", category: "mart", keywords: ["이마트", "트레이더스"] },
  { id: "홈플러스", category: "mart", keywords: ["홈플러스"] },
  { id: "롯데마트", category: "mart", keywords: ["롯데마트"] },
  { id: "하나로마트", category: "mart", keywords: ["하나로"] },
  { id: "다이소", category: "mart", keywords: ["다이소"] },
  { id: "코스트코", category: "mart", keywords: ["코스트코"] },
  { id: "배달의민족", category: "dining", keywords: ["배달의민족", "배민"] },
  { id: "요기요", category: "dining", keywords: ["요기요"] },
  { id: "쿠팡이츠", category: "dining", keywords: ["쿠팡이츠"] },
  { id: "KFC", category: "dining", keywords: ["KFC"] },
  { id: "아웃백", category: "dining", keywords: ["아웃백"] },
  { id: "넷플릭스", category: "culture", keywords: ["넷플릭스"] },
  { id: "유튜브", category: "culture", keywords: ["유튜브"] },
  { id: "디즈니플러스", category: "culture", keywords: ["디즈니"] },
  { id: "티빙", category: "culture", keywords: ["티빙"] },
  { id: "CGV", category: "culture", keywords: ["CGV"] },
  { id: "롯데시네마", category: "culture", keywords: ["롯데시네마"] },
  { id: "메가박스", category: "culture", keywords: ["메가박스"] },
  { id: "멜론", category: "culture", keywords: ["멜론"] },
  { id: "GS칼텍스", category: "gas", keywords: ["GS칼텍스", "칼텍스"] },
  { id: "SK에너지", category: "gas", keywords: ["SK에너지", "엔크린"] },
  { id: "S-OIL", category: "gas", keywords: ["S-OIL", "에쓰오일"] },
  { id: "HD현대오일뱅크", category: "gas", keywords: ["오일뱅크"] },
];

const BRANDS_BY_ID = new Map(MERCHANT_BRANDS.map((brand) => [brand.id, brand]));

export function getMerchantBrand(id: string): MerchantBrand | undefined {
  return BRANDS_BY_ID.get(id);
}

export function brandsOfCategory(category: CategoryId): MerchantBrand[] {
  return MERCHANT_BRANDS.filter((brand) => brand.category === category);
}

/** 결제 내역의 가맹점 이름이 어느 브랜드인지. 모르면 undefined */
export function findMerchantBrand(merchant: string, category?: CategoryId): MerchantBrand | undefined {
  return MERCHANT_BRANDS.find(
    (brand) =>
      (category === undefined || brand.category === category) &&
      brand.keywords.some((keyword) => matchesCategoryKeyword(merchant, keyword)),
  );
}

/**
 * 브랜드 이름 바로 뒤에 붙어 그 브랜드를 꾸미는 말("CU편의점", "KT통신요금", "하나로마트", "CGV영화관람권").
 * 이런 말은 카테고리 전체를 뜻하지 않으므로 브랜드와 함께 지웁니다.
 */
const BRAND_DESCRIPTORS: Partial<Record<CategoryId, string>> = {
  cafe: "커피|카페",
  convenience: "편의점",
  mobile: "(?:이동)?\\s*통신\\s*(?:요금|료|비)?|알뜰폰",
  mart: "마트|매장|온라인몰|몰",
  culture: "영화\\s*관람권|영화관|영화|매점\\s*콤보|매점|결제|정기권|플러스",
  gas: "주유소|주유|충전소",
};

/** 키워드 목록 밖에서, 카테고리 전체를 가리키는 말 */
const EXTRA_GENERIC: Partial<Record<CategoryId, RegExp>> = {
  onlineShopping: /온라인|쇼핑|오픈마켓|인터넷|소셜커머스/,
  dining: /외식|음식|배달앱/,
  culture: /영화|OTT|스트리밍|문화|도서/,
};

/** 브랜드를 이만큼 나열하면 카테고리 대부분을 덮는다고 보고 카테고리 전체 혜택으로 다룹니다. */
const BROAD_BRAND_COUNT = 3;

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function brandPattern(keyword: string, descriptor: string | undefined): RegExp {
  const prefix = /^[A-Za-z]/.test(keyword) ? "(?<![A-Za-z])" : "";
  const suffix = /[A-Za-z]$/.test(keyword) ? "(?![A-Za-z])" : /\d$/.test(keyword) ? "(?!\\d)" : "";
  const tail = descriptor ? `(?:\\s*(?:${descriptor}))?` : "";
  return new RegExp(`${prefix}${escapeRegExp(keyword)}${suffix}${tail}`, "gi");
}

/**
 * 혜택 문구가 이 카테고리의 특정 브랜드에서만 쓰이는 혜택이면 그 브랜드 ID들을, 카테고리 전체 혜택이면 undefined를 반환합니다.
 * - "스타벅스 50% 할인" → ["스타벅스"]
 * - "커피전문점 20% 할인", "이마트·롯데마트·홈플러스 5%", "넷플릭스·디즈니플러스 등 40%" → undefined
 */
export function clauseMerchants(clause: string, category: CategoryId): string[] | undefined {
  const brands = brandsOfCategory(category);
  const named = brands.filter((brand) => brand.keywords.some((keyword) => matchesCategoryKeyword(clause, keyword)));
  if (named.length === 0 || named.length >= BROAD_BRAND_COUNT) return undefined;
  // "OO, XX 등"처럼 예시로 든 브랜드는 카테고리 전체 혜택입니다.
  if (/(?:^|[\s,/・·])등(?=[\s\d]|$)/.test(clause)) return undefined;

  // 브랜드 이름(과 꾸미는 말)을 지우고도 카테고리를 가리키는 말이 남으면 전체 혜택입니다.
  const descriptor = BRAND_DESCRIPTORS[category];
  let rest = clause;
  for (const brand of brands) {
    for (const keyword of brand.keywords) rest = rest.replace(brandPattern(keyword, descriptor), " ");
  }
  const brandKeywords = new Set(brands.flatMap((brand) => brand.keywords));
  const generic = [...(KEYWORD_MAP[category] ?? []), ...(BENEFIT_TEXT_KEYWORDS[category] ?? [])].filter(
    (keyword) => !brandKeywords.has(keyword),
  );
  if (generic.some((keyword) => matchesCategoryKeyword(rest, keyword))) return undefined;
  if (EXTRA_GENERIC[category]?.test(rest)) return undefined;

  return named.map((brand) => brand.id);
}
