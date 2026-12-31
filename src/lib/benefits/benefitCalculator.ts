import type { Benefit, Card, CategoryId, MerchantSpending, PerformanceTier, SpendingProfile } from "@/types/card";
import type { CardEvaluation, CategoryBreakdown } from "@/types/recommendation";
import { brandsOfCategory } from "@/lib/catalog/merchantBrands";

/** 음수나 falsy 값을 0으로 보정합니다. */
function clampNonNegative(value: number): number {
  return Math.max(0, value || 0);
}

/**
 * 개별 지출 금액을 정규화합니다.
 * 유한한 숫자가 아니거나(NaN, Infinity 등) 0 이하인 음수 금액은 0으로 보정합니다.
 */
export function normalizeSpendAmount(amount: unknown): number {
  const num = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return num;
}

/**
 * 지출 프로필의 모든 카테고리 금액을 normalizeSpendAmount 기준으로 정규화합니다.
 */
export function normalizeSpendingProfile(spending: SpendingProfile): SpendingProfile {
  const normalized: SpendingProfile = {};
  if (!spending || typeof spending !== "object") return normalized;

  for (const [category, amount] of Object.entries(spending)) {
    const validAmount = normalizeSpendAmount(amount);
    if (validAmount > 0) {
      normalized[category] = validAmount;
    }
  }
  return normalized;
}

/** 카테고리별 지출 총합에서 전월실적 제외 카테고리를 뺀 실적 인정 금액을 계산합니다. */
export function calculateQualifyingSpend(card: Card, spending: SpendingProfile): number {
  const excluded = new Set(card.excludedCategories ?? []);
  const total = Object.entries(spending).reduce((sum, [category, amount]) => {
    if (excluded.has(category)) return sum;
    return sum + normalizeSpendAmount(amount);
  }, 0);

  return Math.max(0, total);
}

/**
 * 실적 인정 금액을 기준으로, 조건을 만족하는 가장 높은(=혜택이 큰) 구간의 인덱스를 반환합니다.
 * tiers가 비어있거나 실적 조건을 만족하지 못하면 null을 반환합니다.
 */
export function findApplicableTierIndex(card: Card, qualifyingSpend: number): number | null {
  if (!card.tiers || card.tiers.length === 0) return null;
  let applicable: number | null = null;

  card.tiers.forEach((tier, index) => {
    if (qualifyingSpend >= tier.minSpend) {
      if (applicable === null || tier.minSpend >= card.tiers[applicable].minSpend) {
        applicable = index;
      }
    }
  });

  return applicable;
}

/**
 * 브랜드 지출을 입력하지 않았을 때, 브랜드 한정 혜택이 카테고리 지출의 이만큼에 적용된다고 가정합니다.
 * (예: 카페 10만 원 중 스타벅스 3만 원)
 */
export const DEFAULT_MERCHANT_SHARE = 0.3;

/**
 * 브랜드 한정 혜택이 적용되는 지출. 입력한 브랜드 지출은 그대로, 입력하지 않은 브랜드는 카테고리 지출의
 * DEFAULT_MERCHANT_SHARE로 봅니다. 다만 다른 브랜드에 입력한 금액을 뺀 나머지를 넘지 않습니다.
 */
export function merchantEligibleSpend(
  benefit: Benefit,
  categorySpend: number,
  merchantSpending?: MerchantSpending,
): { spend: number; assumed: boolean } {
  const merchants = benefit.merchants ?? [];
  let known = 0;
  let assumed = false;
  for (const id of merchants) {
    const amount = merchantSpending?.[id];
    if (amount === undefined) assumed = true;
    else known += normalizeSpendAmount(amount);
  }
  let spend = known;
  if (assumed) {
    const enteredInCategory = brandsOfCategory(benefit.category).reduce(
      (sum, brand) => sum + normalizeSpendAmount(merchantSpending?.[brand.id]),
      0,
    );
    spend += Math.min(categorySpend * DEFAULT_MERCHANT_SHARE, Math.max(0, categorySpend - enteredInCategory));
  }
  return { spend: Math.min(spend, categorySpend), assumed };
}

export interface CategoryBenefitResult {
  amount: number;
  capped: boolean;
  /** 브랜드 한정 혜택이 금액에 들어갔는지 */
  merchantLimited: boolean;
  /** 그 브랜드 지출을 입력하지 않아 추정 비율로 계산했는지 */
  merchantAssumed: boolean;
}

/**
 * 한 카테고리에 걸린 혜택들(카테고리 전체·브랜드 한정)을 지출에 적용합니다.
 * 혜택률이 높은 것부터 자기 대상 지출에 적용하고, 이미 다른 혜택을 받은 지출에는 다시 적용하지 않습니다.
 * (예: 카페 10만 원, "스타벅스 50%"와 "커피 10%" → 스타벅스 3만 원에 50%, 나머지 7만 원에 10%)
 */
