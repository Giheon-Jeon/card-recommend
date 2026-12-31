import type { Benefit, Card, CategoryId, MerchantSpending, SpendingProfile } from "@/types/card";
import type {
  PortfolioSize,
  PortfolioRecommendation,
  PortfolioResult,
  CategoryAssignment,
  CardPortfolioAllocation,
} from "@/types/portfolio";
import { calculateQualifyingSpend, computeCategoryBenefit, evaluateCard } from "@/lib/benefits/benefitCalculator";
import { rankCards } from "@/lib/benefits/recommender";

/** 카드별로 현재 전체 지출 기준 도달 가능한 최대 실적(제외 카테고리 반영)을 산출합니다. */
function buildMaxQualifyingMap(cards: Card[], spending: SpendingProfile): Map<string, number> {
  const maxQualifyingByCard = new Map<string, number>();
  for (const card of cards) {
    maxQualifyingByCard.set(card.id, calculateQualifyingSpend(card, spending));
  }
  return maxQualifyingByCard;
}

/** 포트폴리오 추천 탐색 옵션 */
export interface RecommendPortfolioOptions {
  /** 조합 탐색 시 고려할 후보군 최대 카드 수 (기본값: 16) */
  candidateLimit?: number;
  /** 브랜드별 지출. 없으면 브랜드 한정 혜택은 기본 비율로 추정합니다. */
  merchantSpending?: MerchantSpending;
}

/** 혜택률을 구할 때 지출을 모르면 쓰는 기준 금액 (브랜드 한정 혜택은 기본 비율로 추정) */
const RATE_BASIS_SPEND = 100000;

/**
 * 카드가 특정 카테고리에 대해 제공하는 가장 높은 할인/적립률과 해당 한도를 조회합니다.
 * 브랜드 한정 혜택은 그 브랜드 지출 비중만큼만 반영한 실효 혜택률입니다. (한도는 반영하지 않음)
 * @param maxQualifyingSpend 전달 시 해당 실적으로 도달 가능한 구간(minSpend <= maxQualifyingSpend)만 고려합니다.
 * @param categorySpend 이 카테고리 지출. 브랜드 지출(merchantSpending)과 함께 브랜드 비중을 정합니다.
 */
export function getCardBestBenefit(
  card: Card,
  category: CategoryId,
  maxQualifyingSpend?: number,
  categorySpend?: number,
  merchantSpending?: MerchantSpending,
): { rate: number; capPerMonth?: number } {
  let bestRate = 0;
  let bestCap: number | undefined = undefined;
  const basis = categorySpend && categorySpend > 0 ? categorySpend : RATE_BASIS_SPEND;

  for (const tier of card.tiers) {
    if (maxQualifyingSpend !== undefined && tier.minSpend > maxQualifyingSpend) {
      continue;
    }
    const benefits = tier.benefits.filter((b) => b.category === category);
    if (benefits.length === 0) continue;
    const rate =
      benefits.length === 1 && !benefits[0].merchants?.length
        ? benefits[0].rate
        : computeCategoryBenefit(benefits, basis, merchantSpending, { applyCaps: false }).amount / basis;
    if (rate > bestRate) {
      bestRate = rate;
      bestCap = benefits.reduce<Benefit | undefined>((top, b) => (!top || b.rate > top.rate ? b : top), undefined)
        ?.capPerMonth;
    }
  }

  return { rate: bestRate, capPerMonth: bestCap };
}

/** 카테고리 하나에 대해 어떤 카드가 유리한지 평가한 결과 */
interface CategoryDecision {
  category: CategoryId;
  spend: number;
  bestCard: Card;
  bestRate: number;
  diff: number;
  candidateCards: Card[];
}

/**
 * 각 카테고리별로 가장 유리한 카드와 2순위 카드의 혜택 차이를 계산합니다.
 * 반환 목록은 혜택 격차가 큰 카테고리(특화 카테고리) 우선으로 정렬됩니다.
 */
