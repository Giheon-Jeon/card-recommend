import { describe, expect, it } from "vitest";
import { evaluateCombination, recommendPortfolios, refinePortfolio } from "@/lib/benefits/portfolioRecommender";
import type { Card } from "@/types/card";

// 혜택률은 높지만 월 통합 한도가 5천원인 카드
const capped: Card = {
  id: "capped",
  name: "한도 작은 카드",
  issuer: "테스트",
  cardType: "credit",
  annualFee: 0,
  tiers: [
    {
      minSpend: 0,
      monthlyCap: 5000,
      benefits: [
        { category: "cafe", type: "discount", rate: 0.2 },
        { category: "dining", type: "discount", rate: 0.2 },
      ],
    },
  ],
};
const steady: Card = {
  id: "steady",
  name: "한도 없는 카드",
  issuer: "테스트",
  cardType: "credit",
  annualFee: 0,
  tiers: [
    {
      minSpend: 0,
      benefits: [
        { category: "cafe", type: "discount", rate: 0.1 },
        { category: "dining", type: "discount", rate: 0.1 },
        { category: "transport", type: "discount", rate: 0.05 },
      ],
    },
  ],
};
const spending = { cafe: 100000, dining: 100000, transport: 100000 };

describe("카드 조합의 월 통합 한도", () => {
  it("카드별 혜택에 구간별 월 통합 한도를 적용한다", () => {
    const portfolio = evaluateCombination([capped, steady], spending)!;
    const cappedCard = portfolio.cardAllocations.find((a) => a.card.id === "capped")!;
    // 혜택률만 보면 카페·외식 모두 한도 작은 카드로 가고, 4만원이 아니라 한도인 5천원만 받습니다.
    expect(cappedCard.assignedCategories.sort()).toEqual(["cafe", "dining"]);
    expect(cappedCard.monthlyBenefit).toBe(5000);
    expect(portfolio.totalMonthlyBenefit).toBe(10000);
    const shown = portfolio.categoryAssignments.filter((a) => a.assignedCard.id === "capped");
    expect(shown.reduce((sum, a) => sum + a.benefitAmount, 0)).toBeCloseTo(5000);
  });

  it("한도가 찬 카드에서 다른 카드로 옮기는 게 이득이면 배분을 고친다", () => {
    const refined = refinePortfolio(evaluateCombination([capped, steady], spending)!);
    expect(refined.totalMonthlyBenefit).toBe(20000);
    expect(refined.cardAllocations.find((a) => a.card.id === "capped")!.assignedCategories).toHaveLength(1);
  });

  it("조합 추천은 다듬은 배분으로 고른다", () => {
    const { pair } = recommendPortfolios([capped, steady], spending);
    expect(pair?.totalMonthlyBenefit).toBe(20000);
  });
});
