import { describe, it, expect } from "vitest";
import { evaluateCombination } from "@/lib/benefits/portfolioRecommender";
import type { Card } from "@/types/card";

/**
 * [특성화 테스트] evaluateCombination (src/lib/benefits/portfolioRecommender.ts:63-162)
 *
 * 목적: 리팩터링 보고서(1-B) 기준 "카드별 실적 산출, 카테고리별 랭킹, 동점 판정, 배분" 4가지 책임이
 * 한 함수에 섞여 있어 분리를 보류한 함수. tests/lib/benefits/portfolioRecommender.test.ts가 이미
 * 기본 흐름을 다루므로, 여기서는 그 파일이 다루지 않는 동점(tie) 배분 로직과 경계 입력에 집중한다.
 */
describe("evaluateCombination 특성화 테스트 (경계·동점 케이스)", () => {
  it("활성 지출 카테고리가 없으면 null을 반환한다", () => {
    const card: Card = { id: "a", name: "a", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [], tiers: [] };
    expect(evaluateCombination([card, card], {})).toBeNull();
  });

  it("카드가 2장 미만이면 지출이 있어도 null을 반환한다", () => {
    const card: Card = { id: "a", name: "a", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [], tiers: [] };
    expect(evaluateCombination([card], { cafe: 100000 })).toBeNull();
  });

  it("지출 금액이 음수이거나 0이면 활성 카테고리에서 제외된다", () => {
    const card: Card = { id: "a", name: "a", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [], tiers: [] };
    const card2: Card = { id: "b", name: "b", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [], tiers: [] };
    expect(evaluateCombination([card, card2], { cafe: 0, dining: -5000 })).toBeNull();
  });

  it("3장 모두 특정 카테고리에서 동률(rate 차이 0.0001 미만)이면, 실적 미달분(shortfall)이 가장 큰 카드에 배분한다", () => {
    // P: minSpend 300000(실적 미달 폭 큼), Q: minSpend 100000(이미 충족), R: minSpend 500000이지만
    // 먼저 처리되는 cafe 카테고리로 200,000원이 이미 배정되어 dining 시점의 shortfall은 300,000으로 P와 동률이 된다.
    // 이 경우 "prevCurrent <= currCurrent" 동률 폴백에 의해 먼저 선택된 카드(P)가 유지된다.
    const cardP: Card = {
      id: "P", name: "P 카드", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
      tiers: [{ minSpend: 300000, benefits: [{ category: "dining", type: "discount", rate: 0.1 }] }],
    };
    const cardQ: Card = {
      id: "Q", name: "Q 카드", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
      tiers: [{
        minSpend: 100000,
        benefits: [
          { category: "dining", type: "discount", rate: 0.1 },
          { category: "transport", type: "discount", rate: 0.2 },
        ],
      }],
    };
    const cardR: Card = {
      id: "R", name: "R 카드", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
      tiers: [{
        minSpend: 500000,
        benefits: [
          { category: "dining", type: "discount", rate: 0.1 },
          { category: "cafe", type: "discount", rate: 0.2 },
        ],
      }],
    };
    const result = evaluateCombination(
      [cardP, cardQ, cardR],
      { dining: 200000, cafe: 200000, transport: 50000 },
    );
    expect(result).not.toBeNull();
    const assignments = result!.categoryAssignments.map((a) => ({ category: a.category, cardId: a.assignedCard.id }));
    expect(assignments).toEqual(
      expect.arrayContaining([
        { category: "transport", cardId: "Q" },
        { category: "dining", cardId: "P" },
        { category: "cafe", cardId: "R" },
      ]),
    );
  });

  it("동률 카드 중 실적 미달 폭이 더 큰 카드가 먼저 선택되어, 이후 배분에서 shortfall이 역전될 수 있다", () => {
    // dining 동률(P, Q) 중 Q의 minSpend가 더 높아 shortfall이 더 크므로 Q가 선택된다.
    // mart는 P만 혜택이 있어 diff가 커 먼저 P에 배정되고(둘 다 쓰이도록), 그 뒤 dining 동률에서 Q가 선택된다.
    const cardP: Card = {
      id: "P", name: "P", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
      tiers: [{
        minSpend: 100000,
        benefits: [
          { category: "dining", type: "discount", rate: 0.1 },
          { category: "mart", type: "discount", rate: 0.3 },
        ],
      }],
    };
    const cardQ: Card = {
      id: "Q", name: "Q", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
      tiers: [{ minSpend: 400000, benefits: [{ category: "dining", type: "discount", rate: 0.1 }] }],
    };
    // 총 지출(400,000)이 Q의 실적 기준(400,000)과 정확히 같아야 Q도 dining 혜택률이 0이 아닌 동률 상태가 된다.
    const result = evaluateCombination([cardP, cardQ], { dining: 350000, mart: 50000 });
    expect(result).not.toBeNull();
    const diningAssign = result!.categoryAssignments.find((a) => a.category === "dining");
    expect(diningAssign?.assignedCard.id).toBe("Q");
    const martAssign = result!.categoryAssignments.find((a) => a.category === "mart");
    expect(martAssign?.assignedCard.id).toBe("P");
  });

  it("tiers가 빈 배열인 카드가 동점 후보에 포함되면 minSpend를 0으로 간주하고 동률 폴백으로 배분한다", () => {
    // cardZero는 tiers가 없어 모든 카테고리 혜택률이 0 -> transport에서 cardNormal(혜택 없음)과 동률(0)이 된다.
    // 이때 tiers[0]?.minSpend ?? 0 분기(= 0)를 타며, shortfall이 둘 다 0으로 같아 동률 폴백에서 먼저 나온 카드가 유지된다.
    const cardZero: Card = { id: "Zero", name: "Zero", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [], tiers: [] };
    const cardNormal: Card = {
      id: "Normal", name: "Normal", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
      tiers: [{ minSpend: 200000, benefits: [{ category: "cafe", type: "discount", rate: 0.1 }] }],
    };
    const result = evaluateCombination([cardZero, cardNormal], { cafe: 200000, transport: 50000 });
    expect(result).not.toBeNull();
    const cafeAssign = result!.categoryAssignments.find((a) => a.category === "cafe");
    expect(cafeAssign?.assignedCard.id).toBe("Normal");
    const transportAssign = result!.categoryAssignments.find((a) => a.category === "transport");
    expect(transportAssign?.assignedCard.id).toBe("Zero");
  });

  it("ratesLookup을 전달하면 getCardBestBenefit을 다시 계산하지 않고 전달된 값을 그대로 쓴다", () => {
    const cardA: Card = {
      id: "A", name: "A", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
      tiers: [{ minSpend: 0, benefits: [{ category: "cafe", type: "discount", rate: 0.01 }] }],
    };
    const cardB: Card = {
      id: "B", name: "B", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
      tiers: [{ minSpend: 0, benefits: [{ category: "cafe", type: "discount", rate: 0.02 }] }],
    };
    // 실제 카드 혜택률(A: 1%, B: 2%)과 반대로 ratesLookup을 주입하면, 주입된 값이 우선 적용되어야 한다.
    // cafe는 A가, dining은 B가 이기도록 주입해 두 카드가 모두 하나씩 배정되게 한다.
    const ratesLookup = new Map<string, Record<string, { rate: number; capPerMonth?: number }>>([
      ["A", { cafe: { rate: 0.5 }, dining: { rate: 0.1 } }],
      ["B", { cafe: { rate: 0.1 }, dining: { rate: 0.5 } }],
    ]);
    const result = evaluateCombination([cardA, cardB], { cafe: 100000, dining: 100000 }, 0, ratesLookup);
    expect(result).not.toBeNull();
    const cafeAssign = result!.categoryAssignments.find((a) => a.category === "cafe");
    expect(cafeAssign?.assignedCard.id).toBe("A");
    const diningAssign = result!.categoryAssignments.find((a) => a.category === "dining");
    expect(diningAssign?.assignedCard.id).toBe("B");
  });

  it("singleBestNetBenefit보다 조합의 순혜택이 낮으면 benefitIncreaseVsSingle은 0으로 보정된다", () => {
    const cardA: Card = {
      id: "A", name: "A", issuer: "x", cardType: "credit", annualFee: 120000, excludedCategories: [],
      tiers: [{ minSpend: 0, benefits: [{ category: "cafe", type: "discount", rate: 0.01 }] }],
    };
    const cardB: Card = {
      id: "B", name: "B", issuer: "x", cardType: "credit", annualFee: 120000, excludedCategories: [],
      tiers: [{ minSpend: 0, benefits: [{ category: "transport", type: "discount", rate: 0.01 }] }],
    };
    const result = evaluateCombination([cardA, cardB], { cafe: 10000, transport: 10000 }, 999999999);
    expect(result).not.toBeNull();
    expect(result!.benefitIncreaseVsSingle).toBe(0);
  });
});
