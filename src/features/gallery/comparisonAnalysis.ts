import type { CatalogEntry } from "@/types/catalog";
import type { Benefit, CategoryId } from "@/types/card";
import { catalogEntryToCard } from "@/lib/catalog/cardConverter";
import { analyzeBreakEven, estimateMonthlyBenefitFromCard, type BreakEvenAnalysis } from "@/lib/benefits/benefitCalculator";

export interface ComparedCard {
  card: CatalogEntry;
  /** 카테고리별 기본 등급 혜택 */
  benefitMap: Map<string, Benefit>;
  bep: BreakEvenAnalysis;
}

export interface ComparisonAnalysis {
  cards: ComparedCard[];
  /** 비교 카드 중 가장 큰 연간 순혜택 */
  maxNetBenefit: number;
  /** 비교 카드 중 가장 짧은 연회비 회수 기간(개월). 회수 가능한 카드가 없으면 null */
  bestBreakEvenMonths: number | null;
  /** 카테고리별 최고 혜택률 */
  bestRateOf: (categoryId: CategoryId | string) => number;
}

/** 비교할 카드들의 혜택을 파싱하고 순혜택·손익분기점·카테고리별 최고 혜택률을 계산합니다. */
export function analyzeComparison(entries: CatalogEntry[]): ComparisonAnalysis {
  const cards = entries.map((card) => {
    const parsed = catalogEntryToCard(card);
    const benefitMap = new Map<string, Benefit>((parsed.tiers[0]?.benefits ?? []).map((b) => [b.category, b]));
    const bep = analyzeBreakEven(estimateMonthlyBenefitFromCard(parsed), card.annualFee || 0);
    return { card, benefitMap, bep };
  });

  const months = cards.map((c) => c.bep.breakEvenMonths).filter((m): m is number => m !== null);

  return {
    cards,
    maxNetBenefit: cards.length > 0 ? Math.max(...cards.map((c) => c.bep.annualNetBenefit)) : 0,
    bestBreakEvenMonths: months.length > 0 ? Math.min(...months) : null,
    bestRateOf: (categoryId) => Math.max(0, ...cards.map((c) => c.benefitMap.get(categoryId)?.rate ?? 0)),
  };
}
