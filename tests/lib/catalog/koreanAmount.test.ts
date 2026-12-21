import { describe, it, expect } from "vitest";
import { averageKoreanAmount, parseKoreanAmount } from "@/lib/catalog/koreanAmount";

describe("koreanAmount", () => {
  it("한국어 금액 표기를 숫자로 바꾼다", () => {
    expect(parseKoreanAmount("1만 5천원")).toBe(15000);
    expect(parseKoreanAmount("1.5만")).toBe(15000);
    expect(parseKoreanAmount("3천")).toBe(3000);
    expect(parseKoreanAmount("1500")).toBe(1500);
    expect(parseKoreanAmount("만원")).toBeNull();
  });

  it("범위 금액의 평균을 내고, 앞 숫자에 단위가 없으면 뒤 숫자의 단위를 따른다", () => {
    expect(averageKoreanAmount("2", "4천")).toBe(3000);
    expect(averageKoreanAmount("1", "2만")).toBe(15000);
    expect(averageKoreanAmount("3천", "5천")).toBe(4000);
    expect(averageKoreanAmount("200", "600")).toBe(400);
    expect(averageKoreanAmount("5천")).toBe(5000);
    expect(averageKoreanAmount("만")).toBeNull();
  });
});
