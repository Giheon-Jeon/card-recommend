import { describe, expect, it } from "vitest";
import { splitBenefitSummary } from "@/lib/catalog/loadCatalog";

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
