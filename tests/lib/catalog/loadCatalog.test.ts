import { describe, it, expect } from "vitest";
import {
  categories,
  catalogCards,
  catalogIssuers,
  catalogTypes,
  isInfoInsufficient,
  splitBenefitSummary,
} from "@/lib/catalog/loadCatalog";
import type { CatalogEntry } from "@/types/catalog";

describe("loadCatalog - constants", () => {
  it("categories는 비어있지 않은 배열이어야 하며 Category 객체 속성을 가져야 한다", () => {
    expect(categories.length).toBeGreaterThan(0);
    expect(categories[0]).toHaveProperty("id");
    expect(categories[0]).toHaveProperty("label");
  });

  it("catalogCards의 모든 항목은 유효한 카드 이름을 가져야 한다", () => {
    expect(catalogCards.length).toBeGreaterThan(0);
    catalogCards.forEach((card) => {
      expect(card.name.trim().length).toBeGreaterThan(0);
    });
  });

  it("catalogIssuers는 고유하며 한글 자모/가나다순으로 정렬되어야 한다", () => {
    expect(catalogIssuers.length).toBeGreaterThan(0);
    
    // 중복 검사
    const uniqueIssuers = new Set(catalogIssuers);
    expect(uniqueIssuers.size).toBe(catalogIssuers.length);

    // 정렬 검사 (원래 배열과 정렬한 배열 비교)
    const sorted = [...catalogIssuers].sort((a, b) => a.localeCompare(b, "ko"));
    expect(catalogIssuers).toEqual(sorted);
  });

  it("catalogTypes는 고유하며 한글 자모/가나다순으로 정렬되어야 한다", () => {
    expect(catalogTypes.length).toBeGreaterThan(0);

    // 중복 검사
    const uniqueTypes = new Set(catalogTypes);
    expect(uniqueTypes.size).toBe(catalogTypes.length);

    // 정렬 검사
    const sorted = [...catalogTypes].sort((a, b) => a.localeCompare(b, "ko"));
    expect(catalogTypes).toEqual(sorted);
  });
});

describe("loadCatalog - isInfoInsufficient", () => {
  it("연회비와 혜택 요약이 모두 있으면 false를 반환해야 한다", () => {
    const entry: CatalogEntry = {
      sourceId: 1,
      sourceUrl: "",
      name: "정상 카드",
      issuer: "A사",
      category: "신용카드",
      annualFee: { "국내전용": 10000 },
      annualFeeText: "1만원",
      benefitSummary: "카페 10% 할인",
      benefits: [],
    };
    expect(isInfoInsufficient(entry)).toBe(false);
  });

  it("연회비가 없고 혜택 요약만 있으면 false를 반환해야 한다 (예: 연회비 없음 카드)", () => {
    const entry: CatalogEntry = {
      sourceId: 2,
      sourceUrl: "",
      name: "연회비 없음 카드",
      issuer: "B사",
      category: "체크카드",
      benefitSummary: "편의점 5% 할인",
      benefits: [],
    };
    expect(isInfoInsufficient(entry)).toBe(false);
  });

  it("연회비는 있으나 혜택 요약이 없으면 false를 반환해야 한다", () => {
    const entry: CatalogEntry = {
      sourceId: 3,
      sourceUrl: "",
      name: "혜택 요약 없는 카드",
      issuer: "C사",
      category: "신용카드",
      annualFee: { "국내전용": 5000 },
      annualFeeText: "5천원",
      benefitSummary: "",
      benefits: [],
    };
    expect(isInfoInsufficient(entry)).toBe(false);
  });

  it("연회비와 혜택 요약이 모두 비어있거나 undefined이면 true를 반환해야 한다", () => {
    const entry: CatalogEntry = {
      sourceId: 4,
      sourceUrl: "",
      name: "부실 카드",
      issuer: "D사",
      category: "신용카드",
      benefitSummary: "   ", // 공백만 있는 경우
      benefits: [],
    };
    expect(isInfoInsufficient(entry)).toBe(true);
  });
});

describe("splitBenefitSummary", () => {
  it("쉼표를 기준으로 혜택 항목을 나눈다", () => {
    expect(splitBenefitSummary("스타벅스 50% 할인, 대중교통 10% 할인,CGV 할인")).toEqual([
      "스타벅스 50% 할인",
      "대중교통 10% 할인",
      "CGV 할인",
    ]);
  });

  it("천 단위 구분 쉼표(1,500원)에서는 나누지 않는다", () => {
    expect(splitBenefitSummary("1,500원당 1마일 적립, 1,000원당 1마일 적립, PP카드 무료 제공")).toEqual([
      "1,500원당 1마일 적립",
      "1,000원당 1마일 적립",
      "PP카드 무료 제공",
    ]);
    expect(splitBenefitSummary("아파트관리비 5,000원 캐시백, 1,234,567원 한도")).toEqual([
      "아파트관리비 5,000원 캐시백",
      "1,234,567원 한도",
    ]);
  });

  it("숫자 뒤 쉼표라도 세 자리 숫자가 이어지지 않으면 항목 구분으로 본다", () => {
    expect(splitBenefitSummary("주유 할인 2,3번째 결제 1% 적립, 0.5% 적립,10포인트")).toEqual([
      "주유 할인 2",
      "3번째 결제 1% 적립",
      "0.5% 적립",
      "10포인트",
    ]);
  });

  it("비어 있거나 끝에 쉼표가 있으면 빈 항목을 만들지 않는다", () => {
    expect(splitBenefitSummary(undefined)).toEqual([]);
    expect(splitBenefitSummary("")).toEqual([]);
    expect(splitBenefitSummary("A 할인, ")).toEqual(["A 할인"]);
  });

  it("혜택 단어가 없는 가맹점 이름은 뒤 항목에 붙여 한 항목으로 유지한다", () => {
    expect(splitBenefitSummary("스타벅스 50% 할인, 대중교통 10% 할인, CGV, 롯데시네마 5,000원 할인")).toEqual([
      "스타벅스 50% 할인",
      "대중교통 10% 할인",
      "CGV, 롯데시네마 5,000원 할인",
    ]);
    expect(splitBenefitSummary("버스, 지하철, 택시 5% 할인, 온라인쇼핑 5,000원 할인")).toEqual([
      "버스, 지하철, 택시 5% 할인",
      "온라인쇼핑 5,000원 할인",
    ]);
  });

  it("환급·지원·바우처처럼 혜택 단어가 있는 항목은 따로 둔다", () => {
    expect(splitBenefitSummary("경차 유류세 환급, 임신/출산 진료비 지원, 주유 5% 할인")).toEqual([
      "경차 유류세 환급",
      "임신/출산 진료비 지원",
      "주유 5% 할인",
    ]);
  });

  it("마지막 조각은 혜택 단어가 없어도 버리지 않는다", () => {
    expect(splitBenefitSummary("주유 5% 할인, 마이위시카드")).toEqual(["주유 5% 할인", "마이위시카드"]);
  });
});
