import { afterEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  MERCHANT_SPENDING_STORAGE_KEY,
  merchantSpendingFromItems,
  readStoredMerchantSpending,
  sanitizeMerchantSpending,
  useMerchantSpending,
} from "@/lib/spending/merchantSpending";

afterEach(() => localStorage.clear());

describe("브랜드별 지출 저장", () => {
  it("모르는 브랜드와 잘못된 금액은 버리고 원 단위로 내린다", () => {
    expect(sanitizeMerchantSpending({ 스타벅스: 12345.6, 없는브랜드: 1000, CGV: -1, 쿠팡: "10" })).toEqual({
      스타벅스: 12345,
    });
    expect(sanitizeMerchantSpending(null)).toEqual({});
  });

  it("결제 내역에서 브랜드별 지출을 모으고 취소 내역은 뺀다", () => {
    const items = [
      { merchant: "스타벅스 강남역점", amount: 6000, category: "cafe" },
      { merchant: "스타벅스 역삼점", amount: 4500, category: "cafe" },
      { merchant: "스타벅스 승인취소", amount: -4500, category: "cafe" },
      { merchant: "이마트 성수점", amount: 52000, category: "mart" },
      { merchant: "동네 빵집", amount: 3000, category: "cafe" },
    ];
    expect(merchantSpendingFromItems(items)).toEqual({ 스타벅스: 6000, 이마트: 52000 });
  });

  it("입력·지우기·가져오기·초기화가 저장소에 반영된다", () => {
    const { result } = renderHook(() => useMerchantSpending());

    act(() => result.current.setMerchantAmount("스타벅스", 30000));
    expect(readStoredMerchantSpending()).toEqual({ 스타벅스: 30000 });

    act(() => result.current.applyImportedItems([{ merchant: "스타벅스", amount: 5000, category: "cafe" }], "merge"));
    expect(result.current.merchantSpending).toEqual({ 스타벅스: 35000 });

    act(() => result.current.applyImportedItems([{ merchant: "CGV 용산", amount: 14000, category: "culture" }], "overwrite"));
    expect(result.current.merchantSpending).toEqual({ CGV: 14000 });

    act(() => result.current.setMerchantAmount("CGV", undefined));
    expect(result.current.merchantSpending).toEqual({});
    expect(localStorage.getItem(MERCHANT_SPENDING_STORAGE_KEY)).toBeNull();

    act(() => result.current.setMerchantAmount("쿠팡", 10000));
    act(() => result.current.resetMerchantSpending());
    expect(result.current.merchantSpending).toEqual({});
  });
});
