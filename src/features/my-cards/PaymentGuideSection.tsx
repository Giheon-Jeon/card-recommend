import { Route } from "lucide-react";
import type { GuideCardRow, GuideSpending, PaymentGuide } from "@/lib/my-cards/paymentGuide";
import { formatWon } from "@/lib/format";

interface PaymentGuideSectionProps {
  guide: PaymentGuide | null;
  source: GuideSpending | null;
  categoryLabel: (categoryId: string) => string;
}

function sourceNote(source: GuideSpending): string {
  return source.source === "simulator"
    ? "시뮬레이터에 입력한 지출을 기준으로, 실적 기준과 월 한도까지 반영해 계산했어요."
    : source.months === 1
      ? "저장해 둔 지출 기록을 기준으로, 실적 기준과 월 한도까지 반영해 계산했어요."
      : `최근 ${source.months}개월 지출 기록의 월평균을 기준으로, 실적 기준과 월 한도까지 반영해 계산했어요.`;
}

function ProgressLine({ row }: { row: GuideCardRow }) {
  const { progress } = row;
  if (progress.status === "none") return null;
  if (progress.status === "unmet") {
    return (
      <p className="text-[13px] font-semibold text-cost">
        실적 <span className="num">{formatWon(progress.nextTierAmount ?? 0)}</span> 중{" "}
        <span className="num">{formatWon(progress.currentSpend)}</span> · <span className="num">{formatWon(progress.remainingToNextTier)}</span>{" "}
        더 써야 혜택을 받아요
      </p>
    );
  }
  if (progress.status === "max") return <p className="text-[13px] text-accent-ink">실적 최고 구간 달성</p>;
  return (
    <p className="text-[13px] text-ink-muted">
      실적 달성 · 다음 구간까지 <span className="num">{formatWon(progress.remainingToNextTier)}</span>
    </p>
  );
}

/** 가진 카드들로 이번 달 지출을 어떻게 나눠 결제하면 혜택이 가장 큰지 보여 줍니다. */
export function PaymentGuideSection({ guide, source, categoryLabel }: PaymentGuideSectionProps) {
  return (
    <section aria-labelledby="payment-guide-title" data-testid="payment-guide" className="flex flex-col gap-2">
      <div>
        <h3 id="payment-guide-title" className="flex items-center gap-1.5 text-[15px] font-bold text-ink">
          <Route className="h-[18px] w-[18px] text-ink-subtle" aria-hidden="true" />
          이번 달 결제 가이드
        </h3>
        <p className="mt-0.5 text-[13px] text-ink-subtle">
          {source
            ? sourceNote(source)
            : "혜택 시뮬레이터에서 카테고리별 지출을 입력하면, 어떤 지출을 어느 카드로 결제해야 혜택이 가장 큰지 알려 드려요."}
        </p>
      </div>

      {guide && (
        <>
          <p
            data-testid="payment-guide-summary"
            className="rounded-xl bg-accent-soft px-4 py-3 text-sm text-accent-ink sm:px-5"
          >
            가이드대로 결제하면 월 <span className="num font-bold">{formatWon(Math.round(guide.totalBenefit))}</span> 혜택
            {guide.gain >= 1
              ? (
                  <>
                    {" "}· {guide.singleBest.card.name} 한 장으로만 쓸 때보다{" "}
                    <span className="num font-bold">{formatWon(Math.round(guide.gain))}</span> 더 받아요
                  </>
                )
              : <> · 지금은 {guide.singleBest.card.name} 한 장으로 모두 결제하는 게 가장 좋아요</>}
          </p>

          <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {guide.rows.map((row) => (
              <li key={row.card.id} data-testid="payment-guide-row" className="flex flex-col gap-1.5 px-4 py-3.5 sm:px-5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className={`min-w-0 text-[15px] font-semibold ${row.spend > 0 ? "text-ink" : "text-ink-subtle"}`}>
                    {row.card.name}
                  </span>
                  {row.spend > 0 && (
                    <span className="num shrink-0 text-[15px] font-bold text-gain">
                      월 {formatWon(Math.round(row.monthlyBenefit))}
                    </span>
                  )}
                </div>
                {row.spend > 0 ? (
                  <>
                    <ul className="flex flex-wrap gap-1.5" aria-label={`${row.card.name} 결제 지출`}>
                      {row.categories.map((c) => (
                        <li key={c.category} className="rounded bg-sunken px-1.5 py-0.5 text-[13px] text-ink-muted">
                          {categoryLabel(c.category)} <span className="num">{formatWon(c.spend)}</span>
                        </li>
                      ))}
                    </ul>
                    <ProgressLine row={row} />
                  </>
                ) : (
                  <p className="text-[13px] text-ink-subtle">이번 달은 이 카드로 결제하지 않아도 돼요.</p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
