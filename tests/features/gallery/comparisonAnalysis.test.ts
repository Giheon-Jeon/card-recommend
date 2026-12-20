import { describe, expect, it } from "vitest";
import type { CatalogEntry } from "@/types/catalog";
import { analyzeComparison } from "@/features/gallery/comparisonAnalysis";

const card = (sourceId: number, annualFee: number, benefitSummary: string): CatalogEntry => ({
  sourceId,
  sourceUrl: "",
  name: `카드${sourceId}`,
  issuer: "테스트카드",
  category: "신용",
  annualFee,
  benefitSummary,
});

describe("analyzeComparison", () => {
  it("빈 목록이면 최고 순혜택 0, 최단 회수 기간 null, 카테고리 최고 혜택률 0이다", () => {
    const result = analyzeComparison([]);
    expect(result.cards).toEqual([]);
    expect(result.maxNetBenefit).toBe(0);
    expect(result.bestBreakEvenMonths).toBeNull();
    expect(result.bestRateOf("dining")).toBe(0);
  });

  it("카드별 순혜택 중 최댓값과 카테고리별 최고 혜택률을 구한다", () => {
    const result = analyzeComparison([
      card(1, 0, "전가맹점 1% 할인"),
      card(2, 10000, "전가맹점 2% 할인"),
    ]);
    expect(result.cards).toHaveLength(2);
    expect(result.maxNetBenefit).toBe(Math.max(...result.cards.map((c) => c.bep.annualNetBenefit)));
    for (const { benefitMap } of result.cards) {
      for (const [category, benefit] of benefitMap) {
        expect(result.bestRateOf(category)).toBeGreaterThanOrEqual(benefit.rate);
      }
    }
  });

  it("브랜드 한정 혜택은 대표 혜택과 따로 보여 주고, 최고 혜택은 실효 혜택률로 고른다", () => {
    const result = analyzeComparison([card(1, 0, "커피 10% 할인, 스타벅스 50% 할인"), card(2, 0, "커피 20% 할인")]);
    const [mixed, plain] = result.cards;
    expect(mixed.benefitMap.get("cafe")?.rate).toBe(0.1);
    expect(mixed.extraBenefits.get("cafe")?.[0]).toMatchObject({ rate: 0.5, merchants: ["스타벅스"] });
    // 스타벅스 30%(추정) × 50% + 나머지 70% × 10% = 22%
    expect(mixed.effectiveRates.get("cafe")).toBeCloseTo(0.22);
    expect(plain.effectiveRates.get("cafe")).toBeCloseTo(0.2);
    expect(result.bestRateOf("cafe")).toBeCloseTo(0.22);
  });
});