export function computeCategoryBenefit(
  benefits: Benefit[],
  categorySpend: number,
  merchantSpending?: MerchantSpending,
  { applyCaps = true }: { applyCaps?: boolean } = {},
): CategoryBenefitResult {
  const result: CategoryBenefitResult = { amount: 0, capped: false, merchantLimited: false, merchantAssumed: false };
  const sorted = benefits.length > 1 ? [...benefits].sort((a, b) => b.rate - a.rate) : benefits;
  let used = 0;
  for (const benefit of sorted) {
    const remaining = categorySpend - used;
    if (remaining <= 0) break;
    let eligible = remaining;
    let assumed = false;
    if (benefit.merchants?.length) {
      const merchant = merchantEligibleSpend(benefit, categorySpend, merchantSpending);
      eligible = Math.min(merchant.spend, remaining);
      assumed = merchant.assumed;
    }
    const safeRate = Number.isFinite(benefit.rate) && benefit.rate > 0 ? benefit.rate : 0;
    const rawAmount = eligible * safeRate;
    const cappedByMonth =
      applyCaps && benefit.capPerMonth !== undefined ? Math.min(rawAmount, benefit.capPerMonth) : rawAmount;
    // 불변식 보장: 혜택 금액은 대상 지출액을 초과할 수 없음
    const amount = Math.min(cappedByMonth, eligible);
    if ((applyCaps && benefit.capPerMonth !== undefined && rawAmount > benefit.capPerMonth) || cappedByMonth > eligible) {
      result.capped = true;
    }
    if (benefit.merchants?.length && amount > 0) {
      result.merchantLimited = true;
      result.merchantAssumed ||= assumed;
    }
    result.amount += amount;
    used += eligible;
  }
  return result;
}

/** 혜택 목록을 카테고리별로 묶습니다. (처음 나온 순서 유지) */
export function groupBenefitsByCategory(benefits: Benefit[]): Map<CategoryId, Benefit[]> {
  const groups = new Map<CategoryId, Benefit[]>();
  for (const benefit of benefits) {
    const group = groups.get(benefit.category);
    if (group) group.push(benefit);
    else groups.set(benefit.category, [benefit]);
  }
  return groups;
}

/** 브랜드 지출을 캐시 키 문자열로 바꿉니다. */
function serializeMerchantSpending(merchantSpending?: MerchantSpending): string {
  if (!merchantSpending) return "";
  return Object.keys(merchantSpending)
    .sort()
    .map((id) => `${id}:${normalizeSpendAmount(merchantSpending[id])}`)
    .join(";");
}

/**
 * 지출 프로필 객체를 캐시 키 문자열로 정규화합니다.
 */
export function serializeSpendingProfile(spending: SpendingProfile): string {
  const normalized = normalizeSpendingProfile(spending);
  const keys = Object.keys(normalized).sort();
  let key = "";
  for (const k of keys) {
    key += `${k}:${normalized[k]};`;
  }
  return key;
}

/**
 * 카드의 평가 결과에 영향을 미치는 속성(ID, 연회비, 제외 카테고리, 구간별 혜택)을
 * 반영하여 결정론적 캐시 키를 생성합니다.
 * 동일한 ID의 카드라도 연회비나 혜택 조건이 변경되면 이전 캐시가 무효화됩니다.
 */
export function serializeCardCacheKey(card: Card): string {
  const baseId = card.id || card.name || "anonymous";
  const annualFee = Number.isFinite(card.annualFee) ? card.annualFee : 0;
  const excluded = card.excludedCategories?.length
    ? card.excludedCategories.slice().sort().join(",")
    : "";
  const tiersPart = (card.tiers ?? [])
    .map((tier) => {
      const benefitsPart = (tier.benefits ?? [])
        .map((b) => `${b.category}:${b.rate}:${b.capPerMonth ?? ""}:${b.merchants?.join(",") ?? ""}`)
        .join(",");
      return `${tier.minSpend}/${tier.monthlyCap ?? ""}[${benefitsPart}]`;
    })
    .join("|");

  return `${baseId}@${annualFee}#${excluded}$${tiersPart}`;
}

const BENEFIT_CACHE_MAX_SIZE = 2000;
const benefitEvaluationCache = new Map<string, CardEvaluation>();
let cacheHits = 0;
let cacheMisses = 0;

/** 혜택 계산 메모이제이션 캐시를 초기화합니다. */
export function clearBenefitCache(): void {
  benefitEvaluationCache.clear();
  cacheHits = 0;
  cacheMisses = 0;
}

/** 혜택 계산 캐시 통계를 반환합니다. */
export function getBenefitCacheStats(): { size: number; hits: number; misses: number; maxSize: number } {
  return {
    size: benefitEvaluationCache.size,
    hits: cacheHits,
    misses: cacheMisses,
    maxSize: BENEFIT_CACHE_MAX_SIZE,
  };
}

