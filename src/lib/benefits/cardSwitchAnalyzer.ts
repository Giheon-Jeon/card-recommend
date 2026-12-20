import type { Card, CategoryId, MerchantSpending, SpendingProfile } from "@/types/card";
import type { CardEvaluation } from "@/types/recommendation";
import { evaluateCard } from "@/lib/benefits/benefitCalculator";

/**
 * [Issue #145] 지금 쓰는 카드(기준)를 새 카드(후보)로 바꿀 때의 손익을 같은 지출 기준으로 비교합니다.
 */

export interface CardSwitchOptions {
  /** 신규 발급 캐시백·이벤트 혜택 (원, 1회) */
  signupBonus?: number;
  /** 후보 카드 첫해 연회비 면제 여부 */
  firstYearFeeWaived?: boolean;
  /** true면 기준 카드를 해지하지 않고 함께 보유 (기준 카드 연회비 절감 없음) */
  keepBaseCard?: boolean;
  /** 브랜드별 지출. 없으면 브랜드 한정 혜택은 기본 비율로 추정합니다. */
  merchantSpending?: MerchantSpending;
}

export interface CategoryBenefitDelta {
  category: CategoryId;
  baseBenefit: number;
  candidateBenefit: number;
  /** candidateBenefit - baseBenefit */
  delta: number;
}

export type SwitchVerdict = "switch" | "caution" | "keep";

export interface CardSwitchAnalysis {
  base: CardEvaluation;
  candidate: CardEvaluation;
  /** 월 혜택 증감 (후보 - 기준) */
  monthlyBenefitDelta: number;
  /** 연간 연회비 증감 (해지 시 기준 카드 연회비 절감 반영) */
  annualFeeDelta: number;
  /** 2년차 이후 매년 순이익 증감 = 월 혜택 증감 × 12 - 연회비 증감 */
  annualNetDelta: number;
  /** 첫해 순이익 증감 = 연간 순이익 증감 + 발급 캐시백 + 면제된 첫해 연회비 */
  firstYearNetDelta: number;
  /** 발급 시점에 드는 비용 (후보 연회비 - 캐시백, 면제 시 연회비 0) */
  upfrontCost: number;
  /** 매달 쌓이는 이득 (혜택 증감 + 해지한 기준 카드 연회비의 월 환산) */
  monthlyGain: number;
  /** 발급 비용을 회수하는 데 걸리는 개월 수. 0 = 즉시, null = 회수 불가 */
  breakEvenMonths: number | null;
  verdict: SwitchVerdict;
  /** 혜택이 늘어나는 카테고리 (증가폭 큰 순) */
  gains: CategoryBenefitDelta[];
  /** 혜택이 줄어드는 카테고리 (감소폭 큰 순) */
  losses: CategoryBenefitDelta[];
}

const safeAmount = (value: number | undefined) =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;

/** 두 평가 결과의 카테고리별 혜택 차이를 계산합니다. */
export function compareCategoryBenefits(base: CardEvaluation, candidate: CardEvaluation): CategoryBenefitDelta[] {
  const totals = new Map<CategoryId, { base: number; candidate: number }>();
  for (const item of base.breakdown) {
    const entry = totals.get(item.category) ?? { base: 0, candidate: 0 };
    entry.base += item.benefitAmount;
    totals.set(item.category, entry);
  }
  for (const item of candidate.breakdown) {
    const entry = totals.get(item.category) ?? { base: 0, candidate: 0 };
    entry.candidate += item.benefitAmount;
    totals.set(item.category, entry);
  }
  return Array.from(totals.entries()).map(([category, v]) => ({
    category,
    baseBenefit: v.base,
    candidateBenefit: v.candidate,
    delta: v.candidate - v.base,
  }));
}

export function analyzeCardSwitch(
  baseCard: Card,
  candidateCard: Card,
  spending: SpendingProfile,
  options: CardSwitchOptions = {},
): CardSwitchAnalysis {
  const base = evaluateCard(baseCard, spending, true, options.merchantSpending);
  const candidate = evaluateCard(candidateCard, spending, true, options.merchantSpending);

  const signupBonus = safeAmount(options.signupBonus);
  const candidateFee = safeAmount(candidateCard.annualFee);
  const baseFee = options.keepBaseCard ? 0 : safeAmount(baseCard.annualFee);

  const monthlyBenefitDelta = candidate.totalMonthlyBenefit - base.totalMonthlyBenefit;
  const annualFeeDelta = candidateFee - baseFee;
  const annualNetDelta = Math.round(monthlyBenefitDelta * 12 - annualFeeDelta);
  const waivedFee = options.firstYearFeeWaived ? candidateFee : 0;
  const firstYearNetDelta = annualNetDelta + Math.round(signupBonus + waivedFee);

  const upfrontCost = Math.max(0, (options.firstYearFeeWaived ? 0 : candidateFee) - signupBonus);
  const monthlyGain = monthlyBenefitDelta + baseFee / 12;
  let breakEvenMonths: number | null;
  if (upfrontCost <= 0) breakEvenMonths = 0;
  else if (monthlyGain <= 0) breakEvenMonths = null;
  else breakEvenMonths = Math.round((upfrontCost / monthlyGain) * 10) / 10;

  let verdict: SwitchVerdict;
  if (annualNetDelta > 0 && firstYearNetDelta > 0) verdict = "switch";
  else if (annualNetDelta > 0 || firstYearNetDelta > 0) verdict = "caution";
  else verdict = "keep";

  const deltas = compareCategoryBenefits(base, candidate);
  const gains = deltas.filter((d) => d.delta > 0).sort((a, b) => b.delta - a.delta);
  const losses = deltas.filter((d) => d.delta < 0).sort((a, b) => a.delta - b.delta);

  return {
    base,
    candidate,
    monthlyBenefitDelta,
    annualFeeDelta,
    annualNetDelta,
    firstYearNetDelta,
    upfrontCost,
    monthlyGain,
    breakEvenMonths,
    verdict,
    gains,
    losses,
  };
}
