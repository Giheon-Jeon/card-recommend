import type { Category } from "@/types/card";
import type { MonthlySnapshot } from "@/lib/spending/spendingHistory";
import { downloadTextFile, toDateKey } from "@/lib/download";

/**
 * 월별 지출 기록을 CSV로 만듭니다. 저장된 기록은 달마다 카테고리 합계만 있으므로 한 달을 한 줄로 씁니다.
 */

type Cell = string | number;

/** 엑셀이 수식으로 읽는 첫 글자 (전각 기호 포함) */
const FORMULA_START = /^[=+\-@\t\r\n＝＋－＠]/;

/**
 * 셀 하나를 CSV 값으로 바꿉니다.
 * 글자는 수식으로 실행되지 않게 앞에 작은따옴표를 붙이고, 숫자는 음수여도 숫자 그대로 둡니다.
 */
function toCsvCell(value: Cell): string {
  if (typeof value === "number") return String(value);
  const text = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** 엑셀이 UTF-8로 읽도록 맨 앞에 BOM을 붙입니다. */
export function toCsv(rows: Cell[][]): string {
  return `\uFEFF${rows.map((row) => `${row.map(toCsvCell).join(",")}\r\n`).join("")}`;
}

/** 저장 시각(ISO)을 로컬 날짜로 바꿉니다. 시각이 없거나 읽을 수 없으면 빈 칸. */
function savedDate(savedAt: string): string {
  const date = new Date(savedAt);
  return Number.isNaN(date.getTime()) ? "" : toDateKey(date);
}

/** 기록을 오래된 달부터 한 줄씩 씁니다. 1위 카드가 없던 달은 카드 칸을 비웁니다. */
export function buildSpendingHistoryCsv(history: MonthlySnapshot[], categories: Category[]): string {
  const header = [
    "월",
    "총 지출(원)",
    ...categories.map((c) => `${c.label}(원)`),
    "1위 카드",
    "1위 카드 월 혜택(원)",
    "1위 카드 월 순혜택(원)",
    "기록한 날",
  ];
  const rows = history.map((snapshot): Cell[] => {
    const best = snapshot.cards[0];
    return [
      snapshot.month,
      snapshot.totalSpend,
      ...categories.map((c) => snapshot.spending[c.id] ?? 0),
      best?.name ?? "",
      best?.monthlyBenefit ?? "",
      best?.netMonthlyBenefit ?? "",
      savedDate(snapshot.savedAt),
    ];
  });
  return toCsv([header, ...rows]);
}

export function downloadSpendingHistoryCsv(history: MonthlySnapshot[], categories: Category[], now = new Date()) {
  downloadTextFile(
    `spending-history-${toDateKey(now)}.csv`,
    buildSpendingHistoryCsv(history, categories),
    "text/csv;charset=utf-8;",
  );
}
