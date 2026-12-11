import { describe, it, expect, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import {
  createSnapshot,
  sanitizeHistory,
  upsertSnapshot,
  getRecentSnapshots,
  compareWithPreviousMonth,
  previousMonthKey,
  toMonthKey,
  isValidMonth,
  snapshotBestBenefit,
  useSpendingHistory,
  readStoredHistory,
  SPENDING_HISTORY_STORAGE_KEY,
  MAX_HISTORY_MONTHS,
  MAX_SNAPSHOT_CARDS,
  type MonthlySnapshot,
} from "@/lib/spending/spendingHistory";
import { categoryIds } from "@/lib/catalog/loadCatalog";
import type { CardEvaluation } from "@/types/recommendation";

const evaluation = (id: string, total: number, net: number, meetsMinimum = true): CardEvaluation => ({
  card: { id, name: `${id} 카드`, issuer: "테스트", cardType: "credit", annualFee: 0, tiers: [] },
  qualifyingSpend: 0,
  meetsMinimum,
  tierIndex: meetsMinimum ? 0 : null,
  breakdown: [],
  totalMonthlyBenefit: total,
  netMonthlyBenefit: net,
});

const snap = (month: string, totalSpend: number, best: number): MonthlySnapshot => ({
  month,
  spending: { cafe: totalSpend },
  totalSpend,
  cards: [{ id: "a", name: "A", monthlyBenefit: best, netMonthlyBenefit: best }],
  savedAt: "2026-01-01T00:00:00Z",
});

describe("spendingHistory - 순수 함수 (#143)", () => {
  it("월 키를 검증하고 직전 달을 계산해야 한다", () => {
    expect(isValidMonth("2026-12")).toBe(true);
    expect(isValidMonth("2026-13")).toBe(false);
    expect(isValidMonth("26-01")).toBe(false);
    expect(isValidMonth(202601)).toBe(false);
    expect(previousMonthKey("2026-01")).toBe("2025-12");
    expect(previousMonthKey("2026-10")).toBe("2026-09");
    expect(toMonthKey(new Date(2026, 0, 15))).toBe("2026-01");
  });

  it("스냅샷은 0원 카테고리를 빼고, 실적 충족 카드만 상위 N장 저장해야 한다", () => {
    const ranked = [
      evaluation("x", 9000, 9000, false),
      ...Array.from({ length: 7 }, (_, i) => evaluation(`c${i}`, 10000 - i, 9000 - i)),
    ];
    const s = createSnapshot("2026-12", { cafe: 50000, gas: 0, transport: 70000 }, ranked);
    expect(s.spending).toEqual({ cafe: 50000, transport: 70000 });
    expect(s.totalSpend).toBe(120000);
    expect(s.cards).toHaveLength(MAX_SNAPSHOT_CARDS);
    expect(s.cards[0]).toEqual({ id: "c0", name: "c0 카드", monthlyBenefit: 10000, netMonthlyBenefit: 9000 });
    expect(snapshotBestBenefit(s)).toBe(9000);
    expect(snapshotBestBenefit({ ...s, cards: [] })).toBe(0);
  });

  it("같은 달은 교체하고 월 순서로 정렬하며 최근 24개월만 유지해야 한다", () => {
    let history: MonthlySnapshot[] = [];
    history = upsertSnapshot(history, snap("2026-03", 100, 1));
    history = upsertSnapshot(history, snap("2026-01", 100, 1));
    history = upsertSnapshot(history, snap("2026-03", 300, 3));
    expect(history.map((s) => [s.month, s.totalSpend])).toEqual([
      ["2026-01", 100],
      ["2026-03", 300],
    ]);

    for (let i = 0; i < 30; i++) {
      const month = `20${10 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
      history = upsertSnapshot(history, snap(month, i, i));
    }
    expect(history).toHaveLength(MAX_HISTORY_MONTHS);
    expect(history[history.length - 1].month).toBe("2026-03");
    expect(getRecentSnapshots(history, 6)).toHaveLength(6);
  });

  it("전월 대비 지출·예상 혜택 증감을 계산하고, 전월 기록이 없으면 null이어야 한다", () => {
    const history = [snap("2026-11", 800000, 12000), snap("2026-12", 950000, 9000)];
    expect(compareWithPreviousMonth(history, "2026-12")).toEqual({
      previousMonth: "2026-11",
      spendDelta: 150000,
      benefitDelta: -3000,
    });
    expect(compareWithPreviousMonth(history, "2026-11")).toBeNull();
    expect(compareWithPreviousMonth([snap("2026-10", 1, 1), snap("2026-12", 1, 1)], "2026-12")).toBeNull();
  });

  it("저장 데이터의 잘못된 월·카테고리·카드·중복을 정리해야 한다", () => {
    const history = sanitizeHistory(
      [
        { month: "2026-12", spending: { cafe: 1000, hacker: 5, __proto__: { x: 1 }, gas: -3 }, cards: [{ id: 1 }, { id: "a", name: "A", monthlyBenefit: 1, netMonthlyBenefit: 1 }] },
        { month: "2026-12", spending: { cafe: 2000 }, cards: [] },
        { month: "bad", spending: {} },
        null,
      ],
      categoryIds,
    );
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ month: "2026-12", spending: { cafe: 2000 }, totalSpend: 2000 });
    expect(sanitizeHistory("not array", categoryIds)).toEqual([]);
  });
});

describe("spendingHistory - useSpendingHistory 훅 (#143)", () => {
  beforeEach(() => localStorage.clear());

  it("저장·삭제를 LocalStorage에 반영해야 한다", () => {
    const { result } = renderHook(() => useSpendingHistory(categoryIds));
    act(() => result.current.saveSnapshot(snap("2026-12", 5000, 100)));
    expect(readStoredHistory(categoryIds)).toHaveLength(1);

    act(() => result.current.removeSnapshot("2026-12"));
    expect(result.current.history).toEqual([]);
    expect(localStorage.getItem(SPENDING_HISTORY_STORAGE_KEY)).toBeNull();
  });

  it("손상된 저장 데이터는 빈 기록으로 시작해야 한다", () => {
    localStorage.setItem(SPENDING_HISTORY_STORAGE_KEY, "{oops");
    const { result } = renderHook(() => useSpendingHistory(categoryIds));
    expect(result.current.history).toEqual([]);
  });
});
