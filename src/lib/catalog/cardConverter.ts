import type { Card, Benefit, BenefitType, CategoryId, PerformanceTier } from "@/types/card";
import type { CatalogEntry } from "@/types/catalog";
import { BENEFIT_TEXT_KEYWORDS, KEYWORD_MAP, matchesCategoryKeyword } from "@/lib/catalog/categoryKeywords";
import { averageKoreanAmount, parseKoreanAmount } from "@/lib/catalog/koreanAmount";
import { clauseMerchants } from "@/lib/catalog/merchantBrands";

/**
 * 카드가 카탈로그 혜택 요약에서 구체적 혜택을 찾지 못해 기본(0.7%) 혜택만 부여된 카드인지 확인합니다.
 */
export function isFallbackBenefitCard(card: Card): boolean {
  if (card.hasFallbackBenefitOnly !== undefined) {
    return card.hasFallbackBenefitOnly;
  }
  const benefits = card.tiers?.[0]?.benefits ?? [];
  return benefits.length > 0 && benefits.every((b) => b.isFallback === true);
}

/**
 * 카탈로그 카드 정보(CatalogEntry)를 혜택 계산기용 카드 객체(Card)로 변환합니다.
 * 혜택 요약 텍스트를 파싱하여 카테고리별 할인/적립률과 유형을 추정합니다.
 */
/**
 * 해외에서만 쓰는 혜택("해외이용 5% 캐시백", "일본 3대 편의점 50% 캐시백")은 국내 지출 기준 계산에서 뺍니다.
 * "국내/해외 택1"이나 "주유/통신/해외"처럼 국내 혜택과 함께 적힌 문구는 그대로 둡니다.
 */
const OVERSEAS_WORDS = "해외|일본|중국|미국|베트남|태국|대만|홍콩|유럽|국외|괌|사이판|싱가포르|필리핀|돈키호테";
const OVERSEAS_ONLY = new RegExp(OVERSEAS_WORDS);
/** "주유/통신/해외"처럼 해외가 국내 업종과 나란히 적힌 경우. "일본 돈키호테/편의점"은 일본 안의 가맹점이라 해당하지 않습니다. */
const OVERSEAS_IN_LIST = /\/\s*(?:해외|국외)|(?:해외|국외)\s*\//;
export function isOverseasOnlyClause(clause: string): boolean {
  return OVERSEAS_ONLY.test(clause) && !clause.includes("국내") && !OVERSEAS_IN_LIST.test(clause);
}

/** 카드사 한도를 모를 때 카테고리별로 가정하는 월 혜택 한도(원) */
export const DEFAULT_CATEGORY_CAP = 10000;

/**
 * 수집한 전월실적 구간이 있으면 구간마다 같은 혜택과 그 구간의 통합 한도를 씁니다.
 * 실적 정보가 없는 카드는 실적 조건 없이(0원) 혜택이 적용된다고 가정합니다.
 */
function buildTiers(entry: CatalogEntry, benefits: Benefit[]): PerformanceTier[] {
  if (!entry.spendTiers?.length) return [{ minSpend: 0, benefits }];
  return entry.spendTiers.map(({ minSpend, monthlyCap }) => ({
    minSpend,
    ...(monthlyCap !== undefined ? { monthlyCap } : {}),
    benefits,
  }));
}

/** 혜택 하나를 끝맺는 말 ("5% 할인", "환율 우대", "라운지 무료", "(KB Pay)") */
const CLAUSE_END = /(?:할인|적립|캐시백|캐쉬백|포인트|마일|원|%|L|우대|면제|서비스|제공|혜택|무료|기부|\))$/;
/** 금액·비율·횟수가 들어 있으면 그 자체로 혜택 하나입니다 ("연간 최대 15만원 할인 기프트", "쿠폰 3가지 택 1") */
const CLAUSE_WITH_AMOUNT = /\d+(?:\.\d+)?\s*(?:%|원|천|만|점|P|회|가지|마일)|택\s*\d/;
/** 쉼표·플러스. "1,500원"처럼 숫자 안의 쉼표는 빼고, 앞뒤 공백까지 묶어 원래 글자 그대로 다시 붙입니다. */
const CLAUSE_SEPARATOR = /(\s*(?:\+|,(?!\d{3}))\s*)/;

