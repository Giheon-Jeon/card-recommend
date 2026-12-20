import type { Card, CategoryId } from "./card";

export interface CategoryBreakdown {
  category: CategoryId;
  spend: number;
  benefitAmount: number;
  capped: boolean;
  /** 특정 브랜드에서만 주는 혜택이 들어 있음 (예: 스타벅스 한정) */
  merchantLimited?: boolean;
  /** 그 브랜드 지출을 입력하지 않아, 카테고리 지출의 일정 비율로 추정함 */
  merchantAssumed?: boolean;
}

export interface CardEvaluation {
  card: Card;
  /** 입력한 지출 총액 중 전월실적 산정에 포함된 금액 */
  qualifyingSpend: number;
  /** 실적 조건을 만족했는지 여부 */
  meetsMinimum: boolean;
  /** 만족한 구간 (여러 구간을 만족하면 가장 혜택이 큰 구간을 선택) */
  tierIndex: number | null;
  /** 카테고리별 혜택 상세 */
  breakdown: CategoryBreakdown[];
  /** 월 총 혜택액 (할인 + 적립 + 캐시백 합산) */
  totalMonthlyBenefit: number;
  /** 총 혜택액 - (연회비 / 12) */
  netMonthlyBenefit: number;
}

export interface CategoryWinner {
  category: CategoryId;
  bestCard: Card | null;
  benefitAmount: number;
}
