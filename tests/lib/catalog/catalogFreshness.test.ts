import { describe, expect, it } from "vitest";
import { latestFetchedAt } from "@/lib/catalog/catalogCompaction";
import {
  catalogAgeDays,
  catalogFetchedAt,
  formatCatalogDate,
  isCatalogStale,
  STALE_AFTER_DAYS,
} from "@/lib/catalog/catalogFreshness";
import { diffCatalog, findDiffProblem, formatDiffMarkdown } from "@/lib/catalog/catalogDiff";

describe("카드 정보 기준일", () => {
  it("가장 늦은 수집 시각을 고르고, 잘못된 값은 무시한다", () => {
    expect(
      latestFetchedAt([
        { fetchedAt: "2026-08-20T02:26:36.837Z" },
        { fetchedAt: "2026-08-20T02:29:15.343Z" },
        { fetchedAt: "not-a-date" },
        {},
      ]),
    ).toBe("2026-08-20T02:29:15.343Z");
    expect(latestFetchedAt([])).toBeNull();
  });

  it("빌드 때 실제 카탈로그의 기준일이 들어간다", () => {
    expect(catalogFetchedAt).toBeInstanceOf(Date);
    expect(Number.isNaN(catalogFetchedAt!.getTime())).toBe(false);
  });

  it("한국 시간 기준 날짜로 표시한다 (UTC 밤 시간은 다음 날)", () => {
    expect(formatCatalogDate(new Date("2026-08-20T02:29:15Z"))).toBe("2026.08.20");
    expect(formatCatalogDate(new Date("2026-08-20T16:00:00Z"))).toBe("2026.08.21");
  });

  it(`${STALE_AFTER_DAYS}일이 지나면 오래된 정보로 본다`, () => {
    const fetched = new Date("2026-08-20T00:00:00Z");
    expect(catalogAgeDays(fetched, new Date("2026-09-19T00:00:00Z"))).toBe(30);
    expect(isCatalogStale(fetched, new Date("2026-11-18T00:00:00Z"))).toBe(false);
    expect(isCatalogStale(fetched, new Date("2026-11-19T00:00:01Z"))).toBe(true);
  });
});

describe("카탈로그 비교 (정기 갱신 PR 요약)", () => {
  const card = (sourceId: number, name: string, annualFee?: number, benefitSummary = "혜택") => ({
    sourceId,
    name,
    issuer: "테스트카드",
    annualFee,
    benefitSummary,
  });

  it("새 카드, 사라진 카드, 연회비·혜택 변경을 찾는다", () => {
    const diff = diffCatalog(
      [card(1, "A", 10000), card(2, "B", 20000), card(3, "C", 0)],
      [card(1, "A", 15000), card(3, "C", 0, "바뀐 혜택"), card(4, "D", 5000)],
    );
    expect(diff.added.map((e) => e.name)).toEqual(["D"]);
    expect(diff.removed.map((e) => e.name)).toEqual(["B"]);
    expect(diff.feeChanged).toEqual([{ entry: card(1, "A", 15000), before: 10000, after: 15000 }]);
    expect(diff.benefitChangedCount).toBe(1);
  });

  it("이번에 새로 단종된 카드만 따로 모은다", () => {
    const diff = diffCatalog(
      [card(1, "A"), { ...card(2, "B"), discontinued: true }],
      [{ ...card(1, "A"), discontinued: true }, { ...card(2, "B"), discontinued: true }],
    );
    expect(diff.discontinued.map((e) => e.name)).toEqual(["A"]);
    expect(formatDiffMarkdown(diff, "2026-12-16")).toContain("### 새로 단종된 카드 (1)");
  });

  it("카드 수가 10% 넘게 줄거나 0장이면 갱신을 멈춘다", () => {
    const old = Array.from({ length: 100 }, (_, i) => card(i, `카드${i}`));
    expect(findDiffProblem(diffCatalog(old, old.slice(0, 95)))).toBeNull();
    expect(findDiffProblem(diffCatalog(old, old.slice(0, 80)))).toMatch(/20% 줄었습니다/);
    expect(findDiffProblem(diffCatalog(old, []))).toMatch(/0장/);
  });

  it("PR 본문 요약에 표와 목록이 들어간다", () => {
    const md = formatDiffMarkdown(diffCatalog([card(1, "A", 10000)], [card(1, "A", 12000), card(2, "B")]), "2026-12-02");
    expect(md).toContain("2026-12-02 수집");
    expect(md).toContain("| 카드 수 | 1 → 2 |");
    expect(md).toContain("- B (테스트카드)");
    expect(md).toContain("A (테스트카드): 10,000원 → 12,000원");
  });
});