/**
 * 혜택 요약을 혜택 단위로 나눕니다. 혜택을 끝맺는 말이나 금액이 있는 조각 뒤에서만 나눠
 * "마트,편의점 5%" 같은 나열은 한 혜택으로 지킵니다.
 */
function splitBenefitClauses(summary: string): string[] {
  const pieces = summary.split(CLAUSE_SEPARATOR);
  const clauses: string[] = [];
  let current = "";
  for (let i = 0; i < pieces.length; i += 2) {
    const piece = pieces[i];
    current += piece;
    const isLast = i + 1 >= pieces.length;
    if (isLast || CLAUSE_END.test(piece.trim()) || CLAUSE_WITH_AMOUNT.test(piece)) {
      clauses.push(current);
      current = "";
    } else {
      current += pieces[i + 1];
    }
  }
  return clauses;
}

/** 지출에 붙는 혜택이 아닌 문구 ("환율 100% 우대", "소득공제 30%", "대출금리 0.1% 할인") */
const NON_SPENDING_CLAUSE = /환율|수수료|공제|연말정산|금리/;

/** 카테고리를 가리키는 말이 없어도 어디서나 쓰는 혜택으로 보는 문구 ("모든 가맹점", "국내 이용금액 1%", "한도 없이 0.5%") */
const ANYWHERE_CLAUSE = /가맹점|국내외|모든|마일|기본|그\s*외|국내\s*이용|[이사]용\s*금액|어디서나|한도\s*없이|실적\s*관계\s*없이/;
/**
 * 어디서나 쓰는 혜택처럼 보여도 고른 업종이나 특정 결제 수단에서만 주는 혜택
 * ("이용금액 1위 업종 8%", "선택 영역 5%", "Apple Pay 이용 금액 10%", "카카오페이 가맹점 5%").
 * "Npay 포인트 적립"처럼 페이가 적립 수단일 뿐이면 어디서나 쓰는 혜택입니다.
 */
const NOT_ANYWHERE_CLAUSE = /1위|TOP|업종|영역|선택|택\s*\d|(?:pay|페이|페이북)\s*(?:결제|가맹점|이용)|간편\s*결제|플러스\s*가맹점/i;

/** 문구가 가리키는 카테고리. 없으면 어디서나 쓰는 혜택("모든 가맹점", "국내 이용금액")이나 마일리지 혜택만 기타(etc)로 봅니다. */
function matchClauseCategories(clause: string): CategoryId[] {
  const matched = Object.keys(KEYWORD_MAP).filter((catId) =>
    [...KEYWORD_MAP[catId], ...(BENEFIT_TEXT_KEYWORDS[catId] ?? [])].some((keyword) => matchesCategoryKeyword(clause, keyword)),
  );
  if (matched.length > 0) return matched;
  return ANYWHERE_CLAUSE.test(clause) && !NOT_ANYWHERE_CLAUSE.test(clause) ? ["etc"] : [];
}

interface ParsedRate {
  rate: number;
  /** 마일리지처럼 금액 해석 단계에서 유형이 정해진 경우 */
  type?: BenefitType;
  fixedPerUse?: number;
  usesPerMonth?: number;
}

/** 정액 할인(예: 건당 2,000원)을 카테고리별 기준 금액에 대한 비율과 월 예상 횟수로 바꿉니다. */
function fixedAmountRate(avgWon: number, category: CategoryId): ParsedRate {
  const usesPerMonth = category === "mobile" ? 1 : category === "transport" && avgWon <= 1000 ? 20 : 2;
  let baseAmount = Math.max(10000, avgWon * 2);
  if (category === "transport") {
    // 시내버스/지하철 건당 소액 정액 할인(1,000원 이하)은 기본요금 1,500원 기준,
    // KTX/SRT 등 고액 정액 할인(예: 5,000원 할인)은 50,000원 기준 적용
    baseAmount = avgWon <= 1000 ? 1500 : Math.max(50000, avgWon * 2);
  } else if (category === "mobile") {
    baseAmount = Math.max(50000, avgWon * 2); // 이동통신 평균요금 50,000원 기준
  }
  return { rate: avgWon / baseAmount, fixedPerUse: avgWon, usesPerMonth };
}