function rankCategoryCandidates(
  cards: Card[],
  activeEntries: Array<[CategoryId, number]>,
  maxQualifyingByCard: Map<string, number>,
  ratesLookup?: Map<string, Record<string, { rate: number; capPerMonth?: number }>>,
  merchantSpending?: MerchantSpending,
): CategoryDecision[] {
  const categoryDecisions: CategoryDecision[] = [];

  for (const [category, spend] of activeEntries) {
    const ratedCards = cards
      .map((card) => {
        const maxQualifying = maxQualifyingByCard.get(card.id);
        const benefit =
          ratesLookup?.get(card.id)?.[category] ??
          getCardBestBenefit(card, category, maxQualifying, spend, merchantSpending);
        return {
          card,
          ...benefit,
        };
      })
      .sort((a, b) => b.rate - a.rate);

    // 호출부(evaluateCombination)가 cards.length >= 2를 보장하므로 ratedCards도 항상 2개 이상입니다.
    const best = ratedCards[0];
    const second = ratedCards[1];
    const diff = best.rate - second.rate;

    const tiedCards = ratedCards
      .filter((rc) => Math.abs(rc.rate - best.rate) < 0.0001)
      .map((rc) => rc.card);

    categoryDecisions.push({
      category,
      spend,
      bestCard: best.card,
      bestRate: best.rate,
      diff,
      candidateCards: tiedCards,
    });
  }

  // 혜택 격차가 큰 카테고리(특화 카테고리) 우선 배분
  categoryDecisions.sort((a, b) => b.diff - a.diff);
  return categoryDecisions;
}

/**
 * 동률이거나 일반 가맹점인 카테고리에서, 최소 실적 달성이 더 시급한 카드를 고릅니다.
 * (실적 미달 폭이 같으면 지금까지 덜 배정된 카드를 우선합니다)
 */
function pickByShortfallPriority(candidates: Card[], currentSpendPerCard: Map<string, number>): Card {
  return candidates.reduce((prev, curr) => {
    const prevMin = prev.tiers[0]?.minSpend ?? 0;
    const currMin = curr.tiers[0]?.minSpend ?? 0;
    // prev/curr는 호출부에서 cards를 통해서만 나오고 currentSpendPerCard는 cards 전체로 초기화되므로 값은 항상 존재합니다.
    // Map.get()의 반환 타입이 V | undefined로 고정돼 있어 타입 체크를 위해 기본값은 남겨둡니다.
    const prevCurrent = currentSpendPerCard.get(prev.id) ?? 0;
    const currCurrent = currentSpendPerCard.get(curr.id) ?? 0;

    const prevShortfall = Math.max(0, prevMin - prevCurrent);
    const currShortfall = Math.max(0, currMin - currCurrent);

    if (currShortfall !== prevShortfall) {
      return currShortfall > prevShortfall ? curr : prev;
    }
    return prevCurrent <= currCurrent ? prev : curr;
  });
}

/**
 * 카테고리 배분 순서(특화 카테고리 우선)대로 카드를 하나씩 정하여 결제 계획을 만듭니다.
 */
function allocateCategoriesToCards(cards: Card[], categoryDecisions: CategoryDecision[]): PlannedAssignment[] {
  const currentSpendPerCard = new Map<string, number>();
  cards.forEach((c) => currentSpendPerCard.set(c.id, 0));

  const plan: PlannedAssignment[] = [];

  for (const decision of categoryDecisions) {
    const chosenCard =
      decision.diff > 0.001
        ? decision.bestCard // 뚜렷한 특화 카드가 있는 경우 해당 카드 배정
        : pickByShortfallPriority(decision.candidateCards, currentSpendPerCard);

    // chosenCard는 cards에서만 나오므로 항상 존재하지만, pickByShortfallPriority와 같은 이유로 기본값은 유지합니다.
    const prevTotal = currentSpendPerCard.get(chosenCard.id) ?? 0;
    currentSpendPerCard.set(chosenCard.id, prevTotal + decision.spend);
    plan.push({ category: decision.category, spend: decision.spend, card: chosenCard });
  }

  return plan;
}

/**
 * 주어진 카드 조합에 대해 카테고리별 담당 카드를 최적으로 배분하고 포트폴리오 혜택을 계산합니다.
 */
