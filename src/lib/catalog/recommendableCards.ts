import type { Card } from "@/types/card";
import { catalogCards, isInfoInsufficient } from "@/lib/catalog/loadCatalog";
import { catalogEntryToCard } from "@/lib/catalog/cardConverter";
import { eligibilityRestriction } from "@/lib/catalog/eligibility";

let cache: Card[] | null = null;

/**
 * "전체 카드 중 추천"에 쓰는 카드 목록.
 * 단종되지 않았고, 누구나 발급받을 수 있고(군 장병·바우처 대상 등 한정 카드 제외), 정보가 충분하고,
 * 혜택 요약에서 구체적인 카테고리 혜택을 찾은 카드만 남깁니다.
 * (기본 0.7% 혜택만 부여된 카드는 순위에서 제외) 처음 한 번만 변환해 재사용합니다.
 */
export function getRecommendableCatalogCards(): Card[] {
  cache ??= catalogCards
    .filter((entry) => !isInfoInsufficient(entry) && !entry.discontinued && !eligibilityRestriction(entry))
    .map(catalogEntryToCard)
    .filter((card) => !card.hasFallbackBenefitOnly);
  return cache;
}
