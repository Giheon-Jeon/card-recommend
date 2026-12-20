import type { Card, CategoryId, MerchantSpending, SpendingProfile } from "@/types/card";
import type { CardEvaluation, CategoryWinner } from "@/types/recommendation";
import { isFallbackBenefitCard } from "@/lib/catalog/cardConverter";
import { evaluateCard, clearBenefitCache, getBenefitCacheStats } from "@/lib/benefits/benefitCalculator";

export { clearBenefitCache, getBenefitCacheStats };

export interface RankCardsOptions {
  /** 혜택 요약에서 구체적 혜택을 찾지 못해 기본(0.7%) 혜택만 부여된 카드를 순위 계산에서 제외할지 여부 */
  excludeFallbackCards?: boolean;
  /** 브랜드별 지출. 없으면 브랜드 한정 혜택은 기본 비율로 추정합니다. */
  merchantSpending?: MerchantSpending;
}

/**
 * 보유 카드 전체를 지출 프로필 기준으로 평가하고, 순혜택(netMonthlyBenefit) 내림차순으로 정렬합니다.
 * 0. 기본(0.7% 추정) 혜택만 있는 카드는 실제 혜택 보유 카드보다 후순위로 배치 (또는 옵션 시 제외)
 * 1. 월 순혜택 내림차순
 * 2. 동일할 경우 월 총 혜택액 내림차순
 * 3. 동일할 경우 연회비 오름차순
 * 4. 동일할 경우 카드 이름 오름차순
 * 실적 미달 카드도 결과에는 포함하되 meetsMinimum: false 로 표시되므로, 화면에서 필터링해서 보여줄 수 있습니다.
 */
export function rankCards(
  cards: Card[],
  spending: SpendingProfile,
  options?: RankCardsOptions,
): CardEvaluation[] {
  const targetCards = options?.excludeFallbackCards
    ? cards.filter((card) => !isFallbackBenefitCard(card))
    : cards;

  return targetCards
    .map((card) => evaluateCard(card, spending, true, options?.merchantSpending))
    .sort((a, b) => {
      const aFallback = isFallbackBenefitCard(a.card);
      const bFallback = isFallbackBenefitCard(b.card);
      if (aFallback !== bFallback) {
        return aFallback ? 1 : -1;
      }
      if (b.netMonthlyBenefit !== a.netMonthlyBenefit) {
        return b.netMonthlyBenefit - a.netMonthlyBenefit;
      }
      if (b.totalMonthlyBenefit !== a.totalMonthlyBenefit) {
        return b.totalMonthlyBenefit - a.totalMonthlyBenefit;
      }
      if (a.card.annualFee !== b.card.annualFee) {
        return a.card.annualFee - b.card.annualFee;
      }
      return a.card.name.localeCompare(b.card.name);
    });
}

/**
 * 카테고리별로 가장 유리한 카드를 매칭합니다.
 * "편의점은 A카드, 대중교통은 B카드" 처럼 여러 장을 조합해 쓰는 전략을 세울 때 사용합니다.
 * 실적 조건을 만족하고 해당 카테고리 혜택이 0원 초과인 카드만 후보로 고려합니다.
 * 동일 혜택 금액인 경우 순혜택이 더 크거나 연회비가 더 저렴한 카드를 우선합니다.
 */
export function bestCardPerCategory(
  cards: Card[],
  spending: SpendingProfile,
  categories: CategoryId[],
  merchantSpending?: MerchantSpending,
): CategoryWinner[] {
  const evaluations = cards
    .map((card) => evaluateCard(card, spending, true, merchantSpending))
    .filter((evaluation) => evaluation.meetsMinimum);

  return categories.map((category) => {
    let winner: CategoryWinner = { category, bestCard: null, benefitAmount: 0 };
    let winnerEval: CardEvaluation | null = null;

    for (const evaluation of evaluations) {
      const entry = evaluation.breakdown.find((b) => b.category === category);
      if (!entry || entry.benefitAmount <= 0) continue;

      const currentIsFallback = isFallbackBenefitCard(evaluation.card);
      const winnerIsFallback = winnerEval ? isFallbackBenefitCard(winnerEval.card) : true;

      if (winnerEval && currentIsFallback !== winnerIsFallback) {
        if (!currentIsFallback && winnerIsFallback) {
          winner = { category, bestCard: evaluation.card, benefitAmount: entry.benefitAmount };
          winnerEval = evaluation;
        }
        continue;
      }

      if (entry.benefitAmount > winner.benefitAmount) {
        winner = { category, bestCard: evaluation.card, benefitAmount: entry.benefitAmount };
        winnerEval = evaluation;
      } else if (entry.benefitAmount === winner.benefitAmount && winnerEval) {
        if (
          evaluation.netMonthlyBenefit > winnerEval.netMonthlyBenefit ||
          (evaluation.netMonthlyBenefit === winnerEval.netMonthlyBenefit &&
            evaluation.card.annualFee < winnerEval.card.annualFee)
        ) {
          winner = { category, bestCard: evaluation.card, benefitAmount: entry.benefitAmount };
          winnerEval = evaluation;
        }
      }
    }

    return winner;
  });
}
