import { useState, useMemo } from "react";
import { RotateCcw, PieChart } from "lucide-react";
import type { Category, SpendingProfile } from "@/types/card";
import { formatWon } from "@/lib/format";
import { getSliderMax } from "@/lib/spending/spendingProfile";
import type { SpendingPreset } from "@/lib/spending/spendingPresets";
import { SpendingPresetSelector } from "@/features/simulator/SpendingPresetSelector";
import { getCategoryExclusionNotice } from "@/lib/catalog/cardExclusionParser";
import { DonutChart } from "@/components/charts/DonutChart";
import { CATEGORY_COLORS, type ChartDataItem } from "@/components/charts/chartTypes";

interface SpendingSimulatorProps {
  categories: Category[];
  spending: SpendingProfile;
  onChange: (categoryId: string, value: number) => void;
  onReset?: () => void;
  onApplyPreset?: (preset: SpendingPreset) => void;
}

const QUICK_STEPS = [0, 50000, 100000, 200000, 300000];

export function SpendingSimulator({
  categories,
  spending,
  onChange,
  onReset,
  onApplyPreset,
}: SpendingSimulatorProps) {
  const [showChart, setShowChart] = useState(true);
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);

  const total = categories.reduce((sum, c) => sum + (spending[c.id] ?? 0), 0);

  const chartData: ChartDataItem[] = useMemo(() => {
    return categories.map((c) => ({
      id: c.id,
      label: c.label,
      value: spending[c.id] ?? 0,
      color: CATEGORY_COLORS[c.id],
    }));
  }, [categories, spending]);

  const handleResetClick = () => {
    if (typeof window !== "undefined" && typeof window.confirm === "function") {
      if (!window.confirm("모든 카테고리의 예상 월 지출액을 0원으로 초기화하시겠습니까?")) {
        return;
      }
    }
    onReset?.();
  };

  return (
    <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-ink">월 지출 시뮬레이터</h2>
          <p className="mt-0.5 text-sm text-ink-subtle">
            카테고리별 예상 월 지출액을 입력하면 추천 결과가 바로 갱신됩니다.
          </p>
        </div>
        <div className="text-right">
          <p className="text-[13px] text-ink-subtle">총 월 지출</p>
          <p className="num text-xl font-bold text-ink">{formatWon(total)}</p>
        </div>
      </div>

      <div className="no-print mb-4 flex flex-wrap items-center gap-1">
        {onReset && (
          <button
            type="button"
            onClick={handleResetClick}
            className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-ink-subtle transition-colors hover:bg-sunken hover:text-cost"
            title="모든 지출 입력값 0원으로 초기화"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>전체 초기화</span>
          </button>
        )}
        <button
          type="button"
          data-testid="toggle-spending-chart-btn"
          onClick={() => setShowChart((prev) => !prev)}
          aria-expanded={showChart}
          aria-controls="spending-donut-chart-section"
          className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-ink-subtle transition-colors hover:bg-sunken hover:text-ink"
        >
          <PieChart className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{showChart ? "차트 숨기기" : "비중 차트 보기"}</span>
        </button>
      </div>

      {onApplyPreset && (
        <div className="no-print">
          <SpendingPresetSelector
            categories={categories}
            spending={spending}
            onApplyPreset={onApplyPreset}
          />
        </div>
      )}

      {/* 카테고리별 지출 비중 도넛 차트 */}
      {showChart && (
        <div id="spending-donut-chart-section" className="mb-6">
          <DonutChart
            data={chartData}
            title="카테고리별 월 지출 비중"
            activeId={activeCategoryId}
            onHoverItem={setActiveCategoryId}
            className="border border-line"
          />
        </div>
      )}

      <div className="grid grid-cols-1 border-t border-line md:grid-cols-2 md:gap-x-8">
        {categories.map((category) => {
          const value = spending[category.id] ?? 0;
          const sliderMax = getSliderMax(value);
          const exclusionNotice = getCategoryExclusionNotice(category.id);
          const isCategoryActive = activeCategoryId === category.id;

          return (
            <div
              key={category.id}
              data-testid={`category-card-${category.id}`}
              onMouseEnter={() => setActiveCategoryId(category.id)}
              onMouseLeave={() => setActiveCategoryId(null)}
              className={`flex flex-col gap-2 border-b border-line py-4 transition-colors ${
                isCategoryActive ? "bg-accent-soft/40" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: CATEGORY_COLORS[category.id] ?? "#6366F1" }}
                    aria-hidden="true"
                  />
                  <span className="truncate text-[15px] font-semibold text-ink">{category.label}</span>
                  {exclusionNotice && (
                    <span
                      data-testid="category-exclusion-badge"
                      title={exclusionNotice}
                      className="shrink-0 cursor-help rounded bg-mark-soft px-1 text-[11px] font-semibold leading-5 text-mark-ink"
                    >
                      실적주의
                    </span>
                  )}
                </div>
                <label className="no-print flex h-9 w-36 shrink-0 items-center gap-1 rounded-md border border-line bg-surface px-2 focus-within:border-accent">
                  <input
                    type="number"
                    min={0}
                    step={10000}
                    value={value}
                    aria-label={`${category.label} 지출 금액 입력`}
                    onChange={(e) => onChange(category.id, Number(e.target.value) || 0)}
                    className="num w-full min-w-0 bg-transparent text-right text-[15px] font-semibold text-ink outline-none"
                  />
                  <span className="text-[13px] text-ink-subtle">원</span>
                </label>
                <span className="hidden text-[13px] font-semibold text-ink print:inline">{formatWon(value)}</span>
              </div>

              <div className="no-print flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={sliderMax}
                  step={10000}
                  value={value}
                  aria-label={`${category.label} 지출 슬라이더`}
                  onChange={(e) => onChange(category.id, Number(e.target.value))}
                  className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
                />
                <span className="num w-14 shrink-0 text-right text-[12px] text-ink-subtle">
                  최대 {sliderMax >= 10000 ? `${sliderMax / 10000}만` : `${sliderMax}원`}
                </span>
              </div>

              <div className="no-print flex flex-wrap gap-1">
                {QUICK_STEPS.map((step) => (
                  <button
                    key={step}
                    type="button"
                    onClick={() => onChange(category.id, step)}
                    className={`h-7 rounded-md px-2 text-[12px] font-medium transition-colors ${
                      value === step ? "bg-ink text-paper" : "bg-sunken text-ink-muted hover:text-ink"
                    }`}
                  >
                    {step === 0 ? "0" : `${step / 10000}만`}
                  </button>
                ))}
              </div>

              {exclusionNotice && value > 0 && (
                <p
                  data-testid="category-exclusion-tooltip"
                  className="rounded-md bg-mark-soft px-2.5 py-1.5 text-[12px] leading-snug text-mark-ink"
                >
                  {exclusionNotice}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
