import { describe, it, expect } from "vitest";
import {
  extractTokens,
  buildCatalogIndex,
  getDefaultCatalogIndex,
  searchCatalogIndexed,
  deriveBenefitCategories,
  deriveMinPerformance,
  getAdvancedFilterCounts,
} from "@/lib/catalog/catalogIndex";
import type { CatalogEntry } from "@/types/catalog";
import { catalogCards } from "@/lib/catalog/loadCatalog";

describe("catalogIndex - extractTokens", () => {
  it("문자열에서 단어 및 n-gram 토큰을 정상 추출해야 한다", () => {
    const tokens = extractTokens("신한카드 Mr.Life");
    expect(tokens).toContain("신한카드");
    expect(tokens).toContain("life");
    expect(tokens).toContain("신한");
    expect(tokens).toContain("mr");
  });

  it("빈 문자열이나 공백 처리 시 빈 배열을 반환해야 한다", () => {
    expect(extractTokens("")).toEqual([]);
    expect(extractTokens("   ")).toEqual([]);
  });
});

describe("catalogIndex - buildCatalogIndex & searchCatalogIndexed", () => {
  const mockCards: CatalogEntry[] = [
    {
      sourceId: 101,
      sourceUrl: "",
      name: "신한카드 Mr.Life",
      issuer: "신한카드",
      category: "신용",
      annualFee: 15000,
      benefitSummary: "공과금 10%, 마트 10% 할인",
    },
    {
      sourceId: 102,
      sourceUrl: "",
      name: "KB국민 My WE:SH 카드",
      issuer: "KB국민카드",
      category: "신용",
      annualFee: 15000,
      benefitSummary: "KB Pay 10%, 음식점 10% 할인",
    },
    {
      sourceId: 103,
      sourceUrl: "",
      name: "신한카드 Deep Dream 체크",
      issuer: "신한카드",
      category: "체크",
      annualFee: 0,
      benefitSummary: "전가맹점 0.2% 포인트 적립",
    },
    {
      sourceId: 104,
      sourceUrl: "",
      name: "정보부족 카드",
      issuer: "현대카드",
      category: "신용",
      benefitSummary: "",
    },
  ];

  it("인덱스가 카드사, 카테고리, 토큰 맵을 올바르게 구축해야 한다", () => {
    const index = buildCatalogIndex(mockCards);
    expect(index.issuerMap.get("신한카드")).toEqual([101, 103]);
    expect(index.categoryMap.get("체크")).toEqual([103]);
    expect(index.validInfoCardIds.has(104)).toBe(false);
  });

  it("카드사 필터링이 정상 동작해야 한다", () => {
    const index = buildCatalogIndex(mockCards);
    const results = searchCatalogIndexed({ issuer: "신한카드" }, index);
    expect(results).toHaveLength(2);
    expect(results.map((c) => c.sourceId)).toEqual([101, 103]);
  });

  it("카드 유형(체크/신용) 필터링이 정상 동작해야 한다", () => {
    const index = buildCatalogIndex(mockCards);
    const results = searchCatalogIndexed({ type: "체크" }, index);
    expect(results).toHaveLength(1);
    expect(results[0].sourceId).toBe(103);
  });

  it("검색어(카드명 또는 카드사) 검색이 정상 동작해야 한다", () => {
    const index = buildCatalogIndex(mockCards);
    const results = searchCatalogIndexed({ query: "Mr.Life" }, index);
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe("신한카드 Mr.Life");

    const kbResults = searchCatalogIndexed({ query: "국민" }, index);
    expect(kbResults).toHaveLength(1);
    expect(kbResults[0].sourceId).toBe(102);
  });

  it("hideInsufficient 옵션 활성화 시 정보 부족 카드를 제외해야 한다", () => {
    const index = buildCatalogIndex(mockCards);
    const withInsufficient = searchCatalogIndexed({}, index);
    expect(withInsufficient).toHaveLength(4);

    const hidden = searchCatalogIndexed({ hideInsufficient: true }, index);
    expect(hidden).toHaveLength(3);
    expect(hidden.some((c) => c.sourceId === 104)).toBe(false);
  });

  it("실제 카탈로그 전체에 대해 기본 인덱스가 올바르게 동작해야 한다", () => {
    const defaultIndex = getDefaultCatalogIndex();
    expect(defaultIndex.cards.length).toBe(catalogCards.length);
    expect(defaultIndex.tokenMap.size).toBeGreaterThan(100);

    const searchResults = searchCatalogIndexed({ query: "신한" });
    expect(searchResults.length).toBeGreaterThan(0);
    searchResults.forEach((c) => {
      const match = c.name.toLowerCase().includes("신한") || c.issuer.toLowerCase().includes("신한");
      expect(match).toBe(true);
    });
  });
});

