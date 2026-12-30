import { describe, expect, it } from "vitest";
import type { Card } from "@/types/card";
import {
  BASE_SPENDING_WEIGHTS,
  buildSpendingFromAnswers,
  filterCardsByAnswers,
  recommendByAnswers,
  type QuickAnswers,
} from "@/lib/recommendation/quickRecommend";
import { getRecommendableCatalogCards } from "@/lib/catalog/recommendableCards";
import { catalogCards } from "@/lib/catalog/loadCatalog";
import categories from "../../../data/categories.json";

const categoryIds = categories.map((c) => c.id);
const sum = (profile: Record<string, number>) => Object.values(profile).reduce((a, b) => a + b, 0);

const makeCard = (id: string, overrides: Partial<Card>, category: string, rate: number): Card => ({
  id,
  name: id,
  issuer: "테스트",
  cardType: "credit",
  annualFee: 0,
  tiers: [{ minSpend: 300000, benefits: [{ category, type: "discount", rate, capPerMonth: 20000 }] }],
  ...overrides,
});

describe("질문형 추천", () => {
  it("기본 비율의 합은 1이다", () => {
    expect(sum(BASE_SPENDING_WEIGHTS)).toBeCloseTo(1, 5);
  });

  it("고른 곳이 없으면 사용액을 기본 비율대로 나눈다", () => {
    const profile = buildSpendingFromAnswers({ monthlySpend: 1_000_000, focus: [] }, categoryIds);
    expect(profile.dining).toBe(150_000);
    expect(profile.etc).toBe(250_000);
    expect(sum(profile)).toBe(1_000_000);
  });

  it("주로 쓰는 곳에 사용액의 절반을 더 나눠 준다", () => {
    const profile = buildSpendingFromAnswers({ monthlySpend: 1_000_000, focus: ["cafe", "transport"] }, categoryIds);
    // 카페: 기본 5%의 절반(25,000) + 몰아 주는 50%의 절반(250,000)
    expect(profile.cafe).toBe(275_000);
    expect(profile.transport).toBe(285_000);
    expect(profile.cafe).toBeGreaterThan(profile.dining);
    expect(Math.abs(sum(profile) - 1_000_000)).toBeLessThanOrEqual(5_000);
  });

  it("없는 카테고리와 네 번째 이후 선택은 무시한다", () => {
    const profile = buildSpendingFromAnswers(
      { monthlySpend: 600_000, focus: ["unknown", "cafe", "gas", "mart", "dining"] },
      categoryIds,
    );
    // 유효한 앞의 세 곳(카페·주유·마트)만 몰아 받고, 외식은 기본 비율 몫만 받습니다.
    expect(profile.cafe).toBe(115_000); // 600,000 × (5% × 0.5 + 50% ÷ 3)
    expect(profile.dining).toBe(45_000); // 600,000 × 15% × 0.5
  });

  it("연회비 한도와 카드 종류로 거른다", () => {
    const cards = [
      makeCard("free-credit", {}, "cafe", 0.1),
      makeCard("paid-credit", { annualFee: 30000 }, "cafe", 0.1),
      makeCard("free-check", { cardType: "check" }, "cafe", 0.1),
    ];
    expect(filterCardsByAnswers(cards, { maxAnnualFee: 10000, cardType: "credit" }).map((c) => c.id)).toEqual(["free-credit"]);
    expect(filterCardsByAnswers(cards, { maxAnnualFee: null, cardType: "any" })).toHaveLength(3);
    expect(filterCardsByAnswers(cards, { maxAnnualFee: 0, cardType: "check" }).map((c) => c.id)).toEqual(["free-check"]);
  });

  it("주로 쓰는 곳 혜택이 큰 카드를 먼저 추천하고, 실적 미달 카드는 뺀다", () => {
    const cards = [
      makeCard("cafe-card", {}, "cafe", 0.1),
      makeCard("gas-card", {}, "gas", 0.1),
      makeCard("high-min", { tiers: [{ minSpend: 2_000_000, benefits: [{ category: "cafe", type: "discount", rate: 0.5 }] }] }, "cafe", 0.5),
    ];
    const answers: QuickAnswers = { monthlySpend: 800_000, focus: ["cafe"], maxAnnualFee: null, cardType: "any" };
    const { spending, picks } = recommendByAnswers(cards, answers, categoryIds);
    expect(sum(spending)).toBeGreaterThan(0);
    expect(picks.map((p) => p.evaluation.card.id)).toEqual(["cafe-card", "gas-card"]);
    expect(picks[0].topCategories[0].category).toBe("cafe");
  });

  it("추천 대상에는 단종 카드가 없다", () => {
    const ids = new Set(getRecommendableCatalogCards().map((c) => c.id));
    const discontinued = catalogCards.filter((e) => e.discontinued);
    expect(discontinued.length).toBeGreaterThan(0);
    expect(discontinued.some((e) => ids.has(`catalog-${e.sourceId}`))).toBe(false);
  });

  it("실제 카탈로그로 세 장을 추천한다", () => {
    const answers: QuickAnswers = { monthlySpend: 1_000_000, focus: ["dining", "onlineShopping"], maxAnnualFee: 30000, cardType: "credit" };
    const { picks } = recommendByAnswers(getRecommendableCatalogCards(), answers, categoryIds);
    expect(picks).toHaveLength(3);
    for (const pick of picks) {
      expect(pick.evaluation.card.annualFee).toBeLessThanOrEqual(30000);
      expect(pick.evaluation.card.cardType).toBe("credit");
      expect(pick.evaluation.netMonthlyBenefit).toBeGreaterThan(0);
    }
    expect(picks[0].evaluation.netMonthlyBenefit).toBeGreaterThanOrEqual(picks[2].evaluation.netMonthlyBenefit);
  });
});

