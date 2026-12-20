import { useId, useState } from "react";
import { ArrowRight, TriangleAlert } from "lucide-react";
import type { Card, Category, MerchantSpending, SpendingProfile } from "@/types/card";
import { formatWon } from "@/lib/format";
import { getCategoryLabel } from "@/lib/catalog/loadCatalog";
import { analyzeCardSwitch, type CardSwitchAnalysis } from "@/lib/benefits/cardSwitchAnalyzer";

interface CardSwitchComparisonProps {
  /** 지금 쓰는 카드 후보 (내 카드 + 직접 등록한 카드) */
  baseCards: Card[];
  /** 바꿀 카드 후보 (추천 순위 순서) */
  candidateCards: Card[];
  spending: SpendingProfile;
  /** 브랜드별 지출 (브랜드 한정 혜택 계산용) */
  merchantSpending?: MerchantSpending;
  categories: Category[];
}

const signedWon = (value: number) =>
  `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatWon(Math.abs(value))}`;
const tone = (value: number) => (value > 0 ? "text-gain" : value < 0 ? "text-cost" : "text-ink");

function formatBreakEven(analysis: CardSwitchAnalysis): string {
  if (analysis.breakEvenMonths === 0) return "발급 비용 없음";
  if (analysis.breakEvenMonths === null) return "회수 불가";
  if (analysis.breakEvenMonths < 1) return "1개월 안에 회수";
  return `약 ${analysis.breakEvenMonths}개월`;
}

const VERDICT_TEXT = {
  switch: { label: "교체 권장", className: "bg-accent-soft text-accent-ink" },
  caution: { label: "조건부", className: "bg-mark-soft text-mark-ink" },
  keep: { label: "교체 비권장", className: "bg-cost-soft text-cost" },
} as const;

/**
 * [Issue #145] 내 주력 카드와 추천 카드를 1:1로 비교해 교체 시 연간 손익과 손익분기를 보여줍니다.
 */
