import type { CatalogEntry } from "@/types/catalog";
import catalogJson from "@data/catalog/cards-catalog.json";
import { expandCatalogEntry, type CompactCatalogEntry } from "@/lib/catalog/catalogCompaction";
import categoriesJson from "@data/categories.json";
import type { Category } from "@/types/card";

export const categories: Category[] = categoriesJson as Category[];

/** 지출·혜택 카테고리 ID 목록 (안정된 참조) */
export const categoryIds: readonly string[] = categories.map((c) => c.id);

/** 카테고리 ID를 사람이 읽는 라벨로 변환한다. 미등록 ID는 원본 값을 그대로 반환. */
export const getCategoryLabel = (categoryList: Category[], id: string): string =>
  categoryList.find((c) => c.id === id)?.label ?? id;

// 빌드 시 줄여서 번들에 넣은 카탈로그(vite.config.ts의 compactCatalogPlugin)를 원래 모양으로 펼칩니다.
// 이름이 비어있는 항목(사이트맵 오탐 등)은 카드 목록에서 제외합니다.
export const catalogCards: CatalogEntry[] = (catalogJson as unknown as CompactCatalogEntry[])
  .filter((entry) => entry.name.trim().length > 0)
  .map(expandCatalogEntry);

export const catalogIssuers: string[] = Array.from(
  new Set(catalogCards.map((c) => c.issuer).filter(Boolean)),
).sort((a, b) => a.localeCompare(b, "ko"));

export const catalogTypes: string[] = Array.from(
  new Set(catalogCards.map((c) => c.category).filter(Boolean)),
).sort((a, b) => a.localeCompare(b, "ko"));

/**
 * 연회비와 혜택 요약이 모두 비어있는 카드는 카드고릴라에서 기본정보조차 채워지지 않은
 * 상태로, 실제로 신청 가능한 카드인지 확인이 어렵습니다. "만들 수 없는 카드"의 근사치로 취급합니다.
 */
export function isInfoInsufficient(entry: CatalogEntry): boolean {
  const hasFee = entry.annualFee !== undefined;
  const hasSummary = Boolean(entry.benefitSummary?.trim());
  return !hasFee && !hasSummary;
}

/** 카드사 공식 전월실적 기준이 수집되지 않은 카드에 표시할 문구 */
const UNVERIFIED_PERFORMANCE_LABEL = "카드사 확인 필요";

/**
 * 전월실적 기준 표시 문구. 수집된 기준이 없으면 추정값을 사실처럼 보이지 않도록
 * "카드사 확인 필요"를 반환합니다.
 */
export function formatPerformanceStandard(entry: Pick<CatalogEntry, "performanceStandard">): string {
  return entry.performanceStandard?.trim() || UNVERIFIED_PERFORMANCE_LABEL;
}

/**
 * 혜택 항목을 나누는 쉼표. "1,500원당"처럼 숫자 사이의 천 단위 구분 쉼표(숫자 뒤 + 정확히 세 자리 숫자)는 제외합니다.
 */
const BENEFIT_ITEM_COMMA = /(?<!\d),\s*|,(?!\d{3}(?!\d))\s*/;

/**
 * 혜택 내용을 담은 항목인지 판단하는 단어. 이런 단어가 없는 조각("CGV", "편의점")은
 * "CGV, 롯데시네마 5,000원 할인"처럼 가맹점을 쉼표로 늘어놓은 목록의 일부입니다.
 */
const BENEFIT_WORD =
  /할인|적립|캐시백|%|\d원|무료|제공|면제|마일|포인트|서비스|혜택|라운지|보험|\/L|리터|환급|지원|바우처|선택|이용|할부|증정|가능|우대|충전|\d+P\b/;

/**
 * 혜택 요약 문자열을 혜택 항목 배열로 나눕니다.
 * - 천 단위 구분 쉼표("1,500원")에서는 나누지 않습니다.
 * - 혜택 단어가 없는 가맹점 이름은 뒤 항목에 붙여 "CGV, 롯데시네마 5,000원 할인"을 한 항목으로 유지합니다.
 */
export function splitBenefitSummary(summary?: string): string[] {
  if (!summary) return [];
  const pieces = summary
    .split(BENEFIT_ITEM_COMMA)
    .map((piece) => piece.trim())
    .filter(Boolean);

  const items: string[] = [];
  let merchants: string[] = [];
  pieces.forEach((piece, index) => {
    const isLast = index === pieces.length - 1;
    if (!isLast && !BENEFIT_WORD.test(piece)) {
      merchants.push(piece);
      return;
    }
    items.push([...merchants, piece].join(", "));
    merchants = [];
  });
  return items;
}

const catalogBySourceId = new Map(catalogCards.map((entry) => [entry.sourceId, entry]));

/** 카탈로그 카드 고유 번호(sourceId)로 항목을 찾습니다. */
export function findCatalogEntry(sourceId: number): CatalogEntry | undefined {
  return catalogBySourceId.get(sourceId);
}

/** 시뮬레이터용 Card id("catalog-<sourceId>")로 원본 카탈로그 항목을 찾습니다. */
export function findCatalogEntryByCardId(cardId: string): CatalogEntry | undefined {
  const match = /^catalog-(\d+)$/.exec(cardId);
  if (!match) return undefined;
  return catalogBySourceId.get(Number(match[1]));
}
