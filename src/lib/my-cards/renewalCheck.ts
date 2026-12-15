import type { Card, SpendingProfile } from "@/types/card";
import type { CatalogEntry } from "@/types/catalog";
import type { MonthlySnapshot } from "@/lib/spending/spendingHistory";
import type { MyCardStatus } from "@/lib/my-cards/myCardsSummary";
import { evaluateCard } from "@/lib/benefits/benefitCalculator";
import { catalogEntryToCard } from "@/lib/catalog/cardConverter";
import { findCatalogEntryByCardId } from "@/lib/catalog/loadCatalog";
import { getRecommendableCatalogCards } from "@/lib/catalog/recommendableCards";

/**
 * 연회비 갱신 점검.
 * 카드마다 정한 월 사용액을 지출 기록(또는 시뮬레이터)의 카테고리 비율대로 나눠 실제 혜택을 계산하고,
 * 연회비와 비교해 유지·교체·해지 중 무엇이 나은지, 더 나은 카드가 있는지 알려 줍니다.
 */

/** 카테고리 지출 비율 (합계 1) */
export interface SpendingMix {
  shares: SpendingProfile;
  source: "history" | "simulator";
  /** source가 history일 때 평균 낸 달 수 */
  months?: number;
}

/** 교체를 권할 만큼의 최소 연간 순혜택 차이(원). 이보다 작으면 바꾸는 수고가 더 큽니다. */
export const SWITCH_THRESHOLD = 24000;
/** 지출 기록에서 평균 낼 최근 달 수 */
export const MIX_MONTHS = 3;

const sumOf = (profile: SpendingProfile) => Object.values(profile).reduce((a, b) => a + b, 0);

function normalize(profile: SpendingProfile): SpendingProfile | null {
  const total = sumOf(profile);
  if (total <= 0) return null;
  return Object.fromEntries(Object.entries(profile).map(([k, v]) => [k, v / total]));
}

/** 최근 지출 기록의 평균 비율을 쓰고, 기록이 없으면 시뮬레이터 지출 비율을 씁니다. 둘 다 없으면 null. */
export function buildSpendingMix(history: MonthlySnapshot[], simulator: SpendingProfile): SpendingMix | null {
  const recent = [...history].sort((a, b) => b.month.localeCompare(a.month)).slice(0, MIX_MONTHS);
  if (recent.length > 0) {
    const summed: SpendingProfile = {};
    for (const snapshot of recent) {
      for (const [k, v] of Object.entries(snapshot.spending)) summed[k] = (summed[k] ?? 0) + v;
    }
    const shares = normalize(summed);
    if (shares) return { shares, source: "history", months: recent.length };
  }
  const shares = normalize(simulator);
  return shares ? { shares, source: "simulator" } : null;
}

/** 비율을 월 사용액에 맞춰 카테고리별 금액으로 바꿉니다. */
export function scaleMix(mix: SpendingMix, monthlySpend: number): SpendingProfile {
  return Object.fromEntries(Object.entries(mix.shares).map(([k, share]) => [k, Math.round(share * monthlySpend)]));
}

/** 카테고리별 지출로 계산한 월 혜택(원). 실적 기준·통합 한도까지 반영합니다. */
export function monthlyBenefitWithMix(entry: CatalogEntry, mix: SpendingMix, monthlySpend: number): number {
  return Math.round(evaluateCard(catalogEntryToCard(entry), scaleMix(mix, monthlySpend)).totalMonthlyBenefit);
}

export interface RenewalAlternative {
  entry: CatalogEntry;
  /** 같은 지출로 쓸 때 연간 순혜택 */
  annualNet: number;
  /** 지금 카드보다 연간 더 받는 금액 */
  gain: number;
}

/** 같은 지출로 쓸 때 연간 순혜택이 SWITCH_THRESHOLD 이상 많은 카드 중 가장 좋은 것. 내가 가진 카드는 뺍니다. */
export function findBetterAlternative(
  profile: SpendingProfile,
  currentAnnualNet: number,
  excludeSourceIds: ReadonlySet<number>,
  candidates: Card[] = getRecommendableCatalogCards(),
): RenewalAlternative | null {
  let best: { card: Card; annualNet: number } | null = null;
  for (const card of candidates) {
    const annualNet = Math.round(evaluateCard(card, profile).netMonthlyBenefit * 12);
    if (!best || annualNet > best.annualNet) {
      const entry = findCatalogEntryByCardId(card.id);
      if (entry && !excludeSourceIds.has(entry.sourceId)) best = { card, annualNet };
    }
  }
  if (!best || best.annualNet <= 0 || best.annualNet - currentAnnualNet < SWITCH_THRESHOLD) return null;
  return { entry: findCatalogEntryByCardId(best.card.id)!, annualNet: best.annualNet, gain: best.annualNet - currentAnnualNet };
}

export type RenewalVerdict = "keep" | "switch" | "cancel";

export interface RenewalCheckItem {
  entry: CatalogEntry;
  status: MyCardStatus;
  verdict: RenewalVerdict;
  alternative: RenewalAlternative | null;
}

const VERDICT_ORDER: Record<RenewalVerdict, number> = { cancel: 0, switch: 1, keep: 2 };

/**
 * 연회비가 있는 카드만 점검합니다.
 * 청구일이 가까운 카드부터, 같은 조건이면 해지·교체를 검토할 카드부터 보여 줍니다.
 * 카테고리 비율(mix)이 없으면 대체 카드는 찾지 않습니다(혜택 카테고리를 알 수 없어 비교가 부정확).
 */
export function buildRenewalChecks(
  entries: CatalogEntry[],
  statusById: Map<number, MyCardStatus>,
  mix: SpendingMix | null,
  myCardIds: ReadonlySet<number>,
): RenewalCheckItem[] {
  const items: RenewalCheckItem[] = [];
  for (const entry of entries) {
    const status = statusById.get(entry.sourceId);
    if (!status || (entry.annualFee ?? 0) <= 0) continue;
    const net = status.renewal.annualNetBenefit;
    const alternative = mix ? findBetterAlternative(scaleMix(mix, status.spend), net, myCardIds) : null;
    const verdict: RenewalVerdict = alternative ? "switch" : net > 0 ? "keep" : "cancel";
    items.push({ entry, status, verdict, alternative });
  }
  const dday = (item: RenewalCheckItem) => item.status.renewal.annualFeeDday?.dDay ?? Number.POSITIVE_INFINITY;
  return items.sort((a, b) => dday(a) - dday(b) || VERDICT_ORDER[a.verdict] - VERDICT_ORDER[b.verdict]);
}
