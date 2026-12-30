import { describe, expect, it } from "vitest";
import { parseAnnualFeeText } from "@/lib/catalog/annualFeeText";
import { catalogCards } from "@/lib/catalog/loadCatalog";

describe("연회비 문구 해석", () => {
  it("가장 낮은 금액을 연회비로 쓴다", () => {
    expect(parseAnnualFeeText("국내전용 [10,000]원 / 해외겸용 [13,000]원")).toBe(10000);
    expect(parseAnnualFeeText("국내전용 30,000원 / 해외겸용 33,000원")).toBe(30000);
    expect(parseAnnualFeeText("해외겸용 [8,000]원")).toBe(8000);
  });

  it("없음이 있으면 0원이다", () => {
    expect(parseAnnualFeeText("국내전용 [없음] / 해외겸용 [없음]")).toBe(0);
    expect(parseAnnualFeeText("국내전용 [없음] / 해외겸용 [10,000]원")).toBe(0);
  });

  it("금액이 없으면 모른다", () => {
    expect(parseAnnualFeeText("")).toBeUndefined();
    expect(parseAnnualFeeText(undefined)).toBeUndefined();
    expect(parseAnnualFeeText("카드사 문의")).toBeUndefined();
  });

  it("카탈로그의 숫자 연회비는 문구에서 구한 값과 같다", () => {
    // "국내전용 [없음] / 해외겸용 [3,000]원"처럼 섞인 문구는 카드고릴라가 3,000원으로 주기도 해서 뺍니다(앱은 0원으로 봄).
    const mixed = (text: string) => /없음/.test(text) && /\d/.test(text);
    for (const entry of catalogCards) {
      if (entry.annualFeeText && !mixed(entry.annualFeeText) && parseAnnualFeeText(entry.annualFeeText) !== undefined) {
        expect(entry.annualFee).toBe(parseAnnualFeeText(entry.annualFeeText));
      }
    }
  });
});
