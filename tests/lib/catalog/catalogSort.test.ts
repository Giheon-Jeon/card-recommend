import { describe, expect, it } from "vitest";
import type { CatalogEntry } from "@/types/catalog";
import { sortCatalog } from "@/lib/catalog/catalogSort";

const card = (sourceId: number, patch: Partial<CatalogEntry> = {}): CatalogEntry => ({
  sourceId,
  sourceUrl: "",
  name: `카드${sourceId}`,
  issuer: "테스트카드",
  category: "신용",
  ...patch,
});

const ids = (entries: CatalogEntry[]) => entries.map((e) => e.sourceId);

describe("sortCatalog", () => {
  const entries = [
    card(1, { annualFee: 20000, benefitSummary: "a, b" }),
    card(2, { benefitSummary: "a, b, c", imageUrl: "x" }),
    card(3, { annualFee: 0 }),
    card(4, { annualFee: 20000, benefitSummary: "a", imageUrl: "x", name: "가나다" }),
  ];

  it("기본순은 원래 배열을 그대로 반환한다", () => {
    expect(sortCatalog(entries, "default")).toBe(entries);
  });

  it("연회비 낮은순·높은순 모두 연회비를 모르는 카드는 맨 뒤, 같으면 ID 순이다", () => {
    expect(ids(sortCatalog(entries, "fee-asc"))).toEqual([3, 1, 4, 2]);
    expect(ids(sortCatalog(entries, "fee-desc"))).toEqual([1, 4, 3, 2]);
  });

  it("인기순은 정보가 충실한 카드(혜택 요약 > 연회비·이미지)를 앞에 둔다", () => {
    expect(ids(sortCatalog(entries, "popular"))).toEqual([4, 1, 2, 3]);
  });

  it("혜택 많은 순은 혜택 항목 수가 많은 카드부터 정렬한다", () => {
    expect(ids(sortCatalog(entries, "benefit-desc")).slice(0, 2)).toEqual([2, 1]);
  });

  it("최신 등록순은 ID 내림차순, 이름순은 한글 가나다순이다", () => {
    expect(ids(sortCatalog(entries, "newest"))).toEqual([4, 3, 2, 1]);
    expect(sortCatalog(entries, "name-asc")[0].name).toBe("가나다");
  });

  it("원본 배열을 바꾸지 않는다", () => {
    sortCatalog(entries, "newest");
    expect(ids(entries)).toEqual([1, 2, 3, 4]);
  });
});

describe("sortCatalog - 혜택 많은 순의 천 단위 쉼표", () => {
  it("1,500원 같은 천 단위 쉼표는 혜택 항목 수로 세지 않는다", () => {
    const withThousands = card(10, { benefitSummary: "1,500원당 1마일, 1,000원당 1마일" }); // 2개
    const threeItems = card(11, { benefitSummary: "a 할인, b 할인, c 할인" }); // 3개
    expect(ids(sortCatalog([withThousands, threeItems], "benefit-desc"))).toEqual([11, 10]);
  });
});

describe("sortCatalog - 혜택 많은 순의 가맹점 목록", () => {
  it('"CGV, 롯데시네마 5,000원 할인"처럼 가맹점을 늘어놓은 항목은 혜택 하나로 센다', () => {
    const merchantList = card(20, { benefitSummary: "CGV, 롯데시네마, 메가박스 5,000원 할인" }); // 1개
    const twoItems = card(21, { benefitSummary: "커피 10% 할인, 영화 5,000원 할인" }); // 2개
    expect(ids(sortCatalog([merchantList, twoItems], "benefit-desc"))).toEqual([21, 20]);
  });
});
