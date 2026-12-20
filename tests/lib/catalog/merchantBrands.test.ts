import { describe, expect, it } from "vitest";
import { clauseMerchants, findMerchantBrand } from "@/lib/catalog/merchantBrands";
import { catalogEntryToCard } from "@/lib/catalog/cardConverter";
import type { CatalogEntry } from "@/types/catalog";

const entry = (benefitSummary: string): CatalogEntry => ({
  sourceId: 1,
  sourceUrl: "",
  name: "테스트카드",
  issuer: "테스트",
  category: "신용",
  benefitSummary,
});

describe("clauseMerchants: 브랜드 한정 혜택 알아보기", () => {
  it.each([
    ["스타벅스 50% 할인", "cafe", ["스타벅스"]],
    ["스타벅스/커피빈 20% 할인", "cafe", ["스타벅스", "커피빈"]],
    ["커피빈 10% 청구할인", "cafe", ["커피빈"]],
    ["CU편의점 최대 15% 캐시백", "convenience", ["CU"]],
    ["KT통신요금 최대 13,000원 할인", "mobile", ["KT"]],
    ["하나로마트 10% 청구할인", "mart", ["하나로마트"]],
    ["이마트/트레이더스 최대 30% 청구할인", "mart", ["이마트"]],
    ["CGV영화관람권 5천원 할인", "culture", ["CGV"]],
    ["편의점, 배달의민족 5% 적립", "dining", ["배달의민족"]],
  ])("%s → %s %j", (clause, category, expected) => {
    expect(clauseMerchants(clause, category)).toEqual(expected);
  });

  it.each([
    ["커피전문점 20% 할인", "cafe"],
    ["커피/베이커리 10% 할인", "cafe"],
    ["편의점, 배달의민족 5% 적립", "convenience"],
    // 브랜드를 세 곳 이상 나열하면 카테고리 대부분이라 전체 혜택
    ["롯데마트・이마트・홈플러스 5% 캐시백", "mart"],
    ["SKT, KT, LGU+ 이동통신 요금 3% 청구할인", "mobile"],
    // "등"으로 예시를 든 경우
    ["넷플릭스・디즈니플러스 등 40% 청구할인", "culture"],
    // 브랜드 말고도 카테고리 전체를 가리키는 말이 있는 경우
    ["주요 카페/베이커리 5% 적립", "cafe"],
  ])("%s → %s 전체 혜택", (clause, category) => {
    expect(clauseMerchants(clause, category)).toBeUndefined();
  });
});

describe("catalogEntryToCard: 브랜드 한정 혜택", () => {
  it("브랜드 한정 혜택과 카테고리 전체 혜택을 따로 남긴다", () => {
    const card = catalogEntryToCard(entry("커피 10% 할인, 스타벅스 50% 할인"));
    const cafe = card.tiers[0].benefits.filter((b) => b.category === "cafe");
    expect(cafe).toHaveLength(2);
    expect(cafe.find((b) => !b.merchants)?.rate).toBe(0.1);
    expect(cafe.find((b) => b.merchants)).toMatchObject({ rate: 0.5, merchants: ["스타벅스"] });
  });

  it("문구 끝의 '| 카드 이름'은 혜택으로 읽지 않는다", () => {
    // 카드 이름의 "엘지유플러스"를 통신 혜택으로 읽던 문제
    const card = catalogEntryToCard(entry("커피 10% 할인 | 엘지유플러스 라서즐거운 체크카드"));
    expect(card.tiers[0].benefits.map((b) => b.category)).toEqual(["cafe"]);
  });

  it("'위버스'를 버스(교통)로 읽지 않는다", () => {
    const card = catalogEntryToCard(entry("위버스샵 2% 적립"));
    expect(card.tiers[0].benefits.some((b) => b.category === "transport")).toBe(false);
  });
});

describe("findMerchantBrand: 결제 내역 가맹점 → 브랜드", () => {
  it.each([
    ["스타벅스 강남역점", "cafe", "스타벅스"],
    ["쿠팡이츠", "dining", "쿠팡이츠"],
    ["쿠팡(로켓배송)", "onlineShopping", "쿠팡"],
    ["이마트24 역삼점", "convenience", "이마트24"],
    ["이마트 성수점", "mart", "이마트"],
  ])("%s (%s) → %s", (merchant, category, expected) => {
    expect(findMerchantBrand(merchant, category)?.id).toBe(expected);
  });

  it("브랜드가 아니거나 카테고리가 다르면 undefined", () => {
    expect(findMerchantBrand("동네 카페", "cafe")).toBeUndefined();
    expect(findMerchantBrand("스타벅스", "mart")).toBeUndefined();
  });
});