/**
 * 적용 구간의 카테고리별 혜택 내역을 계산하고, 구간별 월 통합 한도를 넘으면 같은 비율로 줄입니다.
 */
function computeTierBreakdown(
  tier: PerformanceTier,
  normalizedSpending: SpendingProfile,
  merchantSpending?: MerchantSpending,
): { breakdown: CategoryBreakdown[]; totalMonthlyBenefit: number } {
  const breakdown: CategoryBreakdown[] = [];
  let totalMonthlyBenefit = 0;

  for (const [category, benefits] of groupBenefitsByCategory(tier.benefits)) {
    const spend = normalizeSpendAmount(normalizedSpending[category]);
    const result = computeCategoryBenefit(benefits, spend, merchantSpending);
    breakdown.push({
      category,
      spend,
      benefitAmount: result.amount,
      capped: result.capped,
      ...(result.merchantLimited && { merchantLimited: true }),
      ...(result.merchantAssumed && { merchantAssumed: true }),
    });
    totalMonthlyBenefit += result.amount;
  }

  // 구간별 월 통합 한도: 혜택 합계가 한도를 넘으면 카테고리별 혜택을 같은 비율로 줄입니다.
  const tierCap = tier.monthlyCap;
  if (tierCap !== undefined && Number.isFinite(tierCap) && tierCap >= 0 && totalMonthlyBenefit > tierCap) {
    const ratio = totalMonthlyBenefit > 0 ? tierCap / totalMonthlyBenefit : 0;
    for (const row of breakdown) {
      if (row.benefitAmount > 0) {
        row.benefitAmount *= ratio;
        row.capped = true;
      }
    }
    totalMonthlyBenefit = tierCap;
  }

  return { breakdown, totalMonthlyBenefit };
}

/**
 * 카드 한 장에 대해 주어진 지출 프로필 기준 혜택을 캐시 없이 계산합니다.
 */
function computeCardEvaluation(
  card: Card,
  spending: SpendingProfile,
  merchantSpending?: MerchantSpending,
): CardEvaluation {
  const normalizedSpending = normalizeSpendingProfile(spending);
  const qualifyingSpend = calculateQualifyingSpend(card, normalizedSpending);
  const tierIndex = findApplicableTierIndex(card, qualifyingSpend);

  const { breakdown, totalMonthlyBenefit } =
    tierIndex !== null && card.tiers[tierIndex]
      ? computeTierBreakdown(card.tiers[tierIndex], normalizedSpending, merchantSpending)
      : { breakdown: [] as CategoryBreakdown[], totalMonthlyBenefit: 0 };

  const safeAnnualFee = Number.isFinite(card.annualFee) ? card.annualFee : 0;
  const netMonthlyBenefit = totalMonthlyBenefit - safeAnnualFee / 12;

  return {
    card,
    qualifyingSpend,
    meetsMinimum: tierIndex !== null,
    tierIndex,
    breakdown,
    totalMonthlyBenefit,
    netMonthlyBenefit,
  };
}

/**
 * 카드 한 장에 대해 주어진 지출 프로필 기준 혜택을 계산합니다 (LRU 캐시 적용).
 * merchantSpending: 브랜드별 지출. 없으면 브랜드 한정 혜택은 카테고리 지출의 DEFAULT_MERCHANT_SHARE에 적용됩니다.
 */
export function evaluateCard(
  card: Card,
  spending: SpendingProfile,
  useCache = true,
  merchantSpending?: MerchantSpending,
): CardEvaluation {
  // 캐시를 쓰지 않을 때는 키를 만들지 않습니다. (카드·지출 직렬화 비용이 계산보다 큼)
  const cacheKey = useCache
    ? `${serializeCardCacheKey(card)}__${serializeSpendingProfile(spending)}__${serializeMerchantSpending(merchantSpending)}`
    : "";

  if (useCache && benefitEvaluationCache.has(cacheKey)) {
    cacheHits++;
    const cached = benefitEvaluationCache.get(cacheKey)!;
    // LRU 최신화
    benefitEvaluationCache.delete(cacheKey);
    benefitEvaluationCache.set(cacheKey, cached);
    return cached;
  }

  cacheMisses++;
  const result = computeCardEvaluation(card, spending, merchantSpending);

  if (useCache) {
    if (benefitEvaluationCache.size >= BENEFIT_CACHE_MAX_SIZE) {
      const oldestKey = benefitEvaluationCache.keys().next().value;
      if (oldestKey !== undefined) {
        benefitEvaluationCache.delete(oldestKey);
      }
    }
    benefitEvaluationCache.set(cacheKey, result);
  }

  return result;
}

