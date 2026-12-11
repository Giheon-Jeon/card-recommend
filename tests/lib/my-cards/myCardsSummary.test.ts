import { describe, expect, it } from "vitest";
import type { CatalogEntry } from "@/types/catalog";
import { groupByIssuer, summarizeMyCards } from "@/lib/my-cards/myCardsSummary";

const entry = (sourceId: number, issuer: string, annualFee?: number, benefitSummary = "전가맹점 1% 할인"): CatalogEntry => ({
  sourceId,
  sourceUrl: `https://example.com/${sourceId}`,
  name: `카드 ${sourceId}`,
  issuer,
  category: "신용",
  annualFee,
  benefitSummary,
  fetchedAt: "2026-01-01T00:00:00.000Z",
});

describe("summarizeMyCards", () => {
  const entries = [entry(1, "신한카드", 10000), entry(2, "현대카드", undefined)];

  it("카드마다 지정한 사용액이 없으면 기본 사용액으로 계산한다", () => {
    const { statusById } = summarizeMyCards(entries, {
      spendOf: (id) => (id === 2 ? 300000 : undefined),
      defaultSpend: 500000,
      metaOf: () => ({}),
    });
    expect(statusById.get(1)?.spend).toBe(500000);
    expect(statusById.get(2)?.spend).toBe(300000);
  });

  it("연회비 합계와 연회비 정보가 있는 카드 수, 연간 순혜택 합계를 요약한다", () => {
    const { statusById, overview } = summarizeMyCards(entries, {
      spendOf: () => undefined,
      defaultSpend: 500000,
      metaOf: () => ({}),
    });
    expect(overview.annualFee).toBe(10000);
    expect(overview.knownFeeCount).toBe(1);
    const nets = [...statusById.values()].reduce((sum, s) => sum + s.renewal.annualNetBenefit, 0);
    expect(overview.annualNet).toBe(nets);
    expect(overview.annualBenefit).toBeGreaterThan(0);
  });

  it("카드가 없으면 모든 값이 0이다", () => {
    const { statusById, overview } = summarizeMyCards([], { spendOf: () => undefined, defaultSpend: 0, metaOf: () => ({}) });
    expect(statusById.size).toBe(0);
    expect(overview).toMatchObject({ metCount: 0, annualFee: 0, annualNet: 0, urgentAnnualFeeCount: 0 });
  });
});

describe("groupByIssuer", () => {
  it("카드사별 장수와 연회비를 모으고 많이 가진 카드사부터, 같으면 연회비 큰 순으로 정렬한다", () => {
    const stats = groupByIssuer([
      entry(1, "현대카드", 5000),
      entry(2, "신한카드", 10000),
      entry(3, "신한카드", 20000),
      entry(4, "삼성카드", 30000),
      entry(5, "", 1000),
    ]);
    expect(stats.map((s) => s.issuer)).toEqual(["신한카드", "삼성카드", "현대카드", "기타"]);
    expect(stats[0]).toEqual({ issuer: "신한카드", count: 2, totalFee: 30000 });
  });
});
