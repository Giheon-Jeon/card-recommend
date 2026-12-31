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
 * 상세 화면(모달·비교)에서만 쓰고 목록/검색/인덱싱·혜택 금액 계산에는 쓰이지 않아
 * 비동기 지연 로드로 분리한 필드. 번들 분할 설계(card-recommend-catalog-chunk-plan.md 1단계)는
 * annualFeeText·categoryCaps·sourceUrl 세 필드를 후보로 들었지만, 실제 4단계(비동기 병합)
 * 구현 시 categoryCaps는 혜택 금액 계산(cardConverter의 capPerMonth → benefitCalculator)에
 * 쓰여 시뮬레이터·내 카드·추천 전반에 영향을 주고, sourceUrl은 compaction 단계에서 이미
 * 거의 모든 카드가 기본 규칙값으로 제거되어(현재 1,562장 중 예외 0장) 분리해도 절감이
 * 없어 둘 다 core에 남겼다. annualFeeText만 순수 표시용 텍스트라 분리 대상이다.
 */
export type CatalogEntryDetailFields = Pick<CatalogEntry, "annualFeeText">;

/** 상세 전용 필드를 뺀 나머지(목록/검색/인덱싱에 필요한 범위). */
export type CatalogEntryCore = Omit<CatalogEntry, keyof CatalogEntryDetailFields>;
