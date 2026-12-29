import type { CatalogEntryDetailFields } from "@/types/catalog";

/**
 * 상세 전용 필드(annualFeeText/categoryCaps/sourceUrl)를 sourceId로 비동기 조회합니다.
 * 상세 청크(virtual:cards-catalog-detail)를 처음 호출할 때만 동적 import해 캐시합니다.
 * 아직 어떤 소비 지점도 호출하지 않는 준비 단계 API입니다(card-recommend-catalog-chunk-plan.md
 * 3단계) — `catalogCards`(loadCatalog.ts)는 이 함수와 무관하게 지금과 동일한 전체 필드를 그대로 가집니다.
 *
 * loadCatalog.ts에 바로 추가하지 않고 별도 파일로 둔 이유: loadCatalog.ts 안에 동적 import() 구문이
 * 있으면 실제로 호출되지 않아 트리셰이킹되더라도, 롤업의 청크 분할 판단 자체가 영향을 받아
 * (catalogIndex가 쓰는 eligibility/categoryKeywords 등 무관한 모듈까지 첫 화면 청크로 쪼개짐)
 * 측정상 첫 화면 JS가 수 KB 늘어나는 현상을 빌드로 직접 확인했기 때문입니다.
 */
export async function getCatalogEntryDetail(sourceId: number): Promise<Partial<CatalogEntryDetailFields> | undefined> {
  const { default: detail } = await import("virtual:cards-catalog-detail");
  return detail[sourceId];
}