/** 금액 하나: "1만 5천", "1.5만", "5천", "1500" (쉼표는 미리 지웁니다) */
const WON_NUMBER = String.raw`\d+(?:\.\d+)?\s*(?:만(?:\s*\d+\s*천)?|천)?`;
/** 정액 혜택 금액. 뒤에 이상·미만·당·누적·이용이 오면 실적 기준이나 "X원당" 단위라 혜택 금액이 아닙니다. */
const WON_PATTERN = new RegExp(
  String.raw`(?<![\d.])(${WON_NUMBER})(?:\s*~\s*(${WON_NUMBER}))?\s*원(?!\s*(?:이상|미만|당|누적|이용))`,
);
const PER_AMOUNT_PATTERN = new RegExp(
  String.raw`(?<![\d.])(${WON_NUMBER})\s*원\s*당\s*(${WON_NUMBER})(?:\s*~\s*(${WON_NUMBER}))?\s*(?:원|포인트|P|점|(?:하나)?머니|(?=\s*(?:적립|할인|캐시백)))`,
  "i",
);
/** 마일리지 기준 금액: "1,500원당 1마일", "1천원당 2마일", "1마일/1,500원" */
const MILE_BASE_PATTERN = new RegExp(String.raw`(?<![\d.])(${WON_NUMBER})\s*원\s*당|마일\S*\s*/\s*(${WON_NUMBER})\s*원`);

/** 문구에서 할인·적립률을 읽습니다. 퍼센트 → 마일리지 → "X원당 Y원" → 리터당/정액 순서로 봅니다. */
function parseClauseRate(clause: string, category: CategoryId): ParsedRate {
  const normalized = clause.replace(/,/g, "");

  // 퍼센트 할인/적립률 (예: 5%, 0.2~2.0%, 10%)
  const percent = clause.match(/(\d+(?:\.\d+)?)\s*%/);
  if (percent) return { rate: parseFloat(percent[1]) / 100 };

  // 마일리지 적립 (예: 1,500원당 1마일 -> (1 * 15) / 1500 = 1% 적립)
  if (clause.includes("마일")) {
    const base = normalized.match(MILE_BASE_PATTERN);
    const mile = clause.match(/(\d+(?:\.\d+)?)\s*마일/);
    const wonVal = base ? (parseKoreanAmount(base[1] ?? base[2]) ?? 0) : 0;
    return wonVal > 0 && mile ? { rate: (parseFloat(mile[1]) * 15) / wonVal, type: "point" } : { rate: 0 };
  }

  // X원당 Y원/포인트 할인·적립 (예: 1,500원당 200원 할인 -> 13.33%, 2만원당 200하나머니 -> 1%)
  const perAmount = normalized.match(PER_AMOUNT_PATTERN);
  if (perAmount) {
    const baseUnitWon = parseKoreanAmount(perAmount[1]) ?? 0;
    const reward = averageKoreanAmount(perAmount[2], perAmount[3]) ?? 0;
    return { rate: baseUnitWon > 0 ? reward / baseUnitWon : 0 };
  }

  // 리터당 할인 혹은 정액 할인 (예: 200~600원, 5000원, 1만 5천원, 2~4천원)
  const won = normalized.match(WON_PATTERN);
  const avgWon = won ? averageKoreanAmount(won[1], won[2]) : null;
  if (!avgWon) return { rate: 0 };
  if (/\/L|L당|리터당/.test(clause)) return { rate: avgWon / 1500 }; // 1,500원/L 기준 (예: 60원 -> 4%)
  return fixedAmountRate(avgWon, category);
}

/** 해마다 받거나 한 번만 받는 금액("연간 최대 70만원", "매년 1~2만원", "3만원 웰컴 캐시백")은 월 혜택으로 보지 않습니다. */
const NOT_MONTHLY_AMOUNT = /연간|매년|연\s*(?:최대|\d)|웰컴|신규|최초|첫\s*(?:결제|이용|구매)/;
/** 멤버십 요금 할인 ("온라인쇼핑몰 멤버십 50% 할인"). "멤버십 최대 5% 포인트 적립"은 쇼핑 적립이라 해당하지 않습니다. */
const MEMBERSHIP_FEE_DISCOUNT = /멤버십[^%]*%\s*(?:청구\s*)?할인/;

function clauseBenefitType(clause: string, parsedType: BenefitType = "discount"): BenefitType {
  if (clause.includes("적립") || clause.includes("포인트")) return "point";
  if (clause.includes("캐시백")) return "cashback";
  return parsedType;
}

