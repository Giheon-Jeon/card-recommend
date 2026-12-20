import { describe, expect, it } from "vitest";
import {
  DEFAULT_MERCHANT_SHARE,
  estimateMonthlyBenefitFromCard,
  evaluateCard,
  merchantEligibleSpend,
} from "@/lib/benefits/benefitCalculator";
import { getCardBestBenefit, recommendPortfolios } from "@/lib/benefits/portfolioRecommender";
import { rankCards } from "@/lib/benefits/recommender";
import { buildPaymentGuide } from "@/lib/my-cards/paymentGuide";
import type { Benefit, Card } from "@/types/card";

const makeCard = (id: string, benefits: Benefit[], annualFee = 0): Card => ({
  id,
  name: id,
  issuer: "테스트",
  cardType: "credit",
  annualFee,
  tiers: [{ minSpend: 0, benefits }],
});

const starbucks50: Benefit = { category: "cafe", type: "discount", rate: 0.5, merchants: ["스타벅스"] };
const coffee10: Benefit = { category: "cafe", type: "discount", rate: 0.1 };

describe("브랜드 한정 혜택 계산", () => {
  it("브랜드 지출을 입력하지 않으면 카테고리 지출의 기본 비율에만 적용한다", () => {
    const result = evaluateCard(makeCard("sb", [starbucks50]), { cafe: 100000 }, false);
    expect(result.totalMonthlyBenefit).toBe(100000 * DEFAULT_MERCHANT_SHARE * 0.5);
    expect(result.breakdown[0]).toMatchObject({ category: "cafe", merchantLimited: true, merchantAssumed: true });
  });

  it("입력한 브랜드 지출에만 적용한다", () => {
    const result = evaluateCard(makeCard("sb", [starbucks50]), { cafe: 100000 }, false, { 스타벅스: 60000 });
    expect(result.totalMonthlyBenefit).toBe(30000);
    expect(result.breakdown[0].merchantAssumed).toBeUndefined();
  });

  it("브랜드 지출이 0원이면 혜택도 없다", () => {
    const result = evaluateCard(makeCard("sb", [starbucks50]), { cafe: 100000 }, false, { 스타벅스: 0 });
    expect(result.totalMonthlyBenefit).toBe(0);
  });

  it("브랜드 지출은 카테고리 지출을 넘지 않는다", () => {
    const result = evaluateCard(makeCard("sb", [starbucks50]), { cafe: 20000 }, false, { 스타벅스: 90000 });
    expect(result.totalMonthlyBenefit).toBe(10000);
  });

  it("브랜드 혜택과 카테고리 전체 혜택이 함께 있으면 브랜드 지출과 나머지에 나눠 적용한다", () => {
    const card = makeCard("mix", [coffee10, starbucks50]);
    // 스타벅스 40,000 × 50% + 나머지 60,000 × 10%
    const result = evaluateCard(card, { cafe: 100000 }, false, { 스타벅스: 40000 });
    expect(result.totalMonthlyBenefit).toBe(26000);
    expect(result.breakdown).toHaveLength(1);
  });

  it("다른 브랜드에 입력한 금액을 뺀 나머지만 추정에 쓴다", () => {
    // 카페 100,000 중 투썸에 90,000 → 스타벅스 추정은 30,000이 아니라 남은 10,000
    expect(merchantEligibleSpend(starbucks50, 100000, { 투썸플레이스: 90000 }).spend).toBe(10000);
    expect(merchantEligibleSpend(starbucks50, 100000, {}).spend).toBe(30000);
  });

  it("브랜드 지출이 다르면 캐시 결과도 다르다", () => {
    const card = makeCard("cache", [starbucks50]);
    const a = evaluateCard(card, { cafe: 100000 }, true, { 스타벅스: 10000 });
    const b = evaluateCard(card, { cafe: 100000 }, true, { 스타벅스: 80000 });
    expect(a.totalMonthlyBenefit).toBe(5000);
    expect(b.totalMonthlyBenefit).toBe(40000);
  });

  it("카탈로그 대표 혜택 추정도 브랜드 한정 혜택을 기본 비율로 본다", () => {
    const card = makeCard("est", [starbucks50]);
    expect(estimateMonthlyBenefitFromCard(card, 100000)).toBe(15000);
  });
});

describe("브랜드 한정 혜택과 추천", () => {
  const starbucksCard = makeCard("스타벅스카드", [starbucks50]);
  const coffeeCard = makeCard("커피카드", [{ ...coffee10, rate: 0.2 }]);

  it("실효 혜택률은 브랜드 비중만큼만 반영한다", () => {
    expect(getCardBestBenefit(starbucksCard, "cafe").rate).toBeCloseTo(0.15);
    expect(getCardBestBenefit(starbucksCard, "cafe", undefined, 100000, { 스타벅스: 80000 }).rate).toBeCloseTo(0.4);
  });

  it("스타벅스를 거의 안 가면 카페 전체 할인 카드가 앞선다", () => {
    const ranked = rankCards([starbucksCard, coffeeCard], { cafe: 100000 }, { merchantSpending: { 스타벅스: 5000 } });
    expect(ranked[0].card.id).toBe("커피카드");
  });

  it("스타벅스를 많이 가면 스타벅스 카드가 앞선다", () => {
    const ranked = rankCards([starbucksCard, coffeeCard], { cafe: 100000 }, { merchantSpending: { 스타벅스: 80000 } });
    expect(ranked[0].card.id).toBe("스타벅스카드");
  });

  it("조합 추천과 결제 가이드도 브랜드 지출을 반영한다", () => {
    const martCard = makeCard("마트카드", [{ category: "mart", type: "discount", rate: 0.1 }]);
    const cards = [starbucksCard, coffeeCard, martCard];
    const spending = { cafe: 100000, mart: 100000 };
    const merchantSpending = { 스타벅스: 80000 };

    const { pair } = recommendPortfolios(cards, spending, { merchantSpending });
    expect(pair?.cards.map((c) => c.id).sort()).toEqual(["마트카드", "스타벅스카드"]);
    expect(pair?.totalMonthlyBenefit).toBe(40000 + 10000);

    const guide = buildPaymentGuide(cards, spending, merchantSpending);
    expect(guide?.totalBenefit).toBe(50000);
  });
});
