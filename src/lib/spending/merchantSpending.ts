import { useCallback, useEffect, useState } from "react";
import type { MerchantSpending } from "@/types/card";
import type { ParsedSpendingItem } from "@/types/importer";
import { findMerchantBrand, getMerchantBrand } from "@/lib/catalog/merchantBrands";
import { isPlainObject, readJson, writeJson } from "@/lib/storage";

/**
 * 브랜드별 월 지출 (선택 입력).
 * 입력한 브랜드만 저장하며, 입력하지 않은 브랜드는 계산할 때 카테고리 지출의 일정 비율로 추정합니다.
 */
export const MERCHANT_SPENDING_STORAGE_KEY = "card-recommend:merchant-spending";

/** 저장소에서 읽은 값을 정리합니다. 모르는 브랜드와 음수·숫자가 아닌 값은 버리고 원 단위 정수로 내립니다. */
export function sanitizeMerchantSpending(value: unknown): MerchantSpending {
  const result: MerchantSpending = {};
  if (!isPlainObject(value)) return result;
  for (const [id, amount] of Object.entries(value)) {
    if (!getMerchantBrand(id)) continue;
    if (typeof amount === "number" && Number.isFinite(amount) && amount >= 0) result[id] = Math.floor(amount);
  }
  return result;
}

export function readStoredMerchantSpending(): MerchantSpending {
  return sanitizeMerchantSpending(readJson(MERCHANT_SPENDING_STORAGE_KEY));
}

function writeStoredMerchantSpending(value: MerchantSpending): void {
  writeJson(MERCHANT_SPENDING_STORAGE_KEY, Object.keys(value).length > 0 ? value : null);
}

/** 가져온 결제 내역에서 브랜드별 지출을 모읍니다. (가맹점 이름으로 브랜드를 알아봄, 취소 내역은 빼서 0원 아래로 내려가지 않게) */
export function merchantSpendingFromItems(items: ParsedSpendingItem[]): MerchantSpending {
  const totals: MerchantSpending = {};
  for (const item of items) {
    const brand = findMerchantBrand(item.merchant, item.category);
    if (!brand || !Number.isFinite(item.amount)) continue;
    totals[brand.id] = (totals[brand.id] ?? 0) + item.amount;
  }
  for (const id of Object.keys(totals)) totals[id] = Math.max(0, Math.floor(totals[id]));
  return totals;
}

/** 브랜드별 지출 상태를 관리하고 localStorage에 동기화합니다. */
export function useMerchantSpending() {
  const [merchantSpending, setState] = useState<MerchantSpending>(readStoredMerchantSpending);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === MERCHANT_SPENDING_STORAGE_KEY) setState(readStoredMerchantSpending());
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const update = useCallback((updater: (prev: MerchantSpending) => MerchantSpending) => {
    setState((prev) => {
      const next = updater(prev);
      writeStoredMerchantSpending(next);
      return next;
    });
  }, []);

  /** 브랜드 지출을 입력합니다. undefined면 입력을 지워 다시 추정값을 씁니다. */
  const setMerchantAmount = useCallback(
    (id: string, amount: number | undefined) =>
      update((prev) => {
        const next = { ...prev };
        if (amount === undefined || !Number.isFinite(amount)) delete next[id];
        else next[id] = Math.max(0, Math.floor(amount));
        return next;
      }),
    [update],
  );

  /** 결제 내역을 지출에 반영할 때 브랜드 지출도 함께 반영합니다. (덮어쓰기면 브랜드 지출도 새로 계산) */
  const applyImportedItems = useCallback(
    (items: ParsedSpendingItem[], mode: "merge" | "overwrite") =>
      update((prev) => {
        const imported = merchantSpendingFromItems(items);
        if (mode === "overwrite") return imported;
        const next = { ...prev };
        for (const [id, amount] of Object.entries(imported)) next[id] = (next[id] ?? 0) + amount;
        return next;
      }),
    [update],
  );

  const resetMerchantSpending = useCallback(() => update(() => ({})), [update]);

  return { merchantSpending, setMerchantAmount, applyImportedItems, resetMerchantSpending };
}
