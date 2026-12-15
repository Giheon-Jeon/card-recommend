import type { Card, CardType, CategoryId, SpendingProfile } from "@/types/card";
import type { CardEvaluation } from "@/types/recommendation";
import { rankCards } from "@/lib/benefits/recommender";

/** 질문형 추천에서 받는 답변 */
export interface QuickAnswers {
  /** 한 달 카드 사용액(원) */
  monthlySpend: number;
  /** 주로 쓰는 곳 (1~3개) */
  focus: CategoryId[];
  /** 연회비 한도(원). null이면 상관없음 */
  maxAnnualFee: number | null;
  /** 카드 종류. "any"면 상관없음 */
  cardType: CardType | "any";
}

export const MAX_FOCUS = 3;

/**
 * 고른 곳이 없을 때 한 달 지출이 나뉘는 비율. 시뮬레이터 프리셋들의 평균에 가깝게 잡았습니다.
 * 합이 1이 되도록 맞춥니다.
 */
export const BASE_SPENDING_WEIGHTS: Record<string, number> = {
  convenience: 0.06,
  cafe: 0.05,
  transport: 0.07,
  mobile: 0.07,
  onlineShopping: 0.13,
  mart: 0.12,
  dining: 0.15,
  culture: 0.04,
  gas: 0.06,
  etc: 0.25,
};

/** 주로 쓰는 곳에 몰아 주는 비율. 나머지는 기본 비율대로 나눕니다. */
export const FOCUS_SHARE = 0.5;

const roundTo1000 = (value: number) => Math.round(value / 1000) * 1000;

/**
 * 답변으로 예상 월 지출을 만듭니다.
 * 사용액의 절반은 주로 쓰는 곳에 똑같이 나누고, 나머지 절반은 기본 비율대로 모든 곳에 나눕니다.
 * 금액은 1,000원 단위로 반올림합니다.
 */
export function buildSpendingFromAnswers(answers: Pick<QuickAnswers, "monthlySpend" | "focus">, categoryIds: readonly CategoryId[]): SpendingProfile {
  const total = Math.max(0, answers.monthlySpend);
  const focus = answers.focus.filter((id) => categoryIds.includes(id)).slice(0, MAX_FOCUS);
  const baseTotal = categoryIds.reduce((sum, id) => sum + (BASE_SPENDING_WEIGHTS[id] ?? 0), 0) || 1;
  const focusShare = focus.length > 0 ? FOCUS_SHARE : 0;

  const profile: SpendingProfile = {};
  for (const id of categoryIds) {
    const base = ((BASE_SPENDING_WEIGHTS[id] ?? 0) / baseTotal) * (1 - focusShare);
    const boost = focus.includes(id) ? focusShare / focus.length : 0;
    profile[id] = roundTo1000(total * (base + boost));
  }
  return profile;
}

/** 답변의 연회비 한도·카드 종류에 맞는 카드만 남깁니다. */
export function filterCardsByAnswers(cards: Card[], answers: Pick<QuickAnswers, "maxAnnualFee" | "cardType">): Card[] {
  return cards.filter(
    (card) =>
      (answers.cardType === "any" || card.cardType === answers.cardType) &&
      (answers.maxAnnualFee === null || card.annualFee <= answers.maxAnnualFee),
  );
}

export interface QuickRecommendation {
  evaluation: CardEvaluation;
  /** 혜택이 가장 큰 곳 (최대 2곳) */
  topCategories: { category: CategoryId; benefitAmount: number }[];
}

/**
 * 답변 기준으로 월 순혜택이 가장 큰 카드를 고릅니다.
 * 전월 실적을 채우지 못하거나 순혜택이 0원 이하인 카드는 뺍니다.
 */
export function recommendByAnswers(
  cards: Card[],
  answers: QuickAnswers,
  categoryIds: readonly CategoryId[],
  limit = 3,
): { spending: SpendingProfile; picks: QuickRecommendation[] } {
  const spending = buildSpendingFromAnswers(answers, categoryIds);
  const picks = rankCards(filterCardsByAnswers(cards, answers), spending, { excludeFallbackCards: true })
    .filter((evaluation) => evaluation.meetsMinimum && evaluation.netMonthlyBenefit > 0)
    .slice(0, limit)
    .map((evaluation) => ({
      evaluation,
      topCategories: evaluation.breakdown
        .filter((row) => row.benefitAmount > 0)
        .sort((a, b) => b.benefitAmount - a.benefitAmount)
        .slice(0, 2)
        .map(({ category, benefitAmount }) => ({ category, benefitAmount })),
    }));
  return { spending, picks };
}
