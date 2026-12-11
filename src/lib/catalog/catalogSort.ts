import type { CatalogEntry } from "@/types/catalog";
import { splitBenefitSummary } from "@/lib/catalog/loadCatalog";

export type CatalogSortOption = "default" | "popular" | "benefit-desc" | "fee-asc" | "fee-desc" | "name-asc" | "newest";

export const CATALOG_SORT_OPTIONS: { value: CatalogSortOption; label: string }[] = [
  { value: "default", label: "기본순" },
  { value: "popular", label: "인기순" },
  { value: "benefit-desc", label: "혜택 많은 순" },
  { value: "fee-asc", label: "연회비 낮은순" },
  { value: "fee-desc", label: "연회비 높은순" },
  { value: "name-asc", label: "카드명 가나다순" },
  { value: "newest", label: "최신 등록순" },
];

/** 정보가 충실한 카드일수록 높은 점수 (혜택 요약 > 연회비·이미지) */
const completenessScore = (entry: CatalogEntry) =>
  (entry.benefitSummary ? 10 : 0) + (entry.annualFee !== undefined ? 5 : 0) + (entry.imageUrl ? 5 : 0);

/** 혜택 항목 수 ("A, B+C" → 3). 천 단위 구분 쉼표("1,500원")는 항목 구분으로 세지 않습니다. */
const benefitCount = (entry: CatalogEntry) =>
  splitBenefitSummary(entry.benefitSummary).flatMap((item) => item.split("+")).length;

const COMPARATORS: Record<Exclude<CatalogSortOption, "default">, (a: CatalogEntry, b: CatalogEntry) => number> = {
  popular: (a, b) => completenessScore(b) - completenessScore(a) || a.sourceId - b.sourceId,
  "benefit-desc": (a, b) =>
    benefitCount(b) - benefitCount(a) || (b.benefitSummary?.length ?? 0) - (a.benefitSummary?.length ?? 0),
  // 연회비를 모르는 카드는 낮은순·높은순 모두 맨 뒤로
  "fee-asc": (a, b) =>
    (a.annualFee ?? Number.MAX_SAFE_INTEGER) - (b.annualFee ?? Number.MAX_SAFE_INTEGER) || a.sourceId - b.sourceId,
  "fee-desc": (a, b) => (b.annualFee ?? -1) - (a.annualFee ?? -1) || a.sourceId - b.sourceId,
  "name-asc": (a, b) => a.name.localeCompare(b.name, "ko"),
  newest: (a, b) => b.sourceId - a.sourceId,
};

/** 카드 목록을 정렬한 새 배열을 반환합니다. 기본순은 원래 배열을 그대로 돌려줍니다. */
export function sortCatalog(entries: CatalogEntry[], option: CatalogSortOption): CatalogEntry[] {
  if (option === "default") return entries;
  return [...entries].sort(COMPARATORS[option]);
}