describe("catalogIndex - 고급 필터 (#144)", () => {
  const base = { sourceUrl: "" };
  const cards: CatalogEntry[] = [
    { ...base, sourceId: 1, name: "카페교통 카드", issuer: "A카드", category: "신용", annualFee: 15000,
      benefitSummary: "스타벅스 20% 할인, 대중교통 10% 할인" },
    { ...base, sourceId: 2, name: "카페 전용 카드", issuer: "A카드", category: "체크", annualFee: 0,
      benefitSummary: "커피전문점 10% 할인" },
    { ...base, sourceId: 3, name: "무실적 카드", issuer: "B카드", category: "신용", annualFee: 30000,
      benefitSummary: "전월실적 조건없이 0.7% 캐시백, 대중교통 5% 할인" },
    { ...base, sourceId: 4, name: "실적 기준 확인 카드", issuer: "B카드", category: "신용", annualFee: 10000,
      performanceStandard: "전월 40만원 이상", benefitSummary: "주유소 60원/L 할인" },
    { ...base, sourceId: 5, name: "연회비 미상 카드", issuer: "C카드", category: "신용",
      benefitSummary: "편의점 5% 할인" },
  ];
  const index = buildCatalogIndex(cards);
  const ids = (options: Parameters<typeof searchCatalogIndexed>[0]) =>
    searchCatalogIndexed(options, index).map((c) => c.sourceId).sort();

  it("혜택 요약에서 파싱된 카테고리만 인덱싱하고 실적 기준은 추정 없이 판별해야 한다", () => {
    expect(deriveBenefitCategories(cards[0])).toEqual(expect.arrayContaining(["cafe", "transport"]));
    expect(deriveMinPerformance(cards[2])).toBe(0); // "전월실적 조건없이" 명시
    expect(deriveMinPerformance(cards[3])).toBe(400000); // 수집된 기준
    expect(deriveMinPerformance(cards[0])).toBeUndefined(); // 정보 없음 → 임의 기본 구간 사용 안 함
  });

  it("혜택 카테고리 하나라도 포함(합집합)·모두 포함(교집합)을 구분해야 한다", () => {
    expect(ids({ benefitCategories: ["cafe", "transport"], benefitCategoryMatch: "any" })).toEqual([1, 2, 3]);
    expect(ids({ benefitCategories: ["cafe", "transport"], benefitCategoryMatch: "all" })).toEqual([1]);
  });

  it("연회비 상한은 연회비가 확인된 카드만 대상으로 해야 한다", () => {
    expect(ids({ maxAnnualFee: 0 })).toEqual([2]);
    expect(ids({ maxAnnualFee: 20000 })).toEqual([1, 2, 4]);
  });

  it("전월실적 조건은 기준이 확인된 카드만 대상으로 해야 한다", () => {
    expect(ids({ performance: "none" })).toEqual([3]);
    expect(ids({ performance: 300000 })).toEqual([3]);
    expect(ids({ performance: 500000 })).toEqual([3, 4]);
  });

  it("고급 필터는 기존 카드사·검색어 필터와 함께 적용되어야 한다", () => {
    expect(ids({ issuer: "B카드", benefitCategories: ["transport"] })).toEqual([3]);
    expect(ids({ query: "카페", maxAnnualFee: 0 })).toEqual([2]);
  });

  it("선택지별 카드 수를 계산해야 한다", () => {
    const counts = getAdvancedFilterCounts(index);
    expect(counts.benefitCategories.cafe).toBe(2);
    expect(counts.annualFee[0]).toBe(1);
    expect(counts.annualFee[50000]).toBe(4);
    expect(counts.performance.none).toBe(1);
    expect(counts.performance["500000"]).toBe(2);
  });
});

describe("단종 카드 제외", () => {
  const cards: CatalogEntry[] = [
    { sourceId: 1, sourceUrl: "", name: "현행 카드", issuer: "A카드", category: "신용", annualFee: 0, benefitSummary: "커피 10% 할인" },
    { sourceId: 2, sourceUrl: "", name: "단종 카드", issuer: "A카드", category: "신용", annualFee: 0, benefitSummary: "커피 10% 할인", discontinued: true },
  ];
  const index = buildCatalogIndex(cards);

  it("hideDiscontinued면 단종 카드를 뺀다", () => {
    expect(searchCatalogIndexed({ hideDiscontinued: true }, index).map((c) => c.sourceId)).toEqual([1]);
    expect(searchCatalogIndexed({ query: "카드", hideDiscontinued: true }, index).map((c) => c.sourceId)).toEqual([1]);
  });

  it("옵션이 없으면 단종 카드도 보여준다", () => {
    expect(searchCatalogIndexed({}, index)).toHaveLength(2);
  });
});
