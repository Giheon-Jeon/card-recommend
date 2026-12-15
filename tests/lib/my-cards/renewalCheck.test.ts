import { describe, expect, it } from "vitest";
import type { CatalogEntry } from "@/types/catalog";
import type { MonthlySnapshot } from "@/lib/spending/spendingHistory";
import type { MyCardStatus } from "@/lib/my-cards/myCardsSummary";
import { summarizeMyCards } from "@/lib/my-cards/myCardsSummary";
import { findCatalogEntryByCardId } from "@/lib/catalog/loadCatalog";
import { getRecommendableCatalogCards } from "@/lib/catalog/recommendableCards";
import {
  buildRenewalChecks,
  buildSpendingMix,
  findBetterAlternative,
  monthlyBenefitWithMix,
  scaleMix,
  SWITCH_THRESHOLD,
  type SpendingMix,
} from "@/lib/my-cards/renewalCheck";

const snapshot = (month: string, spending: Record<string, number>): MonthlySnapshot => ({
  month,
  spending,
  totalSpend: Object.values(spending).reduce((a, b) => a + b, 0),
  cards: [],
  savedAt: `${month}-28T00:00:00.000Z`,
});

const cafeCard: CatalogEntry = {
  sourceId: 900001,
  sourceUrl: "",
  name: "카페 카드",
  issuer: "테스트",
  category: "신용",
  annualFee: 20000,
  benefitSummary: "커피전문점 20% 할인",
  spendTiers: [{ minSpend: 300000, monthlyCap: 5000 }],
  categoryCaps: { cafe: 10000 },
};

const cafeOnly: SpendingMix = { shares: { cafe: 1 }, source: "simulator" };

describe("카테고리 지출 비율", () => {
  it("최근 3개월 지출 기록을 합쳐 비율로 만든다", () => {
    const mix = buildSpendingMix(
      [
        snapshot("2026-08", { cafe: 900000, dining: 0 }),
        snapshot("2026-12", { cafe: 100000, dining: 100000 }),
        snapshot("2026-11", { cafe: 100000, dining: 300000 }),
        snapshot("2026-10", { cafe: 200000, dining: 200000 }),
      ],
      { cafe: 0 },
    );
    expect(mix).toEqual({ shares: { cafe: 0.4, dining: 0.6 }, source: "history", months: 3 });
  });

  it("기록이 없으면 시뮬레이터 지출을, 둘 다 없으면 null", () => {
    expect(buildSpendingMix([], { cafe: 30000, dining: 10000 })).toEqual({
      shares: { cafe: 0.75, dining: 0.25 },
      source: "simulator",
    });
    expect(buildSpendingMix([], { cafe: 0 })).toBeNull();
    expect(buildSpendingMix([snapshot("2026-12", { cafe: 0 })], { cafe: 0 })).toBeNull();
  });

  it("비율을 월 사용액에 맞춰 금액으로 바꾼다", () => {
    expect(scaleMix({ shares: { cafe: 0.4, dining: 0.6 }, source: "simulator" }, 500000)).toEqual({
      cafe: 200000,
      dining: 300000,
    });
  });
});

describe("카테고리 비율로 계산한 혜택", () => {
  it("실적 기준에 못 미치면 0원, 넘으면 통합 한도까지", () => {
    expect(monthlyBenefitWithMix(cafeCard, cafeOnly, 200000)).toBe(0);
    expect(monthlyBenefitWithMix(cafeCard, cafeOnly, 400000)).toBe(5000);
  });

  it("혜택 카테고리에 쓰지 않으면 혜택이 없다", () => {
    expect(monthlyBenefitWithMix(cafeCard, { shares: { dining: 1 }, source: "simulator" }, 400000)).toBe(0);
  });

  it("내 카드 요약에 비율을 넘기면 카테고리 계산 결과를 쓴다", () => {
    const options = { spendOf: () => undefined, defaultSpend: 400000, metaOf: () => ({}) };
    const withMix = summarizeMyCards([cafeCard], { ...options, mix: { shares: { dining: 1 }, source: "simulator" } });
    expect(withMix.statusById.get(cafeCard.sourceId)!.renewal.annualBenefit).toBe(0);
    const evenly = summarizeMyCards([cafeCard], options);
    expect(evenly.statusById.get(cafeCard.sourceId)!.renewal.annualBenefit).toBeGreaterThan(0);
  });
});

describe("더 나은 카드 찾기", () => {
  const profile = { cafe: 100000, dining: 200000, convenience: 50000, onlineShopping: 150000 };

  it("같은 지출로 연간 순혜택이 기준 이상 많은 카드를 찾는다", () => {
    const found = findBetterAlternative(profile, -50000, new Set());
    expect(found).not.toBeNull();
    expect(found!.gain).toBeGreaterThanOrEqual(SWITCH_THRESHOLD);
    expect(found!.gain).toBe(found!.annualNet + 50000);
  });

  it("지금 카드가 충분히 좋거나, 가장 좋은 카드를 이미 가졌으면 권하지 않는다", () => {
    expect(findBetterAlternative(profile, 10_000_000, new Set())).toBeNull();
    const best = findBetterAlternative(profile, -50000, new Set())!;
    const second = findBetterAlternative(profile, -50000, new Set([best.entry.sourceId]));
    expect(second?.entry.sourceId).not.toBe(best.entry.sourceId);
  });

  it("후보 목록을 넘기면 그 안에서만 찾는다", () => {
    const candidates = getRecommendableCatalogCards().slice(0, 40);
    const found = findBetterAlternative(profile, -1_000_000, new Set(), candidates);
    expect(found).not.toBeNull();
    expect(candidates.map((c) => findCatalogEntryByCardId(c.id))).toContain(found!.entry);
    expect(findBetterAlternative(profile, -1_000_000, new Set(), [])).toBeNull();
  });
});

describe("갱신 점검 목록", () => {
  const status = (net: number, dDay?: number): MyCardStatus =>
    ({
      spend: 400000,
      renewal: { annualNetBenefit: net, annualFeeDday: dDay === undefined ? null : { dDay } },
    }) as unknown as MyCardStatus;

  it("연회비 있는 카드만, 청구일 가까운 순으로, 손해면 해지 검토", () => {
    const a = { ...cafeCard, sourceId: 1, name: "A" };
    const b = { ...cafeCard, sourceId: 2, name: "B" };
    const free = { ...cafeCard, sourceId: 3, name: "무료", annualFee: 0 };
    const statuses = new Map([
      [1, status(30000)],
      [2, status(-10000, 20)],
      [3, status(50000)],
    ]);
    const items = buildRenewalChecks([a, b, free], statuses, null, new Set([1, 2, 3]));
    expect(items.map((i) => [i.entry.name, i.verdict])).toEqual([
      ["B", "cancel"],
      ["A", "keep"],
    ]);
    expect(items.every((i) => i.alternative === null)).toBe(true);
  });

  it("지출 비율이 있으면 더 나은 카드를 찾아 교체 검토로 본다", () => {
    const items = buildRenewalChecks(
      [cafeCard],
      new Map([[cafeCard.sourceId, status(-20000)]]),
      { shares: { dining: 0.5, onlineShopping: 0.5 }, source: "history", months: 2 },
      new Set([cafeCard.sourceId]),
    );
    expect(items[0].verdict).toBe("switch");
    expect(items[0].alternative!.gain).toBeGreaterThanOrEqual(SWITCH_THRESHOLD);
  });
});
