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
  fetchedAt: "",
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
});
