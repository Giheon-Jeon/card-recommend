import { useId, useState } from "react";
import { Download, History, Save, Trash2, Upload } from "lucide-react";
import type { SpendingProfile } from "@/types/card";
import type { CardEvaluation } from "@/types/recommendation";
import { formatWon } from "@/lib/format";
import { categories, categoryIds } from "@/lib/catalog/loadCatalog";
import {
  compareWithPreviousMonth,
  createSnapshot,
  getRecentSnapshots,
  isValidMonth,
  snapshotBestBenefit,
  toMonthKey,
  useSpendingHistory,
  type MonthlySnapshot,
} from "@/lib/spending/spendingHistory";
import { downloadSpendingHistoryCsv } from "@/lib/spending/spendingCsv";
import { MonthlyTrendChart } from "@/components/charts/MonthlyTrendChart";
import { useToast } from "@/contexts/useToast";

interface SpendingHistoryPanelProps {
  spending: SpendingProfile;
  /** 현재 지출 기준 추천 순위 (스냅샷에 상위 카드 저장) */
  ranked: CardEvaluation[];
  /** 기록을 시뮬레이터 지출로 불러오기 */
  onLoadSpending: (spending: SpendingProfile) => void;
  /** 테스트용 기준 날짜 */
  now?: Date;
}

const RANGE_OPTIONS = [6, 12] as const;

