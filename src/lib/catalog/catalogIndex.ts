import type { CatalogEntry } from "@/types/catalog";
import type { CategoryId } from "@/types/card";
import { catalogCards, isInfoInsufficient } from "@/lib/catalog/loadCatalog";
import { catalogEntryToCard } from "@/lib/catalog/cardConverter";
import { getCardPerformanceTiers, hasConfirmedPerformanceStandard } from "@/lib/catalog/performanceTracker";

/** 혜택 요약에 "전월실적 조건 없이" 류의 문구가 명시된 경우 */
const NO_PERFORMANCE_PATTERN =
  /(?:전월\s*)?실적\s*(?:조건\s*)?(?:없이|무관|상관\s*없이|관계\s*없이)|무실적/;

/**
 * 카드의 최소 전월실적 기준(원)을 추정 없이 판별합니다.
 * - 수집된 performanceStandard가 카드사 기준으로 확인되면 첫 구간 금액(조건 없음은 0)
 * - 혜택 요약에 "전월실적 조건 없이" 등이 명시되면 0
 * - 그 외에는 알 수 없음(undefined): 임의 기본 구간으로 채우지 않습니다.
 */
export function deriveMinPerformance(entry: CatalogEntry): number | undefined {
  if (entry.spendTiers?.length || hasConfirmedPerformanceStandard(entry.performanceStandard)) {
    const tiers = getCardPerformanceTiers(entry);
    return tiers.length > 0 ? tiers[0] : 0;
  }
  if (entry.benefitSummary && NO_PERFORMANCE_PATTERN.test(entry.benefitSummary)) {
    return 0;
  }
  return undefined;
}

/** 혜택 요약에서 실제로 파싱된(기본 0.7% 추정이 아닌) 혜택 카테고리 목록 */
export function deriveBenefitCategories(entry: CatalogEntry): CategoryId[] {
  if (!entry.benefitSummary) return [];
  const benefits = catalogEntryToCard(entry).tiers[0]?.benefits ?? [];
  return Array.from(new Set(benefits.filter((b) => !b.isFallback).map((b) => b.category)));
}

/**
 * 텍스트에서 검색용 토큰들을 추출합니다.
 * 공백, 특수문자를 기준으로 분리하고 소문자로 정규화합니다.
 */
export function extractTokens(text: string): string[] {
  if (!text) return [];
  const normalized = text.toLowerCase();
  // 한글, 영문, 숫자 단어 추출
  const words = normalized.match(/[\p{L}\p{N}]+/gu) ?? [];
  const tokenSet = new Set<string>();

  for (const word of words) {
    tokenSet.add(word);
    // 2글자 이상의 한글/영문 서브스트링(2-gram)을 인덱스에 추가하여 부분 검색 가속
    if (word.length >= 2 && word.length <= 10) {
      for (let i = 0; i < word.length - 1; i++) {
        tokenSet.add(word.slice(i, i + 2));
        if (i + 3 <= word.length) {
          tokenSet.add(word.slice(i, i + 3));
        }
      }
    }
  }

  return Array.from(tokenSet);
}

export interface CatalogSearchIndex {
  cards: CatalogEntry[];
  cardMap: Map<number, CatalogEntry>;
  issuerMap: Map<string, number[]>;
  categoryMap: Map<string, number[]>;
  tokenMap: Map<string, Set<number>>;
  validInfoCardIds: Set<number>;
  /** 혜택 카테고리 → 해당 혜택이 있는 카드 ID */
  benefitCategoryMap: Map<CategoryId, Set<number>>;
  /** 연회비가 확인된 카드의 연회비 */
  annualFeeById: Map<number, number>;
  /** 최소 전월실적 기준이 확인된 카드의 기준 금액 (0 = 실적 조건 없음) */
  minPerformanceById: Map<number, number>;
}

/**
 * 카탈로그 카드 배열로부터 인메모리 역인덱스(Inverted Index)를 생성합니다.
 */
