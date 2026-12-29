export interface CatalogEntry {
  sourceId: number;
  sourceUrl: string;
  name: string;
  issuer: string;
  category: string;
  annualFeeText?: string;
  annualFee?: number;
  imageUrl?: string;
  benefitSummary?: string;
  performanceStandard?: string;
  /** 전월실적 구간(오름차순)과 구간별 월 통합 혜택 한도(원). 카드고릴라 API에서 수집 */
  spendTiers?: { minSpend: number; monthlyCap?: number }[];
  /** 지출 카테고리별 월 혜택 한도(원) */
  categoryCaps?: Record<string, number>;
  /** 단종된 카드 */
  discontinued?: boolean;
}

/**
 * 상세 화면(모달·비교·시뮬레이터)에서만 쓰고 목록/검색/인덱싱에는 쓰이지 않는 필드.
 * 번들 분할 설계(card-recommend-catalog-chunk-plan.md 1단계)의 "상세 전용" 경계.
 */
export type CatalogEntryDetailFields = Pick<CatalogEntry, "annualFeeText" | "categoryCaps" | "sourceUrl">;

/** 상세 전용 필드를 뺀 나머지(목록/검색/인덱싱에 필요한 범위). */
export type CatalogEntryCore = Omit<CatalogEntry, keyof CatalogEntryDetailFields>;
