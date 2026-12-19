import { describe, expect, it } from "vitest";
import type { Card } from "@/types/card";
import type { MonthlySnapshot } from "@/lib/spending/spendingHistory";
import { buildPaymentGuide, pickGuideSpending } from "@/lib/my-cards/paymentGuide";

const card = (id: string, minSpend: number, benefits: Card["tiers"][number]["benefits"], monthlyCap?: number): Card => ({
  id,
  name: id,
  issuer: "테스트",
  cardType: "credit",
  annualFee: 10000,
  tiers: [{ minSpend, monthlyCap, benefits }],
});

describe("결제 가이드에 쓸 지출", () => {
  const snap = (month: string, cafe: number): MonthlySnapshot => ({ month, spending: { cafe }, totalSpend: cafe, cards: [], savedAt: "" });

  it("시뮬레이터 지출을 먼저 쓰고, 없으면 최근 3개월 평균", () => {
    expect(pickGuideSpending({ cafe: 50000 }, [snap("2026-11", 10000)])).toEqual({ spending: { cafe: 50000 }, source: "simulator" });
    expect(pickGuideSpending({ cafe: 0 }, [snap("2026-08", 900000), snap("2026-11", 30000), snap("2026-10", 60000), snap("2026-09", 90000)])).toEqual({
      spending: { cafe: 60000 },
      source: "history",
      months: 3,
    });
    expect(pickGuideSpending({ cafe: 0 }, [])).toBeNull();
  });
});

describe("내 카드 결제 가이드", () => {
  it("카테고리마다 혜택이 큰 카드로 나누고, 한 카드로만 쓸 때와 비교한다", () => {
    const cafeCard = card("카페", 0, [{ category: "cafe", type: "discount", rate: 0.2 }]);
    const martCard = card("마트", 0, [{ category: "mart", type: "discount", rate: 0.1 }]);
    const guide = buildPaymentGuide([cafeCard, martCard], { cafe: 50000, mart: 200000 })!;
    expect(guide.rows.map((r) => [r.card.id, r.categories.map((c) => c.category)])).toEqual([
      ["마트", ["mart"]],
      ["카페", ["cafe"]],
    ]);
    expect(guide.totalBenefit).toBe(30000);
    expect(guide.singleBest).toEqual({ card: martCard, benefit: 20000 });
    expect(guide.gain).toBe(10000);
  });

  it("한 카드에 몰려 월 통합 한도를 넘으면 다른 카드로 나눈다", () => {
    const capped = card("한도", 0, [
      { category: "cafe", type: "discount", rate: 0.2 },
      { category: "dining", type: "discount", rate: 0.2 },
    ], 5000);
    const steady = card("무한도", 0, [
      { category: "cafe", type: "discount", rate: 0.1 },
      { category: "dining", type: "discount", rate: 0.1 },
    ]);
    // 모두 한도 카드: 5천원, 모두 무한도 카드: 1만 2,500원, 카페만 한도 카드: 5천원 + 1만원
    const guide = buildPaymentGuide([capped, steady], { cafe: 25000, dining: 100000 })!;
    expect(guide.totalBenefit).toBe(15000);
    expect(guide.rows.find((r) => r.card.id === "한도")!.categories.map((c) => c.category)).toEqual(["cafe"]);
  });

  it("실적을 채워야 혜택이 생기는 카드는 여러 카테고리를 한꺼번에 옮겨서라도 채운다", () => {
    // 실적 30만원을 채우면 카페 30%를 주는 카드. 마트·온라인쇼핑을 함께 옮겨야 실적을 채웁니다.
    const needsSpend = card("실적카드", 300000, [{ category: "cafe", type: "discount", rate: 0.3 }]);
    const plain = card("기본카드", 0, [
      { category: "cafe", type: "discount", rate: 0.01 },
      { category: "mart", type: "discount", rate: 0.01 },
      { category: "onlineShopping", type: "discount", rate: 0.01 },
      { category: "dining", type: "discount", rate: 0.1 },
    ]);
    const guide = buildPaymentGuide([needsSpend, plain], { cafe: 50000, mart: 125000, onlineShopping: 125000, dining: 150000 })!;
    const row = guide.rows.find((r) => r.card.id === "실적카드")!;
    expect(row.progress.status).not.toBe("unmet");
    expect(row.categories.map((c) => c.category).sort()).toEqual(["cafe", "mart", "onlineShopping"]);
    // 실적카드 카페 1만 5천원 + 기본카드 외식 1만 5천원 (한 카드로는 기본카드 1만 8천원이 최대)
    expect(guide.totalBenefit).toBe(30000);
    expect(guide.singleBest.card.id).toBe("기본카드");
    expect(guide.gain).toBe(12000);
  });

  it("쓰지 않아도 되는 카드는 뒤로 보내고, 카드 한 장이어도 동작한다", () => {
    const good = card("좋은", 0, [{ category: "cafe", type: "discount", rate: 0.2 }]);
    const useless = card("쓸모없는", 0, [{ category: "gas", type: "discount", rate: 0.1 }]);
    const guide = buildPaymentGuide([useless, good], { cafe: 50000 })!;
    expect(guide.rows.map((r) => [r.card.id, r.spend])).toEqual([["좋은", 50000], ["쓸모없는", 0]]);
    expect(buildPaymentGuide([good], { cafe: 50000 })!.totalBenefit).toBe(10000);
    expect(buildPaymentGuide([], { cafe: 50000 })).toBeNull();
    expect(buildPaymentGuide([good], { cafe: 0 })).toBeNull();
  });
});
