import type { Card, Benefit, BenefitType, CategoryId, PerformanceTier } from "@/types/card";
import type { CatalogEntry } from "@/types/catalog";
import { KEYWORD_MAP, matchesCategoryKeyword } from "@/lib/catalog/categoryKeywords";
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
const OVERSEAS_ONLY = /해외|일본|중국|미국|베트남|태국|대만|홍콩|유럽|국외|괌|사이판|싱가포르|필리핀/;
export function isOverseasOnlyClause(clause: string): boolean {
  return OVERSEAS_ONLY.test(clause) && !/국내|\//.test(clause);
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

/** 혜택 요약을 혜택 단위로 나눕니다. 혜택 유형 키워드 뒤의 쉼표·플러스에서만 나눠 "마트,편의점" 같은 나열은 지킵니다. */
function splitBenefitClauses(summary: string): string[] {
  return summary.split(/(?<=(?:할인|적립|캐시백|포인트|마일|원|%|L))\s*[,+]\s*/);
}

/** 문구가 가리키는 카테고리. 없으면 "모든/전국/국내외 가맹점"이나 마일리지 혜택만 기타(etc)로 봅니다. */
function matchClauseCategories(clause: string): CategoryId[] {
  const matched = Object.entries(KEYWORD_MAP)
    .filter(([, keywords]) => keywords.some((keyword) => matchesCategoryKeyword(clause, keyword)))
    .map(([catId]) => catId as CategoryId);
  if (matched.length > 0) return matched;
  return /가맹점|전국|국내외|모든|마일/.test(clause) ? ["etc"] : [];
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

/** 문구에서 할인·적립률을 읽습니다. 퍼센트 → 마일리지 → "X원당 Y원" → 리터당/정액 순서로 봅니다. */
function parseClauseRate(clause: string, category: CategoryId): ParsedRate {
  const normalized = clause.replace(/,/g, "");

  // 퍼센트 할인/적립률 (예: 5%, 0.2~2.0%, 10%)
  const percent = clause.match(/(\d+(?:\.\d+)?)\s*%/);
  if (percent) return { rate: parseFloat(percent[1]) / 100 };

  // 마일리지 적립 (예: 1,500원당 1마일 -> (1 * 15) / 1500 = 1% 적립)
  if (clause.includes("마일")) {
    const won = normalized.match(/(\d+)\s*원당/);
    const mile = clause.match(/(\d+(?:\.\d+)?)\s*마일/);
    const wonVal = won ? parseFloat(won[1]) : 0;
    return wonVal > 0 && mile ? { rate: (parseFloat(mile[1]) * 15) / wonVal, type: "point" } : { rate: 0 };
  }

  // X원당 Y원/포인트 할인·적립 (예: 1,500원당 200원 할인 -> 13.33%)
  const perAmount = normalized.match(/(\d+)\s*원당\s*(\d+(?:\.\d+)?)\s*(?:원|포인트|P|점)/i);
  if (perAmount) {
    const baseUnitWon = parseFloat(perAmount[1]);
    return { rate: baseUnitWon > 0 ? parseFloat(perAmount[2]) / baseUnitWon : 0 };
  }

  // 리터당 할인 혹은 정액 할인 (예: 200~600원, 5000원)
  const won = normalized.match(/(\d+)\s*(?:~\s*(\d+))?\s*원/);
  if (!won) return { rate: 0 };
  const minWon = parseInt(won[1], 10);
  const avgWon = (minWon + (won[2] ? parseInt(won[2], 10) : minWon)) / 2;
  if (/\/L|L당|리터당/.test(clause)) return { rate: avgWon / 1500 }; // 1,500원/L 기준 (예: 60원 -> 4%)
  return fixedAmountRate(avgWon, category);
}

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
    if (isOverseasOnlyClause(clause)) continue;
    for (const category of matchClauseCategories(clause)) {
      const { rate: rawRate, type, fixedPerUse, usesPerMonth } = parseClauseRate(clause, category);
      // 모든 환산 비율의 상한을 1(100%) 이하로 제한
      const rate = Math.min(rawRate, 1);
      if (rate <= 0) continue;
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
