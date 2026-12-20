import type { CatalogEntry } from "@/types/catalog";
import type { Benefit, CategoryId } from "@/types/card";
import { catalogEntryToCard } from "@/lib/catalog/cardConverter";
import {
  analyzeBreakEven,
  computeCategoryBenefit,
  estimateMonthlyBenefitFromCard,
  groupBenefitsByCategory,
  type BreakEvenAnalysis,
} from "@/lib/benefits/benefitCalculator";

export interface ComparedCard {
  card: CatalogEntry;
  /** 카테고리별 기본 등급의 대표 혜택 (카테고리 전체 혜택 우선, 없으면 브랜드 한정 혜택 중 가장 높은 것) */
  benefitMap: Map<string, Benefit>;
  /** 대표 혜택 말고 따로 있는 브랜드 한정 혜택 (예: "커피 10%" 카드의 "스타벅스 50%") */
  extraBenefits: Map<string, Benefit[]>;
  /** 카테고리별 실효 혜택률. 브랜드 한정 혜택은 그 브랜드 지출 비중(기본 추정)만큼만 반영 */
  effectiveRates: Map<string, number>;
  bep: BreakEvenAnalysis;
}

export interface ComparisonAnalysis {
  cards: ComparedCard[];
  /** 비교 카드 중 가장 큰 연간 순혜택 */
  maxNetBenefit: number;
  /** 비교 카드 중 가장 짧은 연회비 회수 기간(개월). 회수 가능한 카드가 없으면 null */
  bestBreakEvenMonths: number | null;
  /** 카테고리별 최고 실효 혜택률 */
  bestRateOf: (categoryId: CategoryId | string) => number;
}

/** 실효 혜택률을 구할 때 쓰는 기준 지출 */
const RATE_BASIS = 100000;

/** 비교할 카드들의 혜택을 파싱하고 순혜택·손익분기점·카테고리별 최고 혜택률을 계산합니다. */
export function analyzeComparison(entries: CatalogEntry[]): ComparisonAnalysis {
  const cards = entries.map((card) => {
    const parsed = catalogEntryToCard(card);
    const benefitMap = new Map<string, Benefit>();
    const extraBenefits = new Map<string, Benefit[]>();
    const effectiveRates = new Map<string, number>();
    for (const [category, benefits] of groupBenefitsByCategory(parsed.tiers[0]?.benefits ?? [])) {
      const ordered = [...benefits].sort(
        (a, b) => Number(Boolean(a.merchants?.length)) - Number(Boolean(b.merchants?.length)) || b.rate - a.rate,
      );
      benefitMap.set(category, ordered[0]);
      if (ordered.length > 1) extraBenefits.set(category, ordered.slice(1));
      effectiveRates.set(
        category,
        computeCategoryBenefit(benefits, RATE_BASIS, undefined, { applyCaps: false }).amount / RATE_BASIS,
      );
    }
    const bep = analyzeBreakEven(estimateMonthlyBenefitFromCard(parsed), card.annualFee || 0);
    return { card, benefitMap, extraBenefits, effectiveRates, bep };
  });

  const months = cards.map((c) => c.bep.breakEvenMonths).filter((m): m is number => m !== null);

  return {
    cards,
    maxNetBenefit: cards.length > 0 ? Math.max(...cards.map((c) => c.bep.annualNetBenefit)) : 0,
    bestBreakEvenMonths: months.length > 0 ? Math.min(...months) : null,
    bestRateOf: (categoryId) => Math.max(0, ...cards.map((c) => c.effectiveRates.get(categoryId) ?? 0)),
  };
}
