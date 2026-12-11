import { useCallback, useEffect, useState } from "react";
import type { SpendingProfile } from "@/types/card";
import type { CardEvaluation } from "@/types/recommendation";

/**
 * [Issue #143] 월별(YYYY-MM) 지출·예상 혜택 스냅샷 기록.
 * LocalStorage에 최근 MAX_HISTORY_MONTHS개월만 유지합니다.
 */

export const SPENDING_HISTORY_STORAGE_KEY = "card-recommend:spending-history";
export const MAX_HISTORY_MONTHS = 24;
/** 스냅샷에 저장할 카드 수 (순혜택 상위) */
export const MAX_SNAPSHOT_CARDS = 5;

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

export interface SnapshotCard {
  id: string;
  name: string;
  monthlyBenefit: number;
  netMonthlyBenefit: number;
}

export interface MonthlySnapshot {
  month: string;
  spending: SpendingProfile;
  totalSpend: number;
  /** 순혜택 상위 카드들 (첫 번째가 그 달의 1위) */
  cards: SnapshotCard[];
  savedAt: string;
}

export interface MonthComparison {
  previousMonth: string;
  spendDelta: number;
  benefitDelta: number;
}

export function isValidMonth(month: unknown): month is string {
  if (typeof month !== "string") return false;
  const match = MONTH_PATTERN.exec(month);
  if (!match) return false;
  const year = Number(match[1]);
  return year >= 2000 && year <= 2100;
}

/** Date → "YYYY-MM" (로컬 시간 기준) */
export function toMonthKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** "YYYY-MM"의 직전 달 */
export function previousMonthKey(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** 스냅샷의 대표 예상 혜택 = 그 달 1위 카드의 월 순혜택 (카드가 없으면 0) */
export function snapshotBestBenefit(snapshot: MonthlySnapshot): number {
  return snapshot.cards[0]?.netMonthlyBenefit ?? 0;
}

/** 현재 시뮬레이터 상태로 스냅샷을 만듭니다. */
export function createSnapshot(
  month: string,
  spending: SpendingProfile,
  ranked: CardEvaluation[],
  savedAt = new Date().toISOString(),
): MonthlySnapshot {
  const cleanSpending: SpendingProfile = {};
  let totalSpend = 0;
  for (const [id, value] of Object.entries(spending)) {
    const amount = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
    if (amount > 0) {
      cleanSpending[id] = amount;
      totalSpend += amount;
    }
  }
  const cards = ranked
    .filter((r) => r.meetsMinimum)
    .slice(0, MAX_SNAPSHOT_CARDS)
    .map((r) => ({
      id: r.card.id,
      name: r.card.name,
      monthlyBenefit: Math.round(r.totalMonthlyBenefit),
      netMonthlyBenefit: Math.round(r.netMonthlyBenefit),
    }));
  return { month, spending: cleanSpending, totalSpend, cards, savedAt };
}

function sanitizeSnapshot(raw: unknown, categoryIds: ReadonlySet<string>): MonthlySnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (!isValidMonth(obj.month)) return null;

  const spending: SpendingProfile = {};
  let totalSpend = 0;
  if (obj.spending && typeof obj.spending === "object" && !Array.isArray(obj.spending)) {
    for (const id of categoryIds) {
      const value = (obj.spending as Record<string, unknown>)[id];
      if (typeof value === "number" && Number.isFinite(value) && value > 0) {
        spending[id] = Math.floor(value);
        totalSpend += spending[id];
      }
    }
  }

  const cards: SnapshotCard[] = Array.isArray(obj.cards)
    ? obj.cards
        .filter(
          (c): c is SnapshotCard =>
            Boolean(c) &&
            typeof c === "object" &&
            typeof (c as SnapshotCard).id === "string" &&
            typeof (c as SnapshotCard).name === "string" &&
            Number.isFinite((c as SnapshotCard).monthlyBenefit) &&
            Number.isFinite((c as SnapshotCard).netMonthlyBenefit),
        )
        .slice(0, MAX_SNAPSHOT_CARDS)
        .map((c) => ({ id: c.id, name: c.name, monthlyBenefit: c.monthlyBenefit, netMonthlyBenefit: c.netMonthlyBenefit }))
    : [];

  return {
    month: obj.month,
    spending,
    totalSpend,
    cards,
    savedAt: typeof obj.savedAt === "string" ? obj.savedAt : "",
  };
}

/** 원시 데이터를 월 오름차순·중복 제거·최근 N개월로 정리합니다. */
export function sanitizeHistory(raw: unknown, categoryIds: readonly string[]): MonthlySnapshot[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set(categoryIds);
  const byMonth = new Map<string, MonthlySnapshot>();
  for (const item of raw) {
    const snapshot = sanitizeSnapshot(item, allowed);
    if (snapshot) byMonth.set(snapshot.month, snapshot);
  }
  return Array.from(byMonth.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-MAX_HISTORY_MONTHS);
}

/** 스냅샷을 추가(같은 달은 교체)하고 최근 N개월만 남깁니다. */
export function upsertSnapshot(history: MonthlySnapshot[], snapshot: MonthlySnapshot): MonthlySnapshot[] {
  return [...history.filter((s) => s.month !== snapshot.month), snapshot]
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-MAX_HISTORY_MONTHS);
}

/** 최근 count개월 기록 (월 오름차순) */
export function getRecentSnapshots(history: MonthlySnapshot[], count: number): MonthlySnapshot[] {
  return history.slice(-Math.max(0, count));
}

/** 바로 앞 달 기록과 비교. 앞 달 기록이 없으면 null */
export function compareWithPreviousMonth(history: MonthlySnapshot[], month: string): MonthComparison | null {
  const current = history.find((s) => s.month === month);
  const prevKey = previousMonthKey(month);
  const previous = history.find((s) => s.month === prevKey);
  if (!current || !previous) return null;
  return {
    previousMonth: prevKey,
    spendDelta: current.totalSpend - previous.totalSpend,
    benefitDelta: snapshotBestBenefit(current) - snapshotBestBenefit(previous),
  };
}

export function readStoredHistory(categoryIds: readonly string[]): MonthlySnapshot[] {
  try {
    const raw = localStorage.getItem(SPENDING_HISTORY_STORAGE_KEY);
    return raw ? sanitizeHistory(JSON.parse(raw), categoryIds) : [];
  } catch {
    return [];
  }
}

function writeStoredHistory(history: MonthlySnapshot[]): void {
  try {
    if (history.length === 0) localStorage.removeItem(SPENDING_HISTORY_STORAGE_KEY);
    else localStorage.setItem(SPENDING_HISTORY_STORAGE_KEY, JSON.stringify(history));
  } catch (error) {
    console.warn("월별 지출 기록을 저장하지 못했습니다:", error);
  }
}

export function useSpendingHistory(categoryIds: readonly string[]) {
  const [history, setHistory] = useState<MonthlySnapshot[]>(() => readStoredHistory(categoryIds));

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === SPENDING_HISTORY_STORAGE_KEY) setHistory(readStoredHistory(categoryIds));
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [categoryIds]);

  const saveSnapshot = useCallback((snapshot: MonthlySnapshot) => {
    setHistory((prev) => {
      const next = upsertSnapshot(prev, snapshot);
      writeStoredHistory(next);
      return next;
    });
  }, []);

  const removeSnapshot = useCallback((month: string) => {
    setHistory((prev) => {
      const next = prev.filter((s) => s.month !== month);
      writeStoredHistory(next);
      return next;
    });
  }, []);

  return { history, saveSnapshot, removeSnapshot };
}
