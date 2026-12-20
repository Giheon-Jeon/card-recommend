import type { Card, CategoryId, MerchantSpending, SpendingProfile } from "@/types/card";
import type { PortfolioRecommendation } from "@/types/portfolio";
import type { MonthlySnapshot } from "@/lib/spending/spendingHistory";
import { calculateQualifyingSpend, evaluateCard } from "@/lib/benefits/benefitCalculator";
import {
  buildPortfolio,
  getCardBestBenefit,
  refinePortfolio,
  type PlannedAssignment,
} from "@/lib/benefits/portfolioRecommender";
import {
  calculatePerformanceProgress,
  tiersFromMinSpends,
  type PerformanceProgress,
} from "@/lib/benefits/performanceTracker";

/**
 * 내 카드 결제 가이드.
 * 이미 가진 카드들로 이번 달 지출을 어떻게 나눠 결제하면 혜택이 가장 큰지 계산합니다.
 * 연회비는 이미 내는 돈이므로 비교에서 빼고, 받는 혜택 합계만 봅니다.
 */

export interface GuideSpending {
  spending: SpendingProfile;
  source: "simulator" | "history";
  /** source가 history일 때 평균 낸 달 수 */
  months?: number;
  /** 시뮬레이터에 입력한 브랜드별 지출 (source가 simulator일 때만) */
  merchantSpending?: MerchantSpending;
}

/** 지출 기록에서 평균 낼 최근 달 수 */
const HISTORY_MONTHS = 3;

const totalOf = (profile: SpendingProfile) => Object.values(profile).reduce((a, b) => a + (b || 0), 0);

/**
 * 시뮬레이터에 입력한 이번 달 지출(과 브랜드별 지출)을 쓰고, 없으면 최근 지출 기록의 월평균을 씁니다. 둘 다 없으면 null.
 * 지출 기록에는 브랜드별 지출이 없어 브랜드 한정 혜택은 기본 비율로 추정합니다.
 */
export function pickGuideSpending(
  simulator: SpendingProfile,
  history: MonthlySnapshot[],
  merchantSpending?: MerchantSpending,
): GuideSpending | null {
  if (totalOf(simulator) > 0) {
    return { spending: simulator, source: "simulator", ...(merchantSpending && { merchantSpending }) };
  }
  const recent = [...history]
    .sort((a, b) => b.month.localeCompare(a.month))
    .slice(0, HISTORY_MONTHS)
    .filter((s) => totalOf(s.spending) > 0);
  if (recent.length === 0) return null;
  const average: SpendingProfile = {};
  for (const snapshot of recent) {
    for (const [category, amount] of Object.entries(snapshot.spending)) {
      average[category] = (average[category] ?? 0) + amount / recent.length;
    }
  }
  for (const category of Object.keys(average)) average[category] = Math.round(average[category]);
  return { spending: average, source: "history", months: recent.length };
}

export interface GuideCardRow {
  card: Card;
  /** 이 카드로 결제할 카테고리 (지출이 큰 순) */
  categories: { category: CategoryId; spend: number; benefit: number }[];
  spend: number;
  /** 이 카드로 결제한 금액 기준 실적 진행 상황 */
  progress: PerformanceProgress;
  monthlyBenefit: number;
}

export interface PaymentGuide {
  /** 결제할 카드(혜택 큰 순) 다음에 이번 달 쓰지 않아도 되는 카드 */
  rows: GuideCardRow[];
  totalBenefit: number;
  /** 한 카드로 모두 결제할 때 혜택이 가장 큰 카드 */
  singleBest: { card: Card; benefit: number };
  /** 가이드대로 나눠 쓸 때 한 카드로만 쓸 때보다 더 받는 금액 */
  gain: number;
}

const firstRequirement = (card: Card) => card.tiers.map((t) => t.minSpend).filter((m) => m > 0).sort((a, b) => a - b)[0];

/** 카테고리마다 혜택률이 가장 높은 카드. 어느 카드도 혜택이 없으면 fallback 카드로 결제해 실적에 보탭니다. */
function greedyPlan(
  cards: Card[],
  entries: [CategoryId, number][],
  spending: SpendingProfile,
  fallback: Card,
  merchantSpending?: MerchantSpending,
) {
  const reachable = new Map(cards.map((card) => [card.id, calculateQualifyingSpend(card, spending)]));
  return entries.map(([category, spend]): PlannedAssignment => {
    let best = fallback;
    let bestRate = 0;
    for (const card of cards) {
      const { rate } = getCardBestBenefit(card, category, reachable.get(card.id), spend, merchantSpending);
      if (rate > bestRate) {
        best = card;
        bestRate = rate;
      }
    }
    return { category, spend, card: best };
  });
}

