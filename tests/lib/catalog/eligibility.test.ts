import { describe, expect, it } from "vitest";
import { eligibilityRestriction } from "@/lib/catalog/eligibility";
import { catalogCards, findCatalogEntryByCardId } from "@/lib/catalog/loadCatalog";
import { getRecommendableCatalogCards } from "@/lib/catalog/recommendableCards";

describe("가입 대상 한정 카드", () => {
  it("카드 이름으로 대상을 알아낸다", () => {
    expect(eligibilityRestriction({ name: "하나 나라사랑카드" })).toBe("군 장병 전용");
    expect(eligibilityRestriction({ name: "KB국민 국민행복카드" })).toMatch(/바우처/);
    expect(eligibilityRestriction({ name: "KB국민 티머니노리학생증 체크카드(블루)" })).toBe("해당 학교 학생 전용");
    expect(eligibilityRestriction({ name: "카카오뱅크 개인사업자 체크카드" })).toBe("개인사업자 전용");
    expect(eligibilityRestriction({ name: "Kia Members 경차전용카드" })).toBe("경차 보유자 전용");
    // 하이패스·모바일 전용처럼 누구나 발급받을 수 있는 카드는 한정 카드가 아닙니다.
    expect(eligibilityRestriction({ name: "신한카드 하이패스(전용) 체크" })).toBeNull();
    expect(eligibilityRestriction({ name: "일년의 설렘카드(모바일전용)" })).toBeNull();
  });

  it("전체 카드 추천 대상에서 뺀다", () => {
    const recommendable = getRecommendableCatalogCards().map((c) => findCatalogEntryByCardId(c.id)!);
    expect(recommendable.some((e) => eligibilityRestriction(e))).toBe(false);
    expect(catalogCards.some((e) => eligibilityRestriction(e))).toBe(true);
  });
});
