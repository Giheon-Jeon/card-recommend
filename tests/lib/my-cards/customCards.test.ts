import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import {
  validateCustomCardInput,
  sanitizeCustomCards,
  useCustomCards,
  readStoredCustomCards,
  CUSTOM_CARDS_STORAGE_KEY,
  CUSTOM_CARD_LIMITS,
  isCustomCardId,
} from "@/lib/my-cards/customCards";
import { exportMyCards, parseAndValidateMyCardsBackup } from "@/lib/my-cards/myCardsBackup";
import { evaluateCard } from "@/lib/benefits/benefitCalculator";
import { rankCards } from "@/lib/benefits/recommender";
import { categoryIds } from "@/lib/catalog/loadCatalog";

const validInput = {
  name: "  지역화폐 카드  ",
  issuer: "",
  cardType: "check",
  annualFee: 0,
  tiers: [
    { minSpend: 500000, benefits: [{ category: "cafe", type: "discount", rate: 0.2, capPerMonth: 10000 }] },
    { minSpend: 0, benefits: [{ category: "cafe", type: "discount", rate: 0.1 }] },
  ],
};

describe("customCards - 입력 검증 (#142)", () => {
  it("정상 입력은 공백 제거·카드사 기본값·구간 오름차순으로 정규화해야 한다", () => {
    const result = validateCustomCardInput(validInput, categoryIds);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.name).toBe("지역화폐 카드");
    expect(result.value.issuer).toBe("직접 등록");
    expect(result.value.tiers.map((t) => t.minSpend)).toEqual([0, 500000]);
    expect(result.value.tiers[1].benefits[0]).toEqual({ category: "cafe", type: "discount", rate: 0.2, capPerMonth: 10000 });
  });

  it("필수값 누락·범위를 벗어난 값을 모두 오류로 알려야 한다", () => {
    const result = validateCustomCardInput(
      {
        name: "",
        cardType: "gold",
        annualFee: -1,
        tiers: [
          { minSpend: 0, benefits: [{ category: "unknown", rate: 0.1 }] },
          { minSpend: 0, benefits: [{ category: "cafe", rate: 1.5 }] },
        ],
      },
      categoryIds,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual(
      expect.arrayContaining([
        "카드 이름을 입력해 주세요.",
        "카드 유형(신용/체크)을 선택해 주세요.",
        "연회비는 0원 이상의 정수로 입력해 주세요.",
        "1구간 혜택 1: 카테고리를 선택해 주세요.",
        "2구간 혜택 1: 할인·적립률은 0% 초과 100% 이하로 입력해 주세요.",
      ]),
    );
  });

  it("같은 구간 내 카테고리 중복과 구간 금액 중복을 막아야 한다", () => {
    const dupCategory = validateCustomCardInput(
      { ...validInput, tiers: [{ minSpend: 0, benefits: [{ category: "cafe", rate: 0.1 }, { category: "cafe", rate: 0.2 }] }] },
      categoryIds,
    );
    expect(dupCategory.ok).toBe(false);

    const dupTier = validateCustomCardInput(
      {
        ...validInput,
        tiers: [
          { minSpend: 0, benefits: [{ category: "cafe", rate: 0.1 }] },
          { minSpend: 0, benefits: [{ category: "gas", rate: 0.1 }] },
        ],
      },
      categoryIds,
    );
    expect(dupTier.ok).toBe(false);
    if (!dupTier.ok) expect(dupTier.errors).toContain("전월실적 구간 금액이 중복되었습니다.");
  });

  it("구간 수 상한을 넘으면 거부해야 한다", () => {
    const tiers = Array.from({ length: CUSTOM_CARD_LIMITS.maxTiers + 1 }, (_, i) => ({
      minSpend: i * 100000,
      benefits: [{ category: "cafe", rate: 0.1 }],
    }));
    expect(validateCustomCardInput({ ...validInput, tiers }, categoryIds).ok).toBe(false);
  });

  it("저장소·백업의 잘못된 항목과 잘못된 id는 버려야 한다", () => {
    const cards = sanitizeCustomCards(
      [
        { ...validInput, id: "custom-abc" },
        { ...validInput, id: "catalog-1" },
        { ...validInput, id: "custom-abc" },
        { id: "custom-bad", name: "" },
        "string",
        null,
      ],
      categoryIds,
    );
    expect(cards.map((c) => c.id)).toEqual(["custom-abc"]);
    expect(cards[0].isCustom).toBe(true);
    expect(sanitizeCustomCards({ not: "array" }, categoryIds)).toEqual([]);
  });
});