export function evaluateCombination(
  cards: Card[],
  spending: SpendingProfile,
  singleBestNetBenefit = 0,
  ratesLookup?: Map<string, Record<string, { rate: number; capPerMonth?: number }>>,
  merchantSpending?: MerchantSpending,
): PortfolioRecommendation | null {
  const activeEntries = Object.entries(spending).filter(([, amount]) => (amount || 0) > 0);
  if (activeEntries.length === 0 || cards.length < 2) {
    return null;
  }

  const maxQualifyingByCard = buildMaxQualifyingMap(cards, spending);
  const categoryDecisions = rankCategoryCandidates(cards, activeEntries, maxQualifyingByCard, ratesLookup, merchantSpending);
  const plan = allocateCategoriesToCards(cards, categoryDecisions);

  return buildPortfolio(cards, plan, singleBestNetBenefit, { merchantSpending });
}

/** 카테고리 하나를 어느 카드로 결제할지 */
export interface PlannedAssignment {
  category: CategoryId;
  spend: number;
  card: Card;
}

/**
 * 배분 계획대로 카드마다 결제했을 때의 혜택을 계산합니다.
 * 카드별 혜택은 단일 카드 추천과 같은 계산(evaluateCard: 실적 구간, 카테고리 월 한도, 구간별 월 통합 한도)을 씁니다.
 * 조합의 모든 카드가 카테고리를 하나 이상 맡아야 하며, 아니면 null.
 * (allowIdleCards: 이미 가진 카드의 결제 가이드처럼 쓰지 않는 카드가 있어도 되는 경우)
 */
export function buildPortfolio(
  cards: Card[],
  plan: PlannedAssignment[],
  singleBestNetBenefit = 0,
  { allowIdleCards = false, merchantSpending }: { allowIdleCards?: boolean; merchantSpending?: MerchantSpending } = {},
): PortfolioRecommendation | null {
  if (!allowIdleCards && (cards.length < 2 || cards.some((card) => !plan.some((p) => p.card.id === card.id)))) {
    return null;
  }

  const assignments: CategoryAssignment[] = plan.map((p) => ({
    category: p.category,
    assignedCard: p.card,
    spend: p.spend,
    benefitAmount: 0,
    rate: 0,
  }));

  const cardAllocations: CardPortfolioAllocation[] = [];
  let totalMonthlyBenefit = 0;
  let totalAnnualFee = 0;
  let totalSpend = 0;

  for (const card of cards) {
    const mine = assignments.filter((a) => a.assignedCard.id === card.id);
    const allocatedProfile: SpendingProfile = Object.fromEntries(mine.map((a) => [a.category, a.spend]));
    const allocatedSpend = mine.reduce((sum, a) => sum + a.spend, 0);
    // 조합마다 배분이 달라 캐시에 다시 맞을 일이 거의 없으므로, 캐시 키를 만드는 비용을 아낍니다.
    const evaluation = evaluateCard(card, allocatedProfile, false, merchantSpending);

    for (const assignment of mine) {
      const benefitAmount = evaluation.breakdown.find((b) => b.category === assignment.category)?.benefitAmount ?? 0;
      assignment.benefitAmount = benefitAmount;
      assignment.rate =
        benefitAmount > 0
          ? getCardBestBenefit(card, assignment.category, evaluation.qualifyingSpend, assignment.spend, merchantSpending).rate
          : 0;
    }

    totalSpend += allocatedSpend;
    totalAnnualFee += card.annualFee;
    totalMonthlyBenefit += evaluation.totalMonthlyBenefit;
    cardAllocations.push({
      card,
      allocatedSpend,
      qualifyingSpend: evaluation.qualifyingSpend,
      meetsMinimum: evaluation.meetsMinimum,
      tierIndex: evaluation.tierIndex,
      monthlyBenefit: evaluation.totalMonthlyBenefit,
      annualFee: card.annualFee,
      netMonthlyBenefit: evaluation.netMonthlyBenefit,
      assignedCategories: mine.map((a) => a.category),
    });
  }

  const netMonthlyBenefit = totalMonthlyBenefit - totalAnnualFee / 12;
  return {
    combinationSize: cards.length as PortfolioSize,
    cards,
    categoryAssignments: assignments,
    cardAllocations,
    totalSpend,
    totalMonthlyBenefit,
    totalAnnualFee,
    netMonthlyBenefit,
    benefitIncreaseVsSingle: Math.max(0, netMonthlyBenefit - singleBestNetBenefit),
  };
}

