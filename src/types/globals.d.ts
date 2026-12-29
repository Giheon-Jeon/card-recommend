/** 카드 카탈로그를 수집한 가장 늦은 시각(ISO). vite.config.ts의 define으로 빌드 때 넣습니다. */
declare const __CATALOG_FETCHED_AT__: string | null;

/** 카드 카탈로그 장수(이름이 있는 카드만). vite.config.ts의 define으로 빌드 때 넣습니다. */
declare const __CATALOG_CARD_COUNT__: number;

/**
 * 상세 전용 필드(annualFeeText/categoryCaps/sourceUrl)만 sourceId로 찾아 담은 가상 모듈.
 * vite.config.ts의 compactCatalogPlugin이 resolveId/load로 제공합니다.
 */
declare module "virtual:cards-catalog-detail" {
  import type { CatalogEntryDetailFields } from "@/types/catalog";
  const detail: Record<number, Partial<CatalogEntryDetailFields>>;
  export default detail;
}
