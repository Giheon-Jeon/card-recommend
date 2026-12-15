import type { CatalogEntry } from "@/types/catalog";
import type { MyCardMeta } from "@/lib/my-cards/myCardMeta";
import { calculatePerformanceProgress, getCardPerformanceTiers } from "@/lib/benefits/performanceTracker";
import { evaluateCardRenewalDecision, type CardRenewalEvaluation } from "@/lib/my-cards/annualFeeTracker";
import { monthlyBenefitWithMix, type SpendingMix } from "@/lib/my-cards/renewalCheck";

/** 내 카드 한 장의 실적·갱신 판단 결과 */
export interface MyCardStatus {
  tiers: number[];
  /** 실적 계산에 쓴 월 사용액 */
  spend: number;
  progress: ReturnType<typeof calculatePerformanceProgress>;
  renewal: CardRenewalEvaluation;
  meta: MyCardMeta;
}

export interface MyCardsOverview {
  /** 전월 실적을 채운 카드 수 (최고 구간 포함) */
  metCount: number;
  /** 최고 혜택 구간까지 채운 카드 수 */
  maxCount: number;
  unmetCount: number;
  /** 연회비 청구가 임박한 카드 수 */
  urgentAnnualFeeCount: number;
  annualFee: number;
  /** 연회비 정보가 있는 카드 수 */
  knownFeeCount: number;
  annualBenefit: number;
  annualNet: number;
}

export interface IssuerStat {
  issuer: string;
  count: number;
  totalFee: number;
}

interface SummarizeOptions {
  /** 카드별 월 사용액 (카드에 따로 정하지 않았으면 defaultSpend) */
  spendOf: (sourceId: number) => number | undefined;
  defaultSpend: number;
  metaOf: (sourceId: number) => MyCardMeta;
  currentDate?: Date | string | number;
  /** 카테고리 지출 비율. 있으면 월 사용액을 이 비율로 나눠 카테고리별 혜택·한도를 계산합니다. */
  mix?: SpendingMix | null;
}

/** 담아 둔 카드마다 실적 달성도와 연회비 대비 순혜택을 계산하고 전체 요약을 만듭니다. */
export function summarizeMyCards(
  entries: CatalogEntry[],
  { spendOf, defaultSpend, metaOf, currentDate, mix }: SummarizeOptions,
) {
  const statusById = new Map<number, MyCardStatus>();
  const overview: MyCardsOverview = {
    metCount: 0,
    maxCount: 0,
    unmetCount: 0,
    urgentAnnualFeeCount: 0,
    annualFee: 0,
    knownFeeCount: 0,
    annualBenefit: 0,
    annualNet: 0,
  };

  for (const entry of entries) {
    const tiers = getCardPerformanceTiers(entry);
    const spend = spendOf(entry.sourceId) ?? defaultSpend;
    const progress = calculatePerformanceProgress(spend, tiers);
    const meta = metaOf(entry.sourceId);
    const renewal = evaluateCardRenewalDecision({
      entry,
      monthlySpend: spend,
      monthlyBenefitOverride: mix ? monthlyBenefitWithMix(entry, mix, spend) : undefined,
      meta,
      currentDate,
    });
    statusById.set(entry.sourceId, { tiers, spend, progress, renewal, meta });

    if (progress.status === "max") overview.maxCount++;
    // 실적 조건이 없는 카드(none)도 조건을 채운 것으로 셉니다.
    if (progress.status !== "unmet") overview.metCount++;
    if (progress.status === "unmet") overview.unmetCount++;
    if (renewal.annualFeeDday?.isUrgent) overview.urgentAnnualFeeCount++;
    if (entry.annualFee !== undefined) overview.knownFeeCount++;
    overview.annualFee += entry.annualFee ?? 0;
    overview.annualBenefit += renewal.annualBenefit;
    overview.annualNet += renewal.annualNetBenefit;
  }

  return { statusById, overview };
}

/** 카드사별 보유 장수와 연회비 합계. 많이 가진 카드사부터 정렬합니다. */
export function groupByIssuer(entries: CatalogEntry[]): IssuerStat[] {
  const map = new Map<string, IssuerStat>();
  for (const entry of entries) {
    const issuer = entry.issuer || "기타";
    const stat = map.get(issuer) ?? { issuer, count: 0, totalFee: 0 };
    stat.count += 1;
    stat.totalFee += entry.annualFee ?? 0;
    map.set(issuer, stat);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.totalFee - a.totalFee);
}
