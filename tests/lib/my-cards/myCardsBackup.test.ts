import { describe, it, expect, vi } from "vitest";
import {
  exportMyCards,
  parseAndValidateMyCardsBackup,
  downloadMyCardsBackup,
} from "@/lib/my-cards/myCardsBackup";
import type { CustomCard } from "@/lib/my-cards/customCards";

const validCustomCard: CustomCard = {
  id: "custom-abc123",
  name: "지역화폐 카드",
  issuer: "직접 등록",
  cardType: "check",
  annualFee: 0,
  tiers: [{ minSpend: 0, benefits: [{ category: "cafe", type: "discount", rate: 0.1 }] }],
  isCustom: true,
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("exportMyCards", () => {
  it("메타데이터가 없는 카드 목록은 items 필드 없이 cardIds만 내보내야 한다", () => {
    const json = JSON.parse(exportMyCards([1, 2, 3]));
    expect(json.version).toBe(1);
    expect(json.cardIds).toEqual([1, 2, 3]);
    expect(json).not.toHaveProperty("items");
    expect(json).not.toHaveProperty("customCards");
  });

  it("발급월 등 메타데이터가 있는 카드가 하나라도 있으면 items를 포함해야 한다", () => {
    const json = JSON.parse(
      exportMyCards([1, 2], [{ sourceId: 1, issuedMonth: "2024-05" }, { sourceId: 2 }]),
    );
    expect(json.items).toEqual([{ sourceId: 1, issuedMonth: "2024-05" }, { sourceId: 2 }]);
  });

  it("커스텀 카드가 있으면 customCards 필드를 포함해야 한다", () => {
    const json = JSON.parse(exportMyCards([], undefined, [validCustomCard]));
    expect(json.customCards).toEqual([validCustomCard]);
  });
});

describe("parseAndValidateMyCardsBackup", () => {
  it("빈 문자열은 에러를 반환해야 한다", () => {
    const result = parseAndValidateMyCardsBackup("");
    expect(result).toEqual({ success: false, error: "파일 내용이 비어 있습니다." });
  });

  it("공백만 있는 문자열도 에러를 반환해야 한다", () => {
    const result = parseAndValidateMyCardsBackup("   ");
    expect(result.success).toBe(false);
  });

  it("올바른 JSON이 아니면 에러를 반환해야 한다", () => {
    const result = parseAndValidateMyCardsBackup("{invalid json");
    expect(result).toEqual({ success: false, error: "올바른 JSON 형식이 아닙니다." });
  });

  describe("레거시 배열 포맷", () => {
    it("순수 숫자 배열(cardIds 레거시 포맷)을 파싱해야 한다", () => {
      const result = parseAndValidateMyCardsBackup(JSON.stringify([1, 2, 3]));
      expect(result).toEqual({ success: true, cardIds: [1, 2, 3], count: 3 });
    });

    it("sourceId를 가진 MyCardItem 객체 배열을 파싱하고 items로 마이그레이션해야 한다", () => {
      const result = parseAndValidateMyCardsBackup(
        JSON.stringify([{ sourceId: 1, issuedMonth: "2024-05" }, { sourceId: 2 }]),
      );
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(result.cardIds).toEqual([1, 2]);
      expect(result.items).toEqual([
        { sourceId: 1, issuedMonth: "2024-05" },
        { sourceId: 2 },
      ]);
    });

    it("sourceId 객체와 순수 숫자가 섞인 배열도 각 항목을 올바르게 ID로 변환해야 한다", () => {
      const result = parseAndValidateMyCardsBackup(JSON.stringify([{ sourceId: 1 }, 2]));
      expect(result).toEqual({
        success: true,
        cardIds: [1, 2],
        count: 2,
        items: [{ sourceId: 1 }, { sourceId: 2 }],
      });
    });

    it("중복된 카드 ID는 하나로 합쳐야 한다", () => {
      const result = parseAndValidateMyCardsBackup(JSON.stringify([1, 2, 1, 3, 2]));
      expect(result).toEqual({ success: true, cardIds: [1, 2, 3], count: 3 });
    });
  });

  describe("cardIds 객체 포맷", () => {
    it("cardIds + items를 모두 가진 표준 백업을 파싱해야 한다", () => {
      const result = parseAndValidateMyCardsBackup(
        JSON.stringify({ version: 1, cardIds: [1, 2], items: [{ sourceId: 1, annualFeeMonth: 3 }] }),
      );
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(result.cardIds).toEqual([1, 2]);
      expect(result.items).toEqual([{ sourceId: 1, annualFeeMonth: 3 }, { sourceId: 2 }]);
    });

    it("아직 쓰이지 않는 미래 버전 번호가 적혀 있어도 cardIds/items 구조만 맞으면 정상 파싱해야 한다", () => {
      const result = parseAndValidateMyCardsBackup(
        JSON.stringify({ version: 2, cardIds: [5], items: [{ sourceId: 5 }] }),
      );
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(result.cardIds).toEqual([5]);
    });

    it("customCards를 함께 포함한 백업은 customCards 필드도 반환해야 한다", () => {
      const result = parseAndValidateMyCardsBackup(
        JSON.stringify({ cardIds: [1], customCards: [validCustomCard] }),
      );
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(result.customCards).toEqual([validCustomCard]);
    });

    it("스키마와 일치하지 않는 customCards 항목은 조용히 걸러내야 한다", () => {
      const result = parseAndValidateMyCardsBackup(
        JSON.stringify({ cardIds: [1], customCards: [{ id: "not-a-valid-id", name: "" }] }),
      );
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(result.customCards).toBeUndefined();
    });

    it("cardIds가 배열이 아니면 에러를 반환해야 한다", () => {
      const result = parseAndValidateMyCardsBackup(JSON.stringify({ cardIds: "not-array" }));
      expect(result).toEqual({ success: false, error: "카드 목록(cardIds)이 배열 형식이 아닙니다." });
    });

    it("cardIds가 빈 배열이고 customCards도 없으면 에러를 반환해야 한다", () => {
      const result = parseAndValidateMyCardsBackup(JSON.stringify({ cardIds: [] }));
      expect(result).toEqual({ success: false, error: "백업 파일에 저장된 카드 목록이 없습니다." });
    });

    it("cardIds가 빈 배열이어도 customCards가 있으면 성공으로 처리해야 한다", () => {
      const result = parseAndValidateMyCardsBackup(
        JSON.stringify({ cardIds: [], customCards: [validCustomCard] }),
      );
      expect(result).toEqual({
        success: true,
        cardIds: [],
        count: 0,
        customCards: [validCustomCard],
      });
    });

    it("정수가 아니거나 0 이하인 카드 ID가 섞여 있으면 에러를 반환해야 한다", () => {
      const nonInteger = parseAndValidateMyCardsBackup(JSON.stringify({ cardIds: [1, 2.5] }));
      expect(nonInteger.success).toBe(false);

      const zeroOrNegative = parseAndValidateMyCardsBackup(JSON.stringify({ cardIds: [1, 0] }));
      expect(zeroOrNegative.success).toBe(false);

      const notANumber = parseAndValidateMyCardsBackup(JSON.stringify({ cardIds: ["abc"] }));
      expect(notANumber.success).toBe(false);
      if (notANumber.success) return;
      expect(notANumber.error).toContain("유효하지 않은 카드 ID");
    });
  });

  describe("items 전용 포맷 (cardIds 없음)", () => {
    it("cardIds 없이 items 배열만 있어도 cardIds를 역산해 파싱해야 한다", () => {
      const result = parseAndValidateMyCardsBackup(
        JSON.stringify({ items: [{ sourceId: 1, expiryDate: "05/29" }, { sourceId: 2 }] }),
      );
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(result.cardIds).toEqual([1, 2]);
      expect(result.items).toEqual([
        { sourceId: 1, expiryDate: "05/29" },
        { sourceId: 2 },
      ]);
    });

    it("items 배열 안에 sourceId가 없는 원시 값이 섞여 있어도 그대로 ID 후보로 취급해야 한다", () => {
      const result = parseAndValidateMyCardsBackup(JSON.stringify({ items: [{ sourceId: 1 }, 7] }));
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(result.cardIds).toEqual([1, 7]);
    });
  });

  describe("스키마 불일치/잘못된 형식", () => {
    it("cardIds도 items도 없는 객체는 스키마 불일치 에러를 반환해야 한다", () => {
      const result = parseAndValidateMyCardsBackup(JSON.stringify({ foo: "bar" }));
      expect(result).toEqual({
        success: false,
        error: "내 카드 백업 스키마와 일치하지 않는 형식입니다.",
      });
    });

    it("객체도 배열도 아닌 최상위 값(문자열)은 스키마 불일치 에러를 반환해야 한다", () => {
      const result = parseAndValidateMyCardsBackup(JSON.stringify("hello"));
      expect(result).toEqual({
        success: false,
        error: "내 카드 백업 스키마와 일치하지 않는 형식입니다.",
      });
    });

    it("null 값은 스키마 불일치 에러를 반환해야 한다", () => {
      const result = parseAndValidateMyCardsBackup(JSON.stringify(null));
      expect(result).toEqual({
        success: false,
        error: "내 카드 백업 스키마와 일치하지 않는 형식입니다.",
      });
    });

    it("숫자 하나만 있는 최상위 값도 스키마 불일치 에러를 반환해야 한다", () => {
      const result = parseAndValidateMyCardsBackup(JSON.stringify(42));
      expect(result.success).toBe(false);
    });
  });
});

describe("downloadMyCardsBackup", () => {
  it("Blob URL 생성 → 앵커 클릭 → URL 해제까지 전체 다운로드 흐름을 수행해야 한다", () => {
    vi.useFakeTimers();
    const blobUrl = "blob:mock-url";
    const createSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue(blobUrl);
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      downloadMyCardsBackup([1, 2, 3], undefined, [validCustomCard]);

      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeSpy).not.toHaveBeenCalled();

      vi.runAllTimers();
      expect(revokeSpy).toHaveBeenCalledWith(blobUrl);
    } finally {
      createSpy.mockRestore();
      revokeSpy.mockRestore();
      clickSpy.mockRestore();
      vi.useRealTimers();
    }
  });
});