export function CardSwitchComparison({
  baseCards,
  candidateCards,
  spending,
  merchantSpending,
  categories,
}: CardSwitchComparisonProps) {
  const ids = useId();
  // 기본 기준 카드: 지금 지출로 순혜택이 가장 큰 내 카드 (baseCards는 순혜택 내림차순)
  const [baseId, setBaseId] = useState(() => baseCards[0]?.id ?? "");
  const [candidateId, setCandidateId] = useState("");
  const [signupBonusText, setSignupBonusText] = useState("");
  const [firstYearFeeWaived, setFirstYearFeeWaived] = useState(false);
  const [keepBaseCard, setKeepBaseCard] = useState(false);

  const baseCard = baseCards.find((c) => c.id === baseId) ?? baseCards[0];
  const candidateOptions = candidateCards.filter((c) => c.id !== baseCard?.id);
  const candidateCard = candidateOptions.find((c) => c.id === candidateId) ?? candidateOptions[0];

  const signupBonus = Number(signupBonusText.replace(/[,\s원]/g, "")) || 0;

  const analysis =
    baseCard && candidateCard
      ? analyzeCardSwitch(baseCard, candidateCard, spending, {
          signupBonus,
          firstYearFeeWaived,
          keepBaseCard,
          merchantSpending,
        })
      : null;

  if (!baseCard || !candidateCard || !analysis) return null;

  const verdict = VERDICT_TEXT[analysis.verdict];
  const changed = [...analysis.gains, ...analysis.losses];
  const selectClass =
    "h-10 w-full min-w-0 rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-accent";

  return (
    <section
      aria-labelledby={`${ids}-title`}
      data-testid="card-switch-comparison"
      className="rounded-xl border border-line bg-surface p-5 sm:p-6"
    >
      <div className="mb-4">
        <h2 id={`${ids}-title`} className="text-lg font-bold text-ink">
          내 주력 카드와 교체 비교
        </h2>
        <p className="mt-0.5 text-sm text-ink-subtle">
          같은 지출로 지금 카드를 새 카드로 바꾸면 1년에 얼마나 이득인지, 연회비를 몇 달 만에 회수하는지 계산합니다.
        </p>
      </div>

      <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-[1fr_auto_1fr]">
        <label className="flex flex-col gap-1 text-[13px] text-ink-subtle">
          지금 쓰는 카드
          <select value={baseCard.id} onChange={(e) => setBaseId(e.target.value)} className={selectClass}>
            {baseCards.map((card) => (
              <option key={card.id} value={card.id}>
                {card.name}
              </option>
            ))}
          </select>
        </label>
        <ArrowRight className="mx-auto hidden h-5 w-5 text-ink-subtle md:mb-2.5 md:block" aria-hidden="true" />
        <label className="flex flex-col gap-1 text-[13px] text-ink-subtle">
          바꿀 카드
          <select value={candidateCard.id} onChange={(e) => setCandidateId(e.target.value)} className={selectClass}>
            {candidateOptions.map((card) => (
              <option key={card.id} value={card.id}>
                {card.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ink-muted">
        <label className="flex items-center gap-2">
          신규 발급 캐시백
          <span className="flex h-9 items-center gap-1 rounded-md border border-line bg-surface px-2 focus-within:border-accent">
            <input
              type="text"
              inputMode="numeric"
              value={signupBonusText}
              onChange={(e) => setSignupBonusText(e.target.value)}
              placeholder="0"
              aria-label="신규 발급 캐시백 (원)"
              className="num w-24 bg-transparent text-right text-ink outline-none"
            />
            <span className="text-ink-subtle">원</span>
          </span>
        </label>
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={firstYearFeeWaived}
            onChange={(e) => setFirstYearFeeWaived(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          첫해 연회비 면제
        </label>
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={keepBaseCard}
            onChange={(e) => setKeepBaseCard(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          지금 카드도 해지하지 않고 유지
        </label>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4">
        <div className="bg-surface p-4">
          <p className="text-[13px] text-ink-subtle">판정</p>
          <p className="mt-1">
            <span
              data-testid="switch-verdict"
              className={`rounded px-1.5 py-0.5 text-sm font-bold ${verdict.className}`}
            >
              {verdict.label}
            </span>
          </p>
        </div>
        <div className="bg-surface p-4">
          <p className="text-[13px] text-ink-subtle">연간 순이익 변화</p>
          <p data-testid="switch-annual-delta" className={`num mt-1 text-xl font-bold ${tone(analysis.annualNetDelta)}`}>
            {signedWon(analysis.annualNetDelta)}
          </p>
        </div>
        <div className="bg-surface p-4">
          <p className="text-[13px] text-ink-subtle">첫해 순이익 변화</p>
          <p className={`num mt-1 text-xl font-bold ${tone(analysis.firstYearNetDelta)}`}>
            {signedWon(analysis.firstYearNetDelta)}
          </p>
        </div>
        <div className="bg-surface p-4">
          <p className="text-[13px] text-ink-subtle">발급 비용 회수</p>
          <p data-testid="switch-break-even" className="num mt-1 text-xl font-bold text-ink">
            {formatBreakEven(analysis)}
          </p>
        </div>
      </div>

      <p className="num mt-2 text-[13px] text-ink-subtle">
        월 혜택 {signedWon(analysis.monthlyBenefitDelta)} ·{" "}
        {analysis.annualFeeDelta > 0
          ? `연회비 부담 ${formatWon(analysis.annualFeeDelta)}/년 증가`
          : analysis.annualFeeDelta < 0
            ? `연회비 절감 ${formatWon(-analysis.annualFeeDelta)}/년`
            : "연회비 변화 없음"}
        {analysis.upfrontCost > 0 ? ` · 발급 비용 ${formatWon(analysis.upfrontCost)}` : ""}
      </p>

      {analysis.verdict !== "switch" && (
        <p
          role="alert"
          data-testid="switch-warning"
          className="mt-3 flex items-start gap-2 rounded-lg bg-cost-soft px-3 py-2.5 text-[13px] text-cost"
        >
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {analysis.verdict === "keep"
            ? `지금 지출이라면 바꿔도 연간 ${formatWon(Math.abs(analysis.annualNetDelta))} 손해입니다. 교체를 권하지 않습니다.`
            : analysis.annualNetDelta > 0
              ? `2년차부터는 이득이지만 첫해에는 ${formatWon(Math.abs(analysis.firstYearNetDelta))} 손해입니다.`
              : `첫해에는 발급 혜택으로 이득이지만, 2년차부터 매년 ${formatWon(Math.abs(analysis.annualNetDelta))} 손해입니다.`}
        </p>
      )}

      {changed.length > 0 && (
        <div className="relative mt-5 overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-sm">
            <caption className="mb-2 text-left text-[13px] font-semibold text-ink">카테고리별 월 혜택 증감</caption>
            <thead>
              <tr className="border-b border-line text-[13px] text-ink-subtle">
                <th scope="col" className="py-2 pr-3 font-medium">카테고리</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">지금 카드</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">바꿀 카드</th>
                <th scope="col" className="py-2 text-right font-medium">증감</th>
              </tr>
            </thead>
            <tbody>
              {changed.map((row) => (
                <tr key={row.category} className="border-b border-line last:border-b-0">
                  <th scope="row" className="py-2 pr-3 font-medium text-ink">
                    {getCategoryLabel(categories, row.category)}
                  </th>
                  <td className="num py-2 pr-3 text-right text-ink-muted">{formatWon(row.baseBenefit)}</td>
                  <td className="num py-2 pr-3 text-right text-ink-muted">{formatWon(row.candidateBenefit)}</td>
                  <td className={`num py-2 text-right font-semibold ${tone(row.delta)}`}>{signedWon(row.delta)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
