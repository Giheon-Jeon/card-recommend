import type { CategoryId } from "@/types/card";
import type { BenefitCategoryMatch, PerformanceFilter } from "@/lib/catalog/catalogIndex";
import type { CatalogSortOption } from "@/lib/catalog/catalogSort";

/** 카드 갤러리의 검색·필터·정렬 조건 */
export interface GalleryFilters {
  query: string;
  /** 빈 문자열이면 전체 */
  issuer: string;
  /** 빈 문자열이면 전체 */
  type: string;
  sort: CatalogSortOption;
  hideInsufficient: boolean;
  /** 단종 카드도 보여줄지. 기본은 숨김 */
  showDiscontinued: boolean;
  benefitCategories: CategoryId[];
  categoryMatch: BenefitCategoryMatch;
  maxAnnualFee?: number;
  performance?: PerformanceFilter;
}

export const INITIAL_GALLERY_FILTERS: GalleryFilters = {
  query: "",
  issuer: "",
  type: "",
  sort: "default",
  hideInsufficient: false,
  showDiscontinued: false,
  benefitCategories: [],
  categoryMatch: "any",
  maxAnnualFee: undefined,
  performance: undefined,
};

/** 적용 중인 고급 필터 개수 (혜택 카테고리는 하나하나 셉니다) */
export function countAdvancedFilters(filters: GalleryFilters): number {
  return (
    filters.benefitCategories.length +
    (filters.maxAnnualFee !== undefined ? 1 : 0) +
    (filters.performance !== undefined ? 1 : 0)
  );
}

export function toggleCategory(selected: CategoryId[], categoryId: CategoryId): CategoryId[] {
  return selected.includes(categoryId) ? selected.filter((c) => c !== categoryId) : [...selected, categoryId];
}
