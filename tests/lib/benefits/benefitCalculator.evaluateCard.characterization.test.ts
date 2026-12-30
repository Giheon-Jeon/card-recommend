import { describe, it, expect } from "vitest";
import { evaluateCard, clearBenefitCache, getBenefitCacheStats } from "@/lib/benefits/benefitCalculator";
import type { Card } from "@/types/card";

/**
 * [특성화 테스트] evaluateCard (src/lib/benefits/benefitCalculator.ts:229-311)
 *
 * 목적: 리팩터링 보고서(1-B) 기준 "LRU 캐시 관리와 순수 혜택 계산"이 한 함수에 섞여 있어
 * 분리를 보류한 함수. tests/lib/benefits/benefitCalculator.test.ts, benefitCache.test.ts가
 * 이미 기본 흐름을 다루므로, 여기서는 그 파일들이 다루지 않는 분기(브랜드 한정 플래그 전파,
 * 구간 통합 한도 비율 축소, 비정상 연회비, 캐시 LRU 축출)에 집중한다.
 */
describe("evaluateCard 특성화 테스트 (경계·캐시 케이스)", () => {
  it("브랜드 지출을 모르면 merchantAssumed 플래그가 breakdown에 전파된다", () => {
    const card: Card = {
      id: "merchant-assumed", name: "m", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
      tiers: [{ minSpend: 0, benefits: [{ category: "cafe", type: "discount", rate: 0.5, merchants: ["starbucks"] }] }],
    };
    const result = evaluateCard(card, { cafe: 100000 }, false);
    const row = result.breakdown.find((b) => b.category === "cafe");
    expect(row?.merchantLimited).toBe(true);
    expect(row?.merchantAssumed).toBe(true);
    expect(row?.benefitAmount).toBe(15000); // 추정 비율(0.3) * 100,000 * 0.5
  });

  it("브랜드 지출을 알면 merchantLimited만 true이고 merchantAssumed 필드는 생기지 않는다(spread 조건부 생략)", () => {
    const card: Card = {
      id: "merchant-known", name: "m", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
      tiers: [{ minSpend: 0, benefits: [{ category: "cafe", type: "discount", rate: 0.5, merchants: ["starbucks"] }] }],
    };
    const result = evaluateCard(card, { cafe: 100000 }, false, { starbucks: 50000 });
    const row = result.breakdown.find((b) => b.category === "cafe");
    expect(row).toEqual({ category: "cafe", spend: 100000, benefitAmount: 25000, capped: false, merchantLimited: true });
    expect(row).not.toHaveProperty("merchantAssumed");
  });

  it("구간 통합 한도를 넘으면 모든 카테고리 혜택을 같은 비율로 줄이고 capped를 표시한다", () => {
    const card: Card = {
      id: "tier-cap", name: "t", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
      tiers: [{
        minSpend: 0,
        monthlyCap: 10000,
        benefits: [
          { category: "cafe", type: "discount", rate: 0.5 },
          { category: "dining", type: "discount", rate: 0.5 },
        ],
      }],
    };
    const result = evaluateCard(card, { cafe: 20000, dining: 20000 }, false);
    expect(result.totalMonthlyBenefit).toBe(10000);
    expect(result.breakdown).toEqual([
      { category: "cafe", spend: 20000, benefitAmount: 5000, capped: true },
      { category: "dining", spend: 20000, benefitAmount: 5000, capped: true },
    ]);
  });

  it("구간 통합 한도가 음수이면 무시하고(한도 미적용) 원래 계산된 혜택을 그대로 쓴다", () => {
    const card: Card = {
      id: "negative-cap", name: "t", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
      tiers: [{ minSpend: 0, monthlyCap: -1, benefits: [{ category: "cafe", type: "discount", rate: 0.1 }] }],
    };
    const result = evaluateCard(card, { cafe: 100000 }, false);
    expect(result.totalMonthlyBenefit).toBe(10000);
    expect(result.breakdown[0].capped).toBe(false);
  });

  it("구간 통합 한도가 Infinity/NaN이면 Number.isFinite 가드에 걸려 한도를 적용하지 않는다", () => {
    const card: Card = {
      id: "infinite-cap", name: "t", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
      tiers: [{ minSpend: 0, monthlyCap: Number.POSITIVE_INFINITY, benefits: [{ category: "cafe", type: "discount", rate: 0.1 }] }],
    };
    const result = evaluateCard(card, { cafe: 100000 }, false);
    expect(result.totalMonthlyBenefit).toBe(10000);
    expect(result.breakdown[0].capped).toBe(false);
  });

  it("연회비가 NaN이면 0으로 보정해 순혜택을 계산한다(월 혜택액 그대로)", () => {
    const card: Card = {
      id: "nan-fee", name: "t", issuer: "x", cardType: "credit", annualFee: Number.NaN, excludedCategories: [],
      tiers: [{ minSpend: 0, benefits: [{ category: "cafe", type: "discount", rate: 0.1 }] }],
    };
    const result = evaluateCard(card, { cafe: 10000 }, false);
    expect(result.totalMonthlyBenefit).toBe(1000);
    expect(result.netMonthlyBenefit).toBe(1000);
  });

  it("tierIndex가 null이면(실적 미달) breakdown은 빈 배열이고 총혜택은 0이다", () => {
    const card: Card = {
      id: "no-tier", name: "t", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
      tiers: [{ minSpend: 500000, benefits: [{ category: "cafe", type: "discount", rate: 0.1 }] }],
    };
    const result = evaluateCard(card, { cafe: 100000 }, false);
    expect(result.meetsMinimum).toBe(false);
    expect(result.breakdown).toEqual([]);
    expect(result.totalMonthlyBenefit).toBe(0);
  });

  describe("LRU 캐시 (현재 동작 고정)", () => {
    it("같은 카드·지출·브랜드 지출 조합은 캐시 히트를 기록하고 동일 참조를 반환한다", () => {
      clearBenefitCache();
      const card: Card = {
        id: "cache-hit", name: "c", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
        tiers: [{ minSpend: 0, benefits: [{ category: "cafe", type: "discount", rate: 0.1 }] }],
      };
      const r1 = evaluateCard(card, { cafe: 10000 });
      const r2 = evaluateCard(card, { cafe: 10000 });
      expect(r1).toBe(r2);
      expect(getBenefitCacheStats().hits).toBe(1);
      expect(getBenefitCacheStats().misses).toBe(1);
    });

    it("useCache=false로 호출하면 캐시에 저장하지 않고 재사용(히트)도 하지 않는다 (미스 카운터는 캐시 사용 여부와 무관하게 증가한다)", () => {
      clearBenefitCache();
      const card: Card = {
        id: "no-cache", name: "c", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
        tiers: [{ minSpend: 0, benefits: [{ category: "cafe", type: "discount", rate: 0.1 }] }],
      };
      evaluateCard(card, { cafe: 10000 }, false);
      evaluateCard(card, { cafe: 10000 }, false);
      expect(getBenefitCacheStats().size).toBe(0);
      expect(getBenefitCacheStats().hits).toBe(0);
      // cacheMisses++는 useCache 분기 밖에서 무조건 실행되므로, useCache=false로 두 번 호출해도 미스가 2로 늘어난다.
      expect(getBenefitCacheStats().misses).toBe(2);
    });

    it("캐시 최대 크기(2000)를 넘기면 가장 오래된 항목부터 축출(LRU)한다", () => {
      clearBenefitCache();
      const maxSize = getBenefitCacheStats().maxSize;
      const baseCard: Card = {
        id: "lru-evict", name: "c", issuer: "x", cardType: "credit", annualFee: 0, excludedCategories: [],
        tiers: [{ minSpend: 0, benefits: [{ category: "cafe", type: "discount", rate: 0.1 }] }],
      };
      // 지출 금액을 1원씩 바꿔 서로 다른 캐시 키를 maxSize+1개 만든다.
      for (let i = 0; i < maxSize + 1; i++) {
        evaluateCard(baseCard, { cafe: 10000 + i });
      }
      const stats = getBenefitCacheStats();
      expect(stats.size).toBe(maxSize);
      expect(stats.misses).toBe(maxSize + 1);
      // 가장 먼저 넣은 { cafe: 10000 }는 축출되어, 다시 평가하면 캐시 미스가 추가로 기록된다.
      const missesBefore = getBenefitCacheStats().misses;
      evaluateCard(baseCard, { cafe: 10000 });
      expect(getBenefitCacheStats().misses).toBe(missesBefore + 1);
      clearBenefitCache();
    });
  });
});
