import { useCallback, useEffect, useState } from "react";
import type { Category, SpendingProfile } from "@/types/card";
import type { ParsedSpendingItem } from "@/lib/importer/importerParser";
import { buildProfileFromPreset, type SpendingPreset } from "@/lib/spending/spendingPresets";
import { isPlainObject, readJson, writeJson } from "@/lib/storage";

export const SPENDING_STORAGE_KEY = "card-recommend:spending-profile";

export function getInitialSpending(categories: Category[]): SpendingProfile {
  return categories.reduce<SpendingProfile>((acc, category) => {
    acc[category.id] = 0;
    return acc;
  }, {});
}

export function getSliderMax(value: number): number {
  if (value > 5000000) return Math.ceil(value / 1000000) * 1000000;
  if (value > 3000000) return 5000000;
  if (value > 1000000) return 3000000;
  return 1000000;
}

/**
 * 저장소 등 외부에서 읽은 값을 지출 프로필로 정리합니다.
 * 알 수 없는 카테고리와 음수·숫자가 아닌 값은 버리고, 금액은 원 단위 정수로 내립니다.
 * 객체가 아니면 null을 반환합니다.
 */
export function sanitizeSpending(value: unknown, categories: Category[]): SpendingProfile | null {
  if (!isPlainObject(value)) return null;
  const result = getInitialSpending(categories);
  for (const category of categories) {
    const amount = value[category.id];
    if (typeof amount === "number" && Number.isFinite(amount) && amount >= 0) {
      result[category.id] = Math.floor(amount);
    }
  }
  return result;
}

export function readStoredSpending(categories: Category[]): SpendingProfile {
  return sanitizeSpending(readJson(SPENDING_STORAGE_KEY), categories) ?? getInitialSpending(categories);
}

export function writeStoredSpending(spending: SpendingProfile): void {
  writeJson(SPENDING_STORAGE_KEY, spending);
}

export function clearStoredSpending(): void {
  writeJson(SPENDING_STORAGE_KEY, null);
}

/**
 * 월 지출 프로필 상태를 관리하고 localStorage에 동기화하는 커스텀 훅입니다.
 */
export function useSpendingProfile(categories: Category[]) {
  const [spending, setSpendingState] = useState<SpendingProfile>(() =>
    readStoredSpending(categories),
  );

  // 다중 탭 및 외부 스토리지 변경 동기화
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === SPENDING_STORAGE_KEY) {
        setSpendingState(readStoredSpending(categories));
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [categories]);

  const updateCategory = useCallback((categoryId: string, value: number) => {
    setSpendingState((prev) => {
      const sanitizedValue = Math.max(0, Math.floor(value || 0));
      const next = { ...prev, [categoryId]: sanitizedValue };
      writeStoredSpending(next);
      return next;
    });
  }, []);

  const setSpending = useCallback(
    (updater: SpendingProfile | ((prev: SpendingProfile) => SpendingProfile)) => {
      setSpendingState((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        writeStoredSpending(next);
        return next;
      });
    },
    [],
  );

  const resetSpending = useCallback(() => {
    const initial = getInitialSpending(categories);
    setSpendingState(initial);
    writeStoredSpending(initial);
  }, [categories]);

  const applyImportedItems = useCallback(
    (items: ParsedSpendingItem[], mode: "merge" | "overwrite") => {
      setSpendingState((prev) => {
        const next = mode === "overwrite" ? getInitialSpending(categories) : { ...prev };
        items.forEach((item) => {
          if (next[item.category] !== undefined) {
            next[item.category] += item.amount;
          } else {
            next["etc"] = (next["etc"] || 0) + item.amount;
          }
        });
        // 환불/취소 내역으로 인해 음수가 되지 않도록 최소 0원 하한 보정
        Object.keys(next).forEach((key) => {
          next[key] = Math.max(0, Math.floor(next[key]));
        });
        writeStoredSpending(next);
        return next;
      });
    },
    [categories],
  );

  const applyPreset = useCallback(
    (preset: SpendingPreset) => {
      const next = buildProfileFromPreset(preset, categories);
      setSpendingState(next);
      writeStoredSpending(next);
      return next;
    },
    [categories],
  );

  return {
    spending,
    updateCategory,
    setSpending,
    resetSpending,
    applyImportedItems,
    applyPreset,
  };
}
