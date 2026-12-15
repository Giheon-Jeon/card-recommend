import { ArrowRight, CalendarClock } from "lucide-react";
import type { CatalogEntry } from "@/types/catalog";
import type { RenewalCheckItem, RenewalVerdict, SpendingMix } from "@/lib/my-cards/renewalCheck";
import { formatWon } from "@/lib/format";
import { SignedWon } from "@/features/my-cards/SignedWon";

interface RenewalCheckSectionProps {
  items: RenewalCheckItem[];
  mix: SpendingMix | null;
  onShowDetail: (entry: CatalogEntry) => void;
}

const VERDICT: Record<RenewalVerdict, { label: string; className: string }> = {
  keep: { label: "유지", className: "bg-accent-soft text-accent-ink" },
  switch: { label: "교체 검토", className: "bg-mark-soft text-mark-ink" },
  cancel: { label: "해지 검토", className: "bg-cost-soft text-cost" },
};

function mixNote(mix: SpendingMix | null): string {
  if (!mix) {
    return "카테고리별 지출을 몰라 월 사용액을 혜택 항목에 고르게 나눠 계산했어요. 시뮬레이터에서 지출을 입력하거나 기록을 저장하면 더 정확해지고, 더 나은 카드도 찾아 드려요.";
  }
  const basis = mix.source === "history" ? `최근 ${mix.months}개월 지출 기록` : "시뮬레이터에 입력한 지출";
  return `카드마다 정한 월 사용액을 ${basis}의 카테고리 비율로 나눠 실적 기준과 월 한도까지 반영해 계산했어요.`;
}

/** 연회비가 있는 카드의 갱신 전 점검: 연간 혜택 대비 연회비, 유지·교체·해지 판단, 더 나은 카드 */
export function RenewalCheckSection({ items, mix, onShowDetail }: RenewalCheckSectionProps) {
  if (items.length === 0) return null;

  return (
    <section aria-labelledby="renewal-check-title" data-testid="renewal-check" className="flex flex-col gap-2">
      <div>
        <h3 id="renewal-check-title" className="flex items-center gap-1.5 text-[15px] font-bold text-ink">
          <CalendarClock className="h-[18px] w-[18px] text-ink-subtle" aria-hidden="true" />
          연회비 갱신 점검
        </h3>
        <p className="mt-0.5 text-[13px] text-ink-subtle">{mixNote(mix)}</p>
      </div>

      <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {items.map(({ entry, status, verdict, alternative }) => {
          const { renewal } = status;
          return (
            <li key={entry.sourceId} data-testid="renewal-check-item" className="flex flex-col gap-2 px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={`rounded px-1.5 py-0.5 text-[12px] font-bold ${VERDICT[verdict].className}`}>
                  {VERDICT[verdict].label}
                </span>
                <span className="min-w-0 text-[15px] font-semibold text-ink">{entry.name}</span>
                {renewal.annualFeeDday && (
                  <span
                    className={`num rounded px-1.5 py-0.5 text-[12px] font-semibold ${
                      renewal.annualFeeDday.isUrgent ? "bg-cost-soft text-cost" : "bg-sunken text-ink-muted"
                    }`}
                  >
                    {renewal.annualFeeDday.dDayLabel}
                  </span>
                )}
              </div>

              <p className="text-[13px] text-ink-muted">
                월 <span className="num">{formatWon(status.spend)}</span> 쓰면 연 혜택{" "}
                <span className="num font-semibold text-ink">{formatWon(renewal.annualBenefit)}</span> − 연회비{" "}
                <span className="num font-semibold text-ink">{formatWon(renewal.annualFee)}</span> ={" "}
                <SignedWon value={renewal.annualNetBenefit} className="font-bold" zeroClassName="text-ink-muted" />
                {verdict === "cancel" && " · 혜택이 연회비보다 적어요."}
              </p>

              {alternative && (
                <button
                  type="button"
                  onClick={() => onShowDetail(alternative.entry)}
                  className="group flex items-center gap-2 self-start rounded-lg bg-sunken px-3 py-2 text-left text-[13px] transition-colors hover:bg-accent-soft"
                >
                  <span className="text-ink-muted">
                    더 나은 카드 <span className="font-semibold text-ink">{alternative.entry.name}</span> · 같은 지출로 연{" "}
                    <span className="num font-semibold text-gain">{formatWon(alternative.gain)}</span> 더 받아요
                  </span>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
