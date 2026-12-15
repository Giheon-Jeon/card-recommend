import { describe, expect, it } from "vitest";
import { evaluateCard, serializeCardCacheKey } from "@/lib/benefits/benefitCalculator";
import { catalogEntryToCard, DEFAULT_CATEGORY_CAP, isOverseasOnlyClause } from "@/lib/catalog/cardConverter";
import type { Card } from "@/types/card";
import type { CatalogEntry } from "@/types/catalog";

const benefits = [
  { category: "cafe", type: "discount" as const, rate: 0.2, capPerMonth: 10000 },
  { category: "dining", type: "discount" as const, rate: 0.1, capPerMonth: 10000 },
];
const card: Card = {
  id: "tiered",
  name: "구간 카드",
  issuer: "테스트",
  cardType: "credit",
  annualFee: 0,
  tiers: [
    { minSpend: 300000, monthlyCap: 5000, benefits },
    { minSpend: 600000, monthlyCap: 15000, benefits },
  ],
};

describe("구간별 월 통합 한도", () => {
  it("전월실적에 못 미치면 혜택이 없다", () => {
    const result = evaluateCard(card, { cafe: 100000, dining: 100000 }, false);
    expect(result.meetsMinimum).toBe(false);
    expect(result.totalMonthlyBenefit).toBe(0);
  });

  it("혜택 합계가 구간 한도를 넘으면 한도까지만, 카테고리별로 같은 비율로 줄인다", () => {
    // 카페 50,000×20%=10,000, 외식 300,000×10%=10,000(한도) → 합계 20,000 → 첫 구간 한도 5,000
    const result = evaluateCard(card, { cafe: 50000, dining: 300000 }, false);
    expect(result.tierIndex).toBe(0);
    expect(result.totalMonthlyBenefit).toBe(5000);
    expect(result.breakdown.map((b) => b.benefitAmount)).toEqual([2500, 2500]);
    expect(result.breakdown.every((b) => b.capped)).toBe(true);
  });

  it("실적이 높으면 더 큰 구간 한도를 쓴다", () => {
    const result = evaluateCard(card, { cafe: 50000, dining: 600000 }, false);
    expect(result.tierIndex).toBe(1);
    expect(result.totalMonthlyBenefit).toBe(15000);
  });

  it("한도보다 적으면 그대로 둔다", () => {
    const small = evaluateCard({ ...card, tiers: [{ minSpend: 0, monthlyCap: 50000, benefits }] }, { cafe: 10000 }, false);
    expect(small.totalMonthlyBenefit).toBe(2000);
    expect(small.breakdown[0].capped).toBe(false);
  });

  it("구간 한도가 바뀌면 계산 캐시 키도 바뀐다", () => {
    const changed: Card = { ...card, tiers: [{ ...card.tiers[0], monthlyCap: 7000 }, card.tiers[1]] };
    expect(serializeCardCacheKey(changed)).not.toBe(serializeCardCacheKey(card));
  });
});

describe("카탈로그 카드 변환", () => {
  const entry: CatalogEntry = {
    sourceId: 1,
    sourceUrl: "",
    name: "변환 카드",
    issuer: "테스트",
    category: "신용",
    benefitSummary: "스타벅스 20% 할인, 편의점 10% 할인",
  };

  it("실적 정보가 없으면 조건 없이(0원) 기본 한도를 쓴다", () => {
    const converted = catalogEntryToCard(entry);
    expect(converted.tiers).toHaveLength(1);
    expect(converted.tiers[0].minSpend).toBe(0);
    expect(converted.tiers[0].monthlyCap).toBeUndefined();
    expect(converted.tiers[0].benefits.every((b) => b.capPerMonth === DEFAULT_CATEGORY_CAP)).toBe(true);
  });

  it("수집한 실적 구간과 카테고리별 한도를 쓴다", () => {
    const converted = catalogEntryToCard({
      ...entry,
      spendTiers: [{ minSpend: 300000, monthlyCap: 5000 }, { minSpend: 600000, monthlyCap: 10000 }],
      categoryCaps: { cafe: 3000 },
    });
    expect(converted.tiers.map((t) => [t.minSpend, t.monthlyCap])).toEqual([
      [300000, 5000],
      [600000, 10000],
    ]);
    const cafe = converted.tiers[0].benefits.find((b) => b.category === "cafe");
    const convenience = converted.tiers[0].benefits.find((b) => b.category === "convenience");
    expect(cafe?.capPerMonth).toBe(3000);
    expect(convenience?.capPerMonth).toBe(DEFAULT_CATEGORY_CAP);
  });

  it("해외에서만 쓰는 혜택은 국내 지출 계산에서 뺀다", () => {
    expect(isOverseasOnlyClause("일본 3대 편의점 50% 캐시백")).toBe(true);
    expect(isOverseasOnlyClause("해외이용 5% 캐시백")).toBe(true);
    expect(isOverseasOnlyClause("국내/해외 택1 옵션형 1마일 특별적립")).toBe(false);
    expect(isOverseasOnlyClause("주유/통신/해외 등 선택업종 할인")).toBe(false);
    expect(isOverseasOnlyClause("국내외 가맹점 1% 적립")).toBe(false);

    const converted = catalogEntryToCard({ ...entry, benefitSummary: "일본 3대 편의점 50% 캐시백, 편의점 10% 할인" });
    const convenience = converted.tiers[0].benefits.find((b) => b.category === "convenience");
    expect(convenience?.rate).toBe(0.1);
  });
});
