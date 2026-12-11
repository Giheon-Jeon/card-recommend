import { describe, it, expect } from "vitest";
import { analyzeCardSwitch, compareCategoryBenefits } from "@/lib/benefits/cardSwitchAnalyzer";
import { evaluateCard } from "@/lib/benefits/benefitCalculator";
import type { Card } from "@/types/card";

const card = (id: string, annualFee: number, benefits: Card["tiers"][number]["benefits"]): Card => ({
  id,
  name: id,
  issuer: "테스트",
  cardType: "credit",
  annualFee,
  tiers: [{ minSpend: 0, benefits }],
});

// 기준: 연회비 12,000원, 카페 10% / 후보: 연회비 24,000원, 카페 20% + 교통 10%
const base = card("base", 12000, [{ category: "cafe", type: "discount", rate: 0.1 }]);
const candidate = card("cand", 24000, [
  { category: "cafe", type: "discount", rate: 0.2 },
  { category: "transport", type: "discount", rate: 0.1 },
]);
const spending = { cafe: 100000, transport: 50000 };

describe("cardSwitchAnalyzer (#145)", () => {
  it("월 혜택 차이·연회비 차이로 연간/첫해 순이익과 손익분기를 계산해야 한다", () => {
    const a = analyzeCardSwitch(base, candidate, spending);
    expect(a.monthlyBenefitDelta).toBe(15000); // 25,000 - 10,000
    expect(a.annualFeeDelta).toBe(12000); // 24,000 - 12,000 (기준 카드 해지)
    expect(a.annualNetDelta).toBe(168000); // 15,000 × 12 - 12,000
    expect(a.firstYearNetDelta).toBe(168000);
    expect(a.upfrontCost).toBe(24000);
    expect(a.monthlyGain).toBe(16000); // 15,000 + 기준 연회비 1,000/월
    expect(a.breakEvenMonths).toBe(1.5);
    expect(a.verdict).toBe("switch");
    expect(a.gains.map((g) => [g.category, g.delta])).toEqual([
      ["cafe", 10000],
      ["transport", 5000],
    ]);
    expect(a.losses).toEqual([]);
  });

  it("기준 카드를 유지하면 기준 카드 연회비 절감을 반영하지 않아야 한다", () => {
    const a = analyzeCardSwitch(base, candidate, spending, { keepBaseCard: true });
    expect(a.annualFeeDelta).toBe(24000);
    expect(a.annualNetDelta).toBe(156000);
    expect(a.breakEvenMonths).toBe(1.6);
  });

  it("발급 캐시백과 첫해 연회비 면제는 첫해 순이익과 발급 비용에만 반영해야 한다", () => {
    const bonus = analyzeCardSwitch(base, candidate, spending, { signupBonus: 30000 });
    expect(bonus.firstYearNetDelta).toBe(198000);
    expect(bonus.annualNetDelta).toBe(168000);
    expect(bonus.upfrontCost).toBe(0);
    expect(bonus.breakEvenMonths).toBe(0);

    const waived = analyzeCardSwitch(base, candidate, spending, { firstYearFeeWaived: true });
    expect(waived.firstYearNetDelta).toBe(192000);
    expect(waived.upfrontCost).toBe(0);
  });

  it("교체 시 손해면 교체 비권장(keep)과 회수 불가로 판정해야 한다", () => {
    const worse = card("worse", 30000, [{ category: "gas", type: "discount", rate: 0.05 }]);
    const a = analyzeCardSwitch(base, worse, spending);
    expect(a.annualNetDelta).toBeLessThan(0);
    expect(a.verdict).toBe("keep");
    expect(a.breakEvenMonths).toBeNull();
    expect(a.losses[0]).toMatchObject({ category: "cafe", delta: -10000 });
  });

  it("첫해만 이득이거나 2년차부터만 이득이면 조건부(caution)로 판정해야 한다", () => {
    // 월 +500원, 연회비 +12,000원 → 매년 -6,000원이지만 캐시백 10,000원으로 첫해 +4,000원
    const slight = card("slight", 24000, [{ category: "cafe", type: "discount", rate: 0.105 }]);
    const a = analyzeCardSwitch(base, slight, spending, { signupBonus: 10000 });
    expect(a.annualNetDelta).toBe(-6000);
    expect(a.firstYearNetDelta).toBe(4000);
    expect(a.verdict).toBe("caution");
  });

  it("음수·NaN 옵션은 0으로 취급해야 한다", () => {
    const a = analyzeCardSwitch(base, candidate, spending, { signupBonus: Number.NaN });
    expect(a.firstYearNetDelta).toBe(a.annualNetDelta);
    const b = analyzeCardSwitch(base, candidate, spending, { signupBonus: -5000 });
    expect(b.upfrontCost).toBe(24000);
  });

  it("카테고리별 혜택 차이는 한쪽에만 있는 카테고리도 포함해야 한다", () => {
    const deltas = compareCategoryBenefits(evaluateCard(base, spending), evaluateCard(candidate, spending));
    expect(deltas).toEqual(
      expect.arrayContaining([
        { category: "cafe", baseBenefit: 10000, candidateBenefit: 20000, delta: 10000 },
        { category: "transport", baseBenefit: 0, candidateBenefit: 5000, delta: 5000 },
      ]),
    );
  });
});