export function buildCatalogIndex(cards: CatalogEntry[] = catalogCards): CatalogSearchIndex {
  const cardMap = new Map<number, CatalogEntry>();
  const issuerMap = new Map<string, number[]>();
  const categoryMap = new Map<string, number[]>();
  const tokenMap = new Map<string, Set<number>>();
  const validInfoCardIds = new Set<number>();
  const benefitCategoryMap = new Map<CategoryId, Set<number>>();
  const annualFeeById = new Map<number, number>();
  const minPerformanceById = new Map<number, number>();

  for (const entry of cards) {
    cardMap.set(entry.sourceId, entry);

    // 고급 필터용 인덱스: 혜택 카테고리 / 연회비 / 최소 전월실적
    for (const categoryId of deriveBenefitCategories(entry)) {
      let set = benefitCategoryMap.get(categoryId);
      if (!set) {
        set = new Set<number>();
        benefitCategoryMap.set(categoryId, set);
      }
      set.add(entry.sourceId);
    }
    if (typeof entry.annualFee === "number" && Number.isFinite(entry.annualFee)) {
      annualFeeById.set(entry.sourceId, entry.annualFee);
    }
    const minPerformance = deriveMinPerformance(entry);
    if (minPerformance !== undefined) {
      minPerformanceById.set(entry.sourceId, minPerformance);
    }

    // 카드사별 인덱스
    if (entry.issuer) {
      const list = issuerMap.get(entry.issuer) ?? [];
      list.push(entry.sourceId);
      issuerMap.set(entry.issuer, list);
    }

    // 카드 유형(신용/체크)별 인덱스
    if (entry.category) {
      const list = categoryMap.get(entry.category) ?? [];
      list.push(entry.sourceId);
      categoryMap.set(entry.category, list);
    }

    // 정보 충분 카드 식별
    if (!isInfoInsufficient(entry)) {
      validInfoCardIds.add(entry.sourceId);
    }

    // 검색 토큰 인덱싱 (카드명, 카드사, 카테고리, 혜택 요약)
    const combinedText = `${entry.name} ${entry.issuer} ${entry.category} ${entry.benefitSummary ?? ""}`;
    const tokens = extractTokens(combinedText);

    for (const token of tokens) {
      let set = tokenMap.get(token);
      if (!set) {
        set = new Set<number>();
        tokenMap.set(token, set);
      }
      set.add(entry.sourceId);
    }
  }

  return {
    cards,
    cardMap,
    issuerMap,
    categoryMap,
    tokenMap,
    validInfoCardIds,
    benefitCategoryMap,
    annualFeeById,
    minPerformanceById,
  };
}

// 싱글톤 기본 인덱스 (초기 로드시 1회 생성)
let defaultIndex: CatalogSearchIndex | null = null;

export function getDefaultCatalogIndex(): CatalogSearchIndex {
  if (!defaultIndex) {
    defaultIndex = buildCatalogIndex(catalogCards);
  }
  return defaultIndex;
}

/** 혜택 카테고리 다중 선택 시 결합 방식: all = 모두 포함(교집합), any = 하나라도 포함(합집합) */
export type BenefitCategoryMatch = "all" | "any";

/** 전월실적 조건: none = 실적 조건 없음, 숫자 = 해당 금액 이하 */
export type PerformanceFilter = "none" | number;

export interface CatalogFilterOptions {
  query?: string;
  issuer?: string;
  type?: string;
  hideInsufficient?: boolean;
  /** 단종 카드 제외 */
  hideDiscontinued?: boolean;
  /** 혜택 카테고리 (빈 배열이면 미적용) */
  benefitCategories?: CategoryId[];
  benefitCategoryMatch?: BenefitCategoryMatch;
  /** 연회비 상한(원). 연회비 정보가 없는 카드는 제외됩니다. */
  maxAnnualFee?: number;
  /** 전월실적 조건. 기준이 확인되지 않은 카드는 제외됩니다. */
  performance?: PerformanceFilter;
}

/** 연회비 상한 선택지 */
export const ANNUAL_FEE_CAP_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: "무료" },
  { value: 10000, label: "1만원 이하" },
  { value: 20000, label: "2만원 이하" },
  { value: 50000, label: "5만원 이하" },
];

/** 전월실적 조건 선택지 */
export const PERFORMANCE_OPTIONS: { value: PerformanceFilter; label: string }[] = [
  { value: "none", label: "실적 조건 없음" },
  { value: 300000, label: "30만원 이하" },
  { value: 500000, label: "50만원 이하" },
];

/** 고급 필터 조건 하나를 카드 ID가 통과하는지 판별합니다. */
function matchesAdvancedFilters(
  sourceId: number,
  options: Pick<CatalogFilterOptions, "benefitCategories" | "benefitCategoryMatch" | "maxAnnualFee" | "performance">,
  index: CatalogSearchIndex,
): boolean {
  const { benefitCategories, benefitCategoryMatch = "any", maxAnnualFee, performance } = options;

  if (benefitCategories && benefitCategories.length > 0) {
    const has = (categoryId: CategoryId) => index.benefitCategoryMap.get(categoryId)?.has(sourceId) ?? false;
    const ok = benefitCategoryMatch === "all" ? benefitCategories.every(has) : benefitCategories.some(has);
    if (!ok) return false;
  }

  if (maxAnnualFee !== undefined) {
    const fee = index.annualFeeById.get(sourceId);
    if (fee === undefined || fee > maxAnnualFee) return false;
  }

  if (performance !== undefined) {
    const min = index.minPerformanceById.get(sourceId);
    if (min === undefined) return false;
    if (performance === "none" ? min !== 0 : min > performance) return false;
  }

  return true;
}

