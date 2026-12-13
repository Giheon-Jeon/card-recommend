import { ChevronDown } from "lucide-react";
import type { CardEvaluation } from "@/types/recommendation";
import { formatWon } from "@/lib/format";
import { findCatalogEntryByCardId } from "@/lib/catalog/loadCatalog";
import * as m from "motion/react-m";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";

interface ResultSummaryProps {
  ranked: CardEvaluation[];
  monthlySpend: number;
  /** 상세 결과 영역의 id (요약에서 바로 이동) */
  detailsId: string;
}

const signedWon = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatWon(Math.abs(value))}`;

const netTone = (value: number) => (value > 0 ? "text-gain" : value < 0 ? "text-cost" : "text-ink");

/**
 * 시뮬레이터의 핵심 결과(1위 카드의 월 순혜택)를 입력 옆에 고정해 보여줍니다.
 * 데스크톱: 오른쪽 sticky 패널 / 모바일: 하단 탭바 위 요약 바
 */
export function ResultSummary({ ranked, monthlySpend, detailsId }: ResultSummaryProps) {
  const eligible = ranked.filter((r) => r.meetsMinimum);
  const top = eligible[0] ?? null;
  const runnersUp = eligible.slice(1, 3);
  const hasSpend = monthlySpend > 0;
  const topEntry = top ? findCatalogEntryByCardId(top.card.id) : undefined;

  const scrollToDetails = () => {
    document.getElementById(detailsId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <>
      {/* 데스크톱 패널 */}
      <aside
        aria-label="추천 결과 요약"
        className="no-print sticky top-24 hidden flex-col gap-5 rounded-xl border border-line bg-surface p-5 lg:flex"
      >
        {!hasSpend || !top ? (
          <div className="flex flex-col gap-2 py-6 text-center">
            <p className="text-[15px] font-semibold text-ink">
              {!hasSpend ? "지출을 입력해 보세요" : "조건을 충족하는 카드가 없습니다"}
            </p>
            <p className="text-sm text-ink-subtle">
              {!hasSpend
                ? "카테고리별 금액을 넣으면 가장 이득인 카드가 여기에 바로 나타납니다."
                : "카드 종류 필터나 지출 금액을 조정해 보세요."}
            </p>
          </div>
        ) : (
          <>
            {/* 1위가 바뀌면 새 카드가 살짝 떠오르며 바뀝니다 */}
            <m.div
              key={top.card.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center gap-3"
            >
              <div className="flex h-12 w-[76px] shrink-0 items-center justify-center rounded-md bg-sunken p-1">
                {topEntry?.imageUrl ? (
                  <img src={topEntry.imageUrl} alt="" className="h-full w-auto object-contain" />
                ) : (
                  <span className="text-[11px] font-semibold text-ink-subtle">직접 등록</span>
                )}
              </div>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[13px] text-ink-subtle">
                  <span className="rounded bg-mark px-1 text-[11px] font-bold leading-4 text-neutral-900">1위</span>
                  <span className="truncate">{top.card.issuer}</span>
                </p>
                <p className="truncate text-[15px] font-semibold text-ink">{top.card.name}</p>
              </div>
            </m.div>

            <div>
              <p className="text-[13px] text-ink-subtle">월 순혜택</p>
              <p className={`num text-[44px] leading-none font-bold tracking-tight ${netTone(top.netMonthlyBenefit)}`}>
                <AnimatedNumber value={top.netMonthlyBenefit} format={signedWon} />
              </p>
              <p className="num mt-2 text-[13px] text-ink-muted">
                혜택 {formatWon(top.totalMonthlyBenefit)} − 연회비 월 {formatWon(top.card.annualFee / 12)}
              </p>
            </div>

            {runnersUp.length > 0 && (
              <ol className="flex flex-col border-t border-line pt-3" start={2}>
                {runnersUp.map((evaluation, idx) => (
                  <li key={evaluation.card.id} className="flex items-center justify-between gap-3 py-1.5 text-[13px]">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="num w-4 shrink-0 text-ink-subtle">{idx + 2}</span>
                      <span className="truncate text-ink">{evaluation.card.name}</span>
                    </span>
                    <span className={`num shrink-0 font-semibold ${netTone(evaluation.netMonthlyBenefit)}`}>
                      {signedWon(evaluation.netMonthlyBenefit)}
                    </span>
                  </li>
                ))}
              </ol>
            )}

            <button
              type="button"
              onClick={scrollToDetails}
              className="flex h-10 items-center justify-center gap-1 rounded-lg border border-line-strong text-sm font-semibold text-ink transition-colors hover:bg-sunken"
            >
              자세한 결과 보기
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </button>
          </>
        )}
      </aside>

      {/* 모바일 요약 바 (하단 탭바 위) */}
      {hasSpend && top && (
        <div className="no-print fixed inset-x-0 bottom-[var(--tabbar-h)] z-30 border-t border-line bg-surface/95 px-4 py-2.5 backdrop-blur-md lg:hidden">
          <button
            type="button"
            onClick={scrollToDetails}
            aria-label={`1위 ${top.card.name}, 월 순혜택 ${signedWon(top.netMonthlyBenefit)}. 자세한 결과 보기`}
            className="flex w-full items-center justify-between gap-3 text-left"
          >
            <span className="min-w-0">
              <span className="block text-[12px] text-ink-subtle">1위 추천</span>
              <span className="block truncate text-sm font-semibold text-ink">{top.card.name}</span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="text-right">
                <span className="block text-[12px] text-ink-subtle">월 순혜택</span>
                <AnimatedNumber
                  value={top.netMonthlyBenefit}
                  format={signedWon}
                  className={`num block text-lg leading-tight font-bold ${netTone(top.netMonthlyBenefit)}`}
                />
              </span>
              <ChevronDown className="h-5 w-5 text-ink-subtle" aria-hidden="true" />
            </span>
          </button>
        </div>
      )}
    </>
  );
}