describe("customCards - useCustomCards 훅 (#142)", () => {
  beforeEach(() => localStorage.clear());

  it("등록·수정·삭제 결과를 LocalStorage에 동기화해야 한다", () => {
    const { result } = renderHook(() => useCustomCards(categoryIds));

    let id = "";
    act(() => {
      const added = result.current.addCard(validInput);
      expect(added.ok).toBe(true);
      if (added.ok) id = added.card.id;
    });
    expect(isCustomCardId(id)).toBe(true);
    expect(readStoredCustomCards(categoryIds)).toHaveLength(1);

    act(() => {
      result.current.updateCard(id, { ...validInput, name: "이름 바꿈", annualFee: 12000 });
    });
    expect(result.current.cards[0]).toMatchObject({ id, name: "이름 바꿈", annualFee: 12000 });

    act(() => result.current.removeCard(id));
    expect(result.current.cards).toEqual([]);
    expect(localStorage.getItem(CUSTOM_CARDS_STORAGE_KEY)).toBeNull();
  });

  it("검증 실패 시 저장하지 않고 오류를 돌려줘야 한다", () => {
    const { result } = renderHook(() => useCustomCards(categoryIds));
    act(() => {
      const res = result.current.addCard({ ...validInput, name: "" });
      expect(res.ok).toBe(false);
    });
    expect(result.current.cards).toEqual([]);
  });

  it("저장소 쓰기 실패에도 화면 상태는 갱신되어야 한다", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
      removeItem: () => {},
      clear: () => {},
      key: () => null,
      length: 0,
    });
    try {
      const { result } = renderHook(() => useCustomCards(categoryIds));
      act(() => {
        result.current.addCard(validInput);
      });
      expect(result.current.cards).toHaveLength(1);
      expect(warn).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      warn.mockRestore();
    }
  });

  it("백업 복원은 merge(같은 id 덮어쓰기)와 overwrite를 지원해야 한다", () => {
    const { result } = renderHook(() => useCustomCards(categoryIds));
    act(() => {
      result.current.addCard(validInput);
    });
    const existingId = result.current.cards[0].id;
    const incoming = sanitizeCustomCards(
      [
        { ...validInput, id: existingId, name: "백업본" },
        { ...validInput, id: "custom-new1" },
      ],
      categoryIds,
    );

    act(() => {
      result.current.importCards(incoming, "merge");
    });
    expect(result.current.cards.map((c) => c.name)).toEqual(["백업본", "지역화폐 카드"]);

    act(() => {
      result.current.importCards([incoming[1]], "overwrite");
    });
    expect(result.current.cards.map((c) => c.id)).toEqual(["custom-new1"]);
  });
});

describe("customCards - 혜택 계산·백업 연동 (#142)", () => {
  const card = sanitizeCustomCards([{ ...validInput, id: "custom-calc" }], categoryIds)[0];

  it("입력한 전월실적 구간에 따라 혜택이 계산되어야 한다", () => {
    expect(evaluateCard(card, { cafe: 100000 }, false).totalMonthlyBenefit).toBe(10000); // 0원 구간 10%
    expect(evaluateCard(card, { cafe: 600000 }, false).totalMonthlyBenefit).toBe(10000); // 50만 구간 20%, 한도 1만원
    expect(rankCards([card], { cafe: 100000 })[0].card.id).toBe("custom-calc");
  });

  it("백업 파일에 커스텀 카드를 포함하고 다시 읽을 수 있어야 한다", () => {
    const json = exportMyCards([3], undefined, [card]);
    const parsed = parseAndValidateMyCardsBackup(json);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.cardIds).toEqual([3]);
      expect(parsed.customCards?.[0]).toMatchObject({ id: "custom-calc", name: "지역화폐 카드" });
    }
  });

  it("커스텀 카드만 있는 백업도 복원할 수 있고, 구버전 백업은 그대로 읽혀야 한다", () => {
    const onlyCustom = parseAndValidateMyCardsBackup(exportMyCards([], undefined, [card]));
    expect(onlyCustom).toMatchObject({ success: true, cardIds: [], count: 0 });

    const legacy = parseAndValidateMyCardsBackup(JSON.stringify({ version: 1, cardIds: [1, 2] }));
    expect(legacy).toMatchObject({ success: true, cardIds: [1, 2] });
    if (legacy.success) expect(legacy.customCards).toBeUndefined();
  });
});