export interface AdvancedFilterCounts {
  benefitCategories: Record<string, number>;
  annualFee: Record<number, number>;
  performance: Record<string, number>;
}

/** 각 고급 필터 선택지에 해당하는 카드 수 (선택지 옆 표시 및 0건 선택지 비활성화용) */
export function getAdvancedFilterCounts(index: CatalogSearchIndex = getDefaultCatalogIndex()): AdvancedFilterCounts {
  const benefitCategories: Record<string, number> = {};
  for (const [categoryId, ids] of index.benefitCategoryMap) {
    benefitCategories[categoryId] = ids.size;
  }

  const annualFee: Record<number, number> = {};
  for (const { value } of ANNUAL_FEE_CAP_OPTIONS) {
    let count = 0;
    for (const fee of index.annualFeeById.values()) if (fee <= value) count++;
    annualFee[value] = count;
  }

  const performance: Record<string, number> = {};
  for (const { value } of PERFORMANCE_OPTIONS) {
    let count = 0;
    for (const min of index.minPerformanceById.values()) {
      if (value === "none" ? min === 0 : min <= value) count++;
    }
    performance[String(value)] = count;
  }

  return { benefitCategories, annualFee, performance };
}

/**
 * 인메모리 역색인을 활용하여 필터 조건에 맞는 카드를 고속 검색합니다.
 * 토큰 인덱스로 1차 필터링 후 질의어 서브스트링 검증을 거쳐 100% 일치성을 보장합니다.
 */
export function searchCatalogIndexed(
  options: CatalogFilterOptions = {},
  index: CatalogSearchIndex = getDefaultCatalogIndex(),
): CatalogEntry[] {
  const { query, issuer, type, hideInsufficient, hideDiscontinued } = options;
  const trimmedQuery = query?.trim().toLowerCase() ?? "";

  // 1. 후보군 ID 집합 산출
  let candidateIds: Set<number> | null = null;

  // 카드사 필터
  if (issuer) {
    const issuerIds = index.issuerMap.get(issuer) ?? [];
    candidateIds = new Set(issuerIds);
    if (candidateIds.size === 0) return [];
  }

  // 카드 유형 필터
  if (type) {
    const typeIds = index.categoryMap.get(type) ?? [];
    if (candidateIds === null) {
      candidateIds = new Set(typeIds);
    } else {
      const typeSet = new Set(typeIds);
      for (const id of candidateIds) {
        if (!typeSet.has(id)) {
          candidateIds.delete(id);
        }
      }
    }
    if (candidateIds.size === 0) return [];
  }

  // 검색어 토큰 필터링
  if (trimmedQuery) {
    const qTokens = extractTokens(trimmedQuery);
    if (qTokens.length > 0) {
      for (const token of qTokens) {
        const matched = index.tokenMap.get(token);
        if (!matched) {
          // 일치하는 토큰이 아예 없으면 결과 없음
          candidateIds = new Set();
          break;
        }

        if (candidateIds === null) {
          candidateIds = new Set(matched);
        } else {
          for (const id of candidateIds) {
            if (!matched.has(id)) {
              candidateIds.delete(id);
            }
          }
        }
      }
    }
  }

  // 후보군을 CatalogEntry 배열로 변환
  const sourceList =
    candidateIds !== null
      ? Array.from(candidateIds).map((id) => index.cardMap.get(id)!).filter(Boolean)
      : index.cards;

  // 2. 세부 정밀 조건 필터링 (완전 서브스트링 검증 및 부실 카드 제외)
  return sourceList.filter((c) => {
    if (hideInsufficient && !index.validInfoCardIds.has(c.sourceId)) {
      return false;
    }
    if (hideDiscontinued && c.discontinued) {
      return false;
    }
    if (!matchesAdvancedFilters(c.sourceId, options, index)) {
      return false;
    }
    if (trimmedQuery) {
      const nameMatch = c.name.toLowerCase().includes(trimmedQuery);
      const issuerMatch = c.issuer.toLowerCase().includes(trimmedQuery);
      if (!nameMatch && !issuerMatch) return false;
    }
    return true;
  });
}