const merchantKey = (benefit: Benefit) => benefit.merchants?.join(",") ?? "";

/**
 * 같은 카테고리·같은 적용 범위(전체 또는 같은 브랜드)의 혜택이 여러 개면 가장 높은 비율만 남깁니다.
 * "커피 10%"와 "스타벅스 50%"처럼 범위가 다르면 둘 다 남겨, 계산할 때 브랜드 지출과 나머지에 나눠 적용합니다.
 */
function mergeBenefit(benefits: Benefit[], next: Benefit) {
  const existing = benefits.find((b) => b.category === next.category && merchantKey(b) === merchantKey(next));
  if (!existing) {
    benefits.push(next);
  } else if (next.rate > existing.rate) {
    existing.rate = next.rate;
    existing.type = next.type;
    existing.fixedPerUse = next.fixedPerUse;
    existing.usesPerMonth = next.usesPerMonth;
  }
}

/** 문구 끝에 "| 카드 이름"이 붙은 경우 카드 이름을 뗍니다. (카드 이름의 "엘지유플러스" 등을 혜택으로 읽지 않도록) */
function stripCardNameTail(clause: string): string {
  return clause.replace(/\s*\|.*$/, "");
}

function parseSummaryBenefits(entry: CatalogEntry): Benefit[] {
  const benefits: Benefit[] = [];
  for (const rawClause of splitBenefitClauses(entry.benefitSummary ?? "")) {
    const clause = stripCardNameTail(rawClause);
    if (isOverseasOnlyClause(clause) || NON_SPENDING_CLAUSE.test(clause)) continue;
    for (const category of matchClauseCategories(clause)) {
      const { rate: rawRate, type, fixedPerUse, usesPerMonth } = parseClauseRate(clause, category);
      // 모든 환산 비율의 상한을 1(100%) 이하로 제한
      const rate = Math.min(rawRate, 1);
      if (rate <= 0) continue;
      // 정액 혜택은 어느 지출에 붙는지 알 때만 씁니다. 카테고리 없는 금액("정액캐시백 최대 5만원")이나
      // 해마다·한 번만 받는 혜택("연간 최대 70만원", "카드이용금액 연 최대 5%")은 월 혜택 비율로 바꾸면 크게 부풀려집니다.
      if (fixedPerUse !== undefined && category === "etc") continue;
      if (NOT_MONTHLY_AMOUNT.test(clause) && (fixedPerUse !== undefined || category === "etc")) continue;
      // "온라인쇼핑몰 멤버십 50% 할인"은 멤버십 요금 할인이라 쇼핑 지출에 붙지 않습니다.
      if (category === "onlineShopping" && MEMBERSHIP_FEE_DISCOUNT.test(clause)) continue;
      const merchants = clauseMerchants(clause, category);
      mergeBenefit(benefits, {
        category,
        type: clauseBenefitType(clause, type),
        rate,
        // 카드사 설명에서 찾은 월 한도, 없으면 기본 한도
        capPerMonth: entry.categoryCaps?.[category] ?? DEFAULT_CATEGORY_CAP,
        description: clause.trim(),
        ...(fixedPerUse !== undefined && { fixedPerUse }),
        ...(usesPerMonth !== undefined && { usesPerMonth }),
        ...(merchants && { merchants }),
      });
    }
  }
  return benefits;
}

export function catalogEntryToCard(entry: CatalogEntry): Card {
  const benefits = parseSummaryBenefits(entry);

  // 매칭된 혜택이 전혀 없을 때 기본 baseline 혜택(0.7% 일반 할인) 부여 및 추정 플래그 표시
  const hasFallbackBenefitOnly = benefits.length === 0;
  if (hasFallbackBenefitOnly) {
    benefits.push({
      category: "etc",
      type: "discount",
      rate: 0.007,
      capPerMonth: 5000,
      isFallback: true,
      description: entry.benefitSummary || "기본 혜택",
    });
  }

  return {
    id: `catalog-${entry.sourceId}`,
    name: entry.name,
    issuer: entry.issuer,
    cardType: entry.category === "체크" ? "check" : "credit",
    annualFee: entry.annualFee || 0,
    excludedCategories: [],
    hasFallbackBenefitOnly,
    tiers: buildTiers(entry, benefits),
  };
}