export interface BreakEvenAnalysis {
  annualFee: number;
  monthlyBenefit: number;
  annualBenefit: number;
  annualNetBenefit: number;
  breakEvenMonths: number | null;
  breakEvenText: string;
  isImmediate: boolean;
  isRecoverable: boolean;
}

/**
 * 연간 순혜택을 계산합니다.
 * 공식: (월간 예상 혜택 * 12) - 국내외 기본 연회비
 */
export function calculateAnnualNetBenefit(monthlyBenefit: number, annualFee: number = 0): number {
  const safeMonthly = clampNonNegative(monthlyBenefit);
  const safeAnnualFee = clampNonNegative(annualFee);
  return Math.round(safeMonthly * 12 - safeAnnualFee);
}

/**
 * 연회비 손익분기점(BEP) 소요 기간(개월 수)을 계산합니다.
 * 공식: 연회비 / 월간 예상 혜택
 * - 연회비가 0 이하: 0 (즉시 혜택)
 * - 월간 예상 혜택이 0 이하: null (회수 불가)
 */
export function calculateBreakEvenMonths(monthlyBenefit: number, annualFee: number = 0): number | null {
  const safeAnnualFee = clampNonNegative(annualFee);
  const safeMonthly = clampNonNegative(monthlyBenefit);

  if (safeAnnualFee <= 0) return 0;
  if (safeMonthly <= 0) return null;

  return safeAnnualFee / safeMonthly;
}

/**
 * 손익분기점 소요 기간 텍스트를 포맷팅합니다.
 * - 연회비 0원: "연회비 없음 (즉시 혜택)"
 * - 회수 불가: "회수 불가 (월 혜택 없음)"
 * - 1개월 미만: "당월 회수"
 * - 1개월 이상: "약 X개월" (소수점 1자리 표기)
 */
export function formatBreakEvenPeriod(breakEvenMonths: number | null, annualFee: number = 0): string {
  const safeAnnualFee = clampNonNegative(annualFee);
  if (safeAnnualFee <= 0) {
    return "연회비 없음 (즉시 혜택)";
  }
  if (breakEvenMonths === null || breakEvenMonths <= 0 || !Number.isFinite(breakEvenMonths)) {
    return "회수 불가 (월 혜택 없음)";
  }
  if (breakEvenMonths < 1) {
    return "당월 회수";
  }
  const formatted = Number.isInteger(breakEvenMonths)
    ? `${breakEvenMonths}개월`
    : `${breakEvenMonths.toFixed(1)}개월`;
  return `약 ${formatted}`;
}

/**
 * 월간 예상 혜택과 연회비를 바탕으로 종합 손익분기점(BEP) 및 연간 순혜택 지표를 산출합니다.
 */
export function analyzeBreakEven(monthlyBenefit: number, annualFee: number = 0): BreakEvenAnalysis {
  const safeAnnualFee = clampNonNegative(annualFee);
  const safeMonthly = clampNonNegative(monthlyBenefit);
  const annualBenefit = safeMonthly * 12;
  const annualNetBenefit = calculateAnnualNetBenefit(safeMonthly, safeAnnualFee);
  const breakEvenMonths = calculateBreakEvenMonths(safeMonthly, safeAnnualFee);
  const breakEvenText = formatBreakEvenPeriod(breakEvenMonths, safeAnnualFee);

  return {
    annualFee: safeAnnualFee,
    monthlyBenefit: safeMonthly,
    annualBenefit,
    annualNetBenefit,
    breakEvenMonths,
    breakEvenText,
    isImmediate: safeAnnualFee === 0,
    isRecoverable: safeAnnualFee === 0 || (breakEvenMonths !== null && safeMonthly > 0),
  };
}

/**
 * 카드의 기본 혜택(tiers[0])을 바탕으로 기준 지출(예: 신용 50만원, 체크 30만원)에서의 예상 월 혜택액을 추정합니다.
 * 지출 프로필이 별도로 주어지지 않았을 때 카탈로그 상세/비교에서 대표 지표로 활용됩니다.
 */
export function estimateMonthlyBenefitFromCard(card: Card, benchmarkMonthlySpend?: number): number {
  if (!card.tiers || card.tiers.length === 0) return 0;
  const tier = card.tiers[0];
  if (!tier || !tier.benefits || tier.benefits.length === 0) return 0;

  const defaultSpend = benchmarkMonthlySpend ?? (card.cardType === "check" ? 300000 : 500000);
  const groups = groupBenefitsByCategory(tier.benefits);
  const spendPerCategory = Math.max(0, defaultSpend / Math.max(1, groups.size));

  let totalBenefit = 0;
  for (const benefits of groups.values()) {
    totalBenefit += computeCategoryBenefit(benefits, spendPerCategory).amount;
  }

  return Math.round(totalBenefit);
}