/**
 * 카드 하나의 첫 실적 기준을 채울 때까지 카테고리를 옮긴 배분.
 * 그 카드의 혜택률이 높은 카테고리부터, 같으면 지금 카드에서 잃는 혜택률이 낮은 카테고리부터 옮깁니다.
 */
function planFillingRequirement(
  card: Card,
  base: PlannedAssignment[],
  merchantSpending?: MerchantSpending,
): PlannedAssignment[] | null {
  const requirement = firstRequirement(card);
  if (!requirement) return null;
  const plan = base.map((p) => ({ ...p }));
  const excluded = new Set(card.excludedCategories ?? []);
  let assigned = plan.filter((p) => p.card.id === card.id && !excluded.has(p.category)).reduce((s, p) => s + p.spend, 0);
  const rateOf = (target: Card, p: PlannedAssignment) =>
    getCardBestBenefit(target, p.category, undefined, p.spend, merchantSpending).rate;
  const order = plan
    .filter((p) => p.card.id !== card.id && !excluded.has(p.category))
    .sort((a, b) => rateOf(card, b) - rateOf(card, a) || rateOf(a.card, a) - rateOf(b.card, b) || b.spend - a.spend);
  for (const p of order) {
    if (assigned >= requirement) break;
    p.card = card;
    assigned += p.spend;
  }
  return assigned >= requirement ? plan : null;
}

const moreBenefit = (a: PortfolioRecommendation, b: PortfolioRecommendation) =>
  a.totalMonthlyBenefit > b.totalMonthlyBenefit + 0.5;

/**
 * 가진 카드들로 지출을 나눠 결제하는 가장 좋은 방법. 카드나 지출이 없으면 null.
 * merchantSpending: 브랜드별 지출. 없으면 브랜드 한정 혜택은 기본 비율로 추정합니다.
 */
export function buildPaymentGuide(
  cards: Card[],
  spending: SpendingProfile,
  merchantSpending?: MerchantSpending,
): PaymentGuide | null {
  const entries = (Object.entries(spending) as [CategoryId, number][])
    .filter(([, amount]) => amount > 0)
    .sort((a, b) => b[1] - a[1]);
  if (cards.length === 0 || entries.length === 0) return null;

  const singles = cards.map((card) => ({ card, benefit: evaluateCard(card, spending, true, merchantSpending).totalMonthlyBenefit }));
  const singleBest = singles.reduce((best, s) => (s.benefit > best.benefit ? s : best));

  // 여러 출발점(혜택률 기준, 한 카드 몰아주기, 카드별 실적 채우기)에서 배분을 다듬어 가장 좋은 것을 고릅니다.
  const greedy = greedyPlan(cards, entries, spending, singleBest.card, merchantSpending);
  const starts: PlannedAssignment[][] = [
    greedy,
    entries.map(([category, spend]) => ({ category, spend, card: singleBest.card })),
    ...cards.map((card) => planFillingRequirement(card, greedy, merchantSpending)).filter((p): p is PlannedAssignment[] => p !== null),
  ];
  let best: PortfolioRecommendation | null = null;
  for (const plan of starts) {
    const built = buildPortfolio(cards, plan, 0, { allowIdleCards: true, merchantSpending });
    if (!built) continue;
    const refined = refinePortfolio(built, 0, { allowIdleCards: true, isBetter: moreBenefit, merchantSpending });
    if (!best || moreBenefit(refined, best)) best = refined;
  }
  if (!best) return null;

  const rows: GuideCardRow[] = best.cardAllocations.map((allocation) => ({
    card: allocation.card,
    categories: best.categoryAssignments
      .filter((a) => a.assignedCard.id === allocation.card.id)
      .map((a) => ({ category: a.category, spend: a.spend, benefit: a.benefitAmount })),
    spend: allocation.allocatedSpend,
    progress: calculatePerformanceProgress(
      allocation.qualifyingSpend,
      tiersFromMinSpends(allocation.card.tiers.map((t) => t.minSpend)),
    ),
    monthlyBenefit: allocation.monthlyBenefit,
  }));
  rows.sort((a, b) => Number(b.spend > 0) - Number(a.spend > 0) || b.monthlyBenefit - a.monthlyBenefit || b.spend - a.spend);

  return {
    rows,
    totalBenefit: best.totalMonthlyBenefit,
    singleBest,
    gain: Math.max(0, best.totalMonthlyBenefit - singleBest.benefit),
  };
}