const monthText = (month: string) => `${month.slice(0, 4)}년 ${Number(month.slice(5))}월`;
const signedWon = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatWon(Math.abs(value))}`;

/**
 * [Issue #143] 월별 지출·예상 혜택 기록 저장/불러오기와 최근 6~12개월 추이 리포트.
 */
export function SpendingHistoryPanel({ spending, ranked, onLoadSpending, now }: SpendingHistoryPanelProps) {
  const ids = useId();
  const toast = useToast();
  const { history, saveSnapshot, removeSnapshot } = useSpendingHistory(categoryIds);
  const [month, setMonth] = useState(() => toMonthKey(now));
  const [range, setRange] = useState<(typeof RANGE_OPTIONS)[number]>(6);

  const totalSpend = Object.values(spending).reduce((sum, v) => sum + (v > 0 ? v : 0), 0);
  const exists = history.some((s) => s.month === month);
  const canSave = isValidMonth(month) && totalSpend > 0;

  const handleSave = () => {
    if (!canSave) return;
    saveSnapshot(createSnapshot(month, spending, ranked));
    toast.success(
      exists ? `${monthText(month)} 기록을 현재 지출로 덮어썼습니다.` : `${monthText(month)} 지출을 기록했습니다.`,
    );
  };

  const handleLoad = (snapshot: MonthlySnapshot) => {
    onLoadSpending(snapshot.spending);
    toast.info(`${monthText(snapshot.month)} 지출을 시뮬레이터에 불러왔습니다.`);
  };

  const handleRemove = (snapshot: MonthlySnapshot) => {
    removeSnapshot(snapshot.month);
    toast.info(`${monthText(snapshot.month)} 기록을 삭제했습니다.`);
  };

  const handleExport = () => {
    downloadSpendingHistoryCsv(history, categories, now);
    toast.success(`지출 기록 ${history.length}개월이 CSV 파일로 다운로드되었습니다.`);
  };

  const recent = getRecentSnapshots(history, range);
  const chartData = recent.map((s) => ({ month: s.month, spend: s.totalSpend, benefit: snapshotBestBenefit(s) }));
  const listed = [...history].reverse();

  return (
    <section
      aria-labelledby={`${ids}-title`}
      data-testid="spending-history-panel"
      className="rounded-xl border border-line bg-surface p-5 sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={`${ids}-title`} className="flex items-center gap-2 text-lg font-bold text-ink">
            <History className="h-5 w-5 text-ink-subtle" aria-hidden="true" />
            월별 지출 기록
          </h2>
          <p className="mt-0.5 text-sm text-ink-subtle">
            매달 지출을 기록해 두면 지출과 1위 카드 예상 혜택이 어떻게 바뀌는지 볼 수 있습니다.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-[13px] text-ink-subtle">
            기록할 달
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-accent"
            />
          </label>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            className="flex h-10 items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-bold text-on-accent hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-sunken disabled:text-ink-subtle"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {exists ? "이 달 기록 덮어쓰기" : "현재 지출 기록"}
          </button>
        </div>
      </div>
      {totalSpend === 0 && (
        <p className="mb-4 text-[13px] text-ink-subtle">지출을 입력해야 기록할 수 있습니다.</p>
      )}

      {history.length >= 2 ? (
        <div className="mb-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">최근 추이</h3>
            <div className="flex gap-0.5 rounded-lg bg-sunken p-0.5 text-[13px]">
              {RANGE_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={range === option}
                  onClick={() => setRange(option)}
                  className={`h-7 rounded-md px-2.5 font-medium transition-colors ${
                    range === option ? "bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-ink-subtle hover:text-ink"
                  }`}
                >
                  {option}개월
                </button>
              ))}
            </div>
          </div>
          <MonthlyTrendChart data={chartData} />
        </div>
      ) : (
        <p className="mb-5 rounded-lg border border-dashed border-line-strong px-4 py-5 text-center text-[13px] text-ink-subtle">
          {history.length === 0
            ? "아직 기록이 없습니다. 이번 달 지출부터 기록해 보세요."
            : "2개월 이상 기록하면 추이 차트가 나타납니다."}
        </p>
      )}

      {listed.length > 0 && (
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink">저장한 기록</h3>
          <button
            type="button"
            onClick={handleExport}
            title="저장한 월별 지출 기록을 CSV 파일로 내보내기"
            className="-mr-2 flex h-8 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-ink-muted hover:bg-sunken hover:text-ink"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            CSV 내보내기
          </button>
        </div>
      )}
      {listed.length > 0 && (
        <ul aria-label="월별 기록" className="flex flex-col overflow-hidden rounded-lg border border-line">
          {listed.map((snapshot) => {
            const comparison = compareWithPreviousMonth(history, snapshot.month);
            const best = snapshot.cards[0];
            return (
              <li
                key={snapshot.month}
                data-testid={`history-row-${snapshot.month}`}
                className="flex flex-col gap-2 border-b border-line px-4 py-3 last:border-b-0 sm:flex-row sm:items-center sm:gap-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-ink">{monthText(snapshot.month)}</p>
                  <p className="num text-[13px] text-ink-muted">
                    지출 {formatWon(snapshot.totalSpend)}
                    {best ? ` · 1위 ${best.name} ${signedWon(best.netMonthlyBenefit)}` : " · 조건을 충족한 카드 없음"}
                  </p>
                  {comparison && (
                    <p className="mt-1 flex flex-wrap gap-1.5 text-[12px]">
                      <span className="num rounded bg-sunken px-1.5 py-0.5 text-ink-muted">
                        전월 대비 지출 {signedWon(comparison.spendDelta)}
                      </span>
                      <span
                        className={`num rounded px-1.5 py-0.5 ${
                          comparison.benefitDelta > 0
                            ? "bg-accent-soft text-accent-ink"
                            : comparison.benefitDelta < 0
                              ? "bg-cost-soft text-cost"
                              : "bg-sunken text-ink-muted"
                        }`}
                      >
                        예상 혜택 {signedWon(comparison.benefitDelta)}
                      </span>
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleLoad(snapshot)}
                    aria-label={`${monthText(snapshot.month)} 지출 불러오기`}
                    className="flex h-8 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-ink-muted hover:bg-sunken hover:text-ink"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    불러오기
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemove(snapshot)}
                    aria-label={`${monthText(snapshot.month)} 기록 삭제`}
                    className="flex h-8 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-ink-muted hover:bg-cost-soft hover:text-cost"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    삭제
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