/** 배분 개선을 반복할 최대 횟수 */
const MAX_REFINE_PASSES = 4;

/**
 * 혜택률만 보고 정한 배분을, 카테고리를 다른 카드로 하나씩 옮겨 보며 더 나은 쪽으로 고칩니다.
 * 한 카드에 몰려 월 통합 한도를 넘거나, 다른 카드가 실적을 못 채우는 경우를 바로잡습니다.
 */
export interface RefineOptions {
  allowIdleCards?: boolean;
  /** 두 배분 중 a가 더 나은지. 기본은 조합 추천 기준(실적 충족 → 순혜택 → 총혜택 → 연회비) */
  isBetter?: (a: PortfolioRecommendation, b: PortfolioRecommendation) => boolean;
  merchantSpending?: MerchantSpending;
}

export function refinePortfolio(
  portfolio: PortfolioRecommendation,
  singleBestNetBenefit = 0,
  { allowIdleCards = false, isBetter = isBetterPortfolio, merchantSpending }: RefineOptions = {},
): PortfolioRecommendation {
  let best = portfolio;
  for (let pass = 0; pass < MAX_REFINE_PASSES; pass++) {
    let improved = false;
    const plan: PlannedAssignment[] = best.categoryAssignments.map((a) => ({
      category: a.category,
      spend: a.spend,
      card: a.assignedCard,
    }));
    for (let i = 0; i < plan.length; i++) {
      for (const card of best.cards) {
        if (card.id === plan[i].card.id) continue;
        const moved = plan.map((p, k) => (k === i ? { ...p, card } : p));
        const candidate = buildPortfolio(best.cards, moved, singleBestNetBenefit, { allowIdleCards, merchantSpending });
        if (candidate && isBetter(candidate, best)) {
          best = candidate;
          plan[i] = moved[i];
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  return best;
}

/**
 * 다중 카드 조합 탐색을 위해 지출과 매칭되는 핵심 후보 카드군을 선별합니다.
 */
function getCandidatePool(
  cards: Card[],
  spending: SpendingProfile,
  limit = 16,
  precomputedRanked?: ReturnType<typeof rankCards>,
  merchantSpending?: MerchantSpending,
): Card[] {
  if (cards.length <= limit) return cards;

  const candidateIds = new Set<string>();

  // 1. 단일 카드 랭킹 상위 카드 선별
  const ranked = precomputedRanked ?? rankCards(cards, spending, { merchantSpending });
  for (const r of ranked.slice(0, 6)) {
    candidateIds.add(r.card.id);
  }

  // 2. 사용자가 지출하는 각 카테고리별 최고 혜택 카드 선별 (도달 가능한 구간만 반영)
  const activeCategories = Object.entries(spending)
    .filter(([, amount]) => (amount || 0) > 0)
    .map(([cat]) => cat);

  const maxQualifyingByCard = buildMaxQualifyingMap(cards, spending);

  for (const cat of activeCategories) {
    // 정렬 비교마다 혜택률을 다시 구하지 않도록 카드별로 한 번만 계산합니다.
    const rated = cards.map((card) => ({
      card,
      rate: getCardBestBenefit(card, cat, maxQualifyingByCard.get(card.id), spending[cat], merchantSpending).rate,
    }));
    rated.sort((a, b) => b.rate - a.rate);

    for (const { card, rate } of rated.slice(0, 2)) {
      if (rate > 0) candidateIds.add(card.id);
    }
  }

  // 3. 후보군이 부족한 경우 단일 순혜택 상위 카드로 채움
  for (const r of ranked) {
    if (candidateIds.size >= limit) break;
    candidateIds.add(r.card.id);
  }

  return cards.filter((c) => candidateIds.has(c.id));
}

/** 배분을 다듬어 볼 상위 조합 수 */
const REFINE_TOP = 5;

/** 더 나은 조합 순으로 REFINE_TOP개만 유지합니다. */
function keepTop(list: PortfolioRecommendation[], next: PortfolioRecommendation) {
  const index = list.findIndex((p) => isBetterPortfolio(next, p));
  if (index === -1) {
    if (list.length < REFINE_TOP) list.push(next);
    return;
  }
  list.splice(index, 0, next);
  if (list.length > REFINE_TOP) list.pop();
}

/**
 * 2장 조합 및 3장 조합에 대해 총 순혜택을 극대화하는 최적 포트폴리오를 추천합니다.
 */
export function recommendPortfolios(
  cards: Card[],
  spending: SpendingProfile,
  options?: RecommendPortfolioOptions,
): PortfolioResult {

  const activeEntries = Object.entries(spending).filter(([, amount]) => (amount || 0) > 0);
  if (cards.length < 2 || activeEntries.length === 0) {
    return { pair: null, trio: null };
  }

  // 단일 최적 카드 기준 순혜택 도출
  const merchantSpending = options?.merchantSpending;
  const ranked = rankCards(cards, spending, { merchantSpending });
  const bestSingle = ranked.find((r) => r.meetsMinimum) ?? ranked[0];
  const singleBestNet = bestSingle ? bestSingle.netMonthlyBenefit : 0;

  const candidates = getCandidatePool(cards, spending, options?.candidateLimit ?? 16, ranked, merchantSpending);
  const n = candidates.length;

  // 후보군 카드별 카테고리 혜택을 사전 계산하여 반복 연산 비용 최소화 (도달 가능 구간 기준)
  const ratesLookup = new Map<string, Record<string, { rate: number; capPerMonth?: number }>>();
  for (const c of candidates) {
    const maxQualifying = calculateQualifyingSpend(c, spending);
    const rateMap: Record<string, { rate: number; capPerMonth?: number }> = {};
    for (const [cat, spend] of activeEntries) {
      rateMap[cat] = getCardBestBenefit(c, cat, maxQualifying, spend, merchantSpending);
    }
    ratesLookup.set(c.id, rateMap);
  }

  const pairs: PortfolioRecommendation[] = [];
  const trios: PortfolioRecommendation[] = [];

  // 2장 조합 탐색
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const evaluation = evaluateCombination([candidates[i], candidates[j]], spending, singleBestNet, ratesLookup, merchantSpending);
      if (evaluation) keepTop(pairs, evaluation);
    }
  }

  // 3장 조합 탐색 (후보가 3장 이상일 때)
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        const combo = [candidates[i], candidates[j], candidates[k]];
        const evaluation = evaluateCombination(combo, spending, singleBestNet, ratesLookup, merchantSpending);
        if (evaluation) keepTop(trios, evaluation);
      }
    }
  }

  // 혜택률로 고른 상위 조합만 배분을 다듬어 최종 선택합니다. (모든 조합을 다듬기엔 계산이 많음)
  const pickRefined = (list: PortfolioRecommendation[]) =>
    list
      .map((p) => refinePortfolio(p, singleBestNet, { merchantSpending }))
      .reduce<PortfolioRecommendation | null>((best, p) => (!best || isBetterPortfolio(p, best) ? p : best), null);
  const bestPair = pickRefined(pairs);
  const bestTrio = pickRefined(trios);

  return { pair: bestPair, trio: bestTrio };
}

/**
 * 두 포트폴리오 중 더 우수한 포트폴리오인지 판정합니다.
 * 1) 실적 미달 카드가 없는 조합 우선
 * 2) 순혜택액(netMonthlyBenefit) 높은 조합 우선
 * 3) 총 월 혜택액 높은 조합 우선
 * 4) 연회비 낮은 조합 우선
 */
function isBetterPortfolio(a: PortfolioRecommendation, b: PortfolioRecommendation): boolean {
  const aMeets = a.cardAllocations.every((ca) => ca.meetsMinimum);
  const bMeets = b.cardAllocations.every((ca) => ca.meetsMinimum);

  if (aMeets !== bMeets) {
    return aMeets;
  }

  if (Math.abs(a.netMonthlyBenefit - b.netMonthlyBenefit) > 1) {
    return a.netMonthlyBenefit > b.netMonthlyBenefit;
  }

  if (Math.abs(a.totalMonthlyBenefit - b.totalMonthlyBenefit) > 1) {
    return a.totalMonthlyBenefit > b.totalMonthlyBenefit;
  }

  return a.totalAnnualFee < b.totalAnnualFee;
}
