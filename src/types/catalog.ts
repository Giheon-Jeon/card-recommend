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
