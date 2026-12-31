import type { CatalogEntryDetailFields } from "@/types/catalog";

/**
 * 상세 전용 필드(annualFeeText)를 sourceId로 비동기 조회합니다.
 * 상세 청크(virtual:cards-catalog-detail)를 처음 호출할 때만 동적 import해 모듈 캐시에
 * 올려두고, 이후 호출은 같은 모듈을 재사용합니다. CardDetailModal·CardComparisonModal이
 * useCatalogEntryDetail 훅을 통해 호출합니다. `catalogCards`(loadCatalog.ts)는 이 함수와
 * 무관하게 annualFeeText를 제외한 모든 필드(categoryCaps 포함)를 동기적으로 그대로 가집니다 —
 * categoryCaps는 혜택 금액 계산에 쓰여 비동기로 미루면 시뮬레이터·추천 결과가 흔들리므로
 * core에 남겼습니다(card-recommend-catalog-chunk-plan.md 4단계, catalogCompaction.ts 참고).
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
