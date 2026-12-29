/**
 * 카드 카탈로그(data/catalog/cards-catalog.json)를 번들에 넣기 전에 줄이고, 앱에서 다시 펼칩니다.
 *
 * 원본에는 화면에서 쓰지 않거나 다른 값으로 만들 수 있는 필드가 많아 번들의 약 30%를 차지합니다.
 * - fetchedAt: 카드마다의 수집 시각. 화면에는 가장 늦은 시각 하나만 "기준일"로 쓰므로(latestFetchedAt) 뺍니다.
 * - sourceUrl: 항상 카드고릴라 상세 주소 + sourceId 이므로 sourceId로 다시 만듭니다.
 * - imageUrl: 모두 같은 CDN 주소로 시작하므로 앞부분을 떼고 경로만 남깁니다.
 * - performanceStandard: 전월실적 구간(spendTiers)으로 다시 만들 수 있으면 뺍니다. 실적 조건이 없는 카드는 빈 구간([])으로 표시합니다.
 *
 * 빌드 플러그인(vite.config.ts)이 compactCatalog를, 앱(loadCatalog)이 expandCatalogEntry를 사용합니다.
 * 이 파일은 vite.config.ts에서도 불러오므로 경로 별칭(@/)을 쓰지 않습니다.
 */
import type { CatalogEntry, CatalogEntryDetailFields } from "../../types/catalog.ts";
import { describeSpendTiers } from "./performanceText.ts";

export const CARD_DETAIL_URL_PREFIX = "https://www.card-gorilla.com/card/detail/";
export const CARD_IMAGE_URL_PREFIX = "https://d1c5n4ri2guedi.cloudfront.net/";

/** 번들에 들어가는 줄인 카드 항목. imageUrl은 CDN 주소를 뗀 경로입니다(다른 주소면 그대로). */
export type CompactCatalogEntry = Omit<CatalogEntry, "sourceUrl"> & { sourceUrl?: string };

interface RawCatalogEntry extends CatalogEntry {
  fetchedAt?: string;
}

/** 카탈로그에서 가장 늦은 수집 시각(ISO 문자열). 화면의 "카드 정보 기준일"에 씁니다. */
export function latestFetchedAt(entries: { fetchedAt?: string }[]): string | null {
  let latest: string | null = null;
  for (const { fetchedAt } of entries) {
    if (fetchedAt && !Number.isNaN(Date.parse(fetchedAt)) && (!latest || fetchedAt > latest)) latest = fetchedAt;
  }
  return latest;
}

export function compactCatalogEntry({ fetchedAt: _fetchedAt, sourceUrl, imageUrl, ...rest }: RawCatalogEntry): CompactCatalogEntry {
  const compact: CompactCatalogEntry = { ...rest };
  // 규칙과 다른 상세 주소만 남깁니다.
  if (sourceUrl !== `${CARD_DETAIL_URL_PREFIX}${rest.sourceId}`) compact.sourceUrl = sourceUrl;
  if (imageUrl) {
    compact.imageUrl = imageUrl.startsWith(CARD_IMAGE_URL_PREFIX) ? imageUrl.slice(CARD_IMAGE_URL_PREFIX.length) : imageUrl;
  }
  // 구간으로 다시 만들 수 있는 실적 문구는 뺍니다.
  const tiers = rest.spendTiers ?? [];
  if (rest.performanceStandard && rest.performanceStandard === describeSpendTiers(tiers)) {
    delete compact.performanceStandard;
    compact.spendTiers = tiers;
  }
  return compact;
}

export function compactCatalog(entries: RawCatalogEntry[]): CompactCatalogEntry[] {
  return entries.map(compactCatalogEntry);
}

/** 상세 전용 필드만 뺀 줄인 카드 항목(목록/검색/인덱싱에 필요한 범위). */
export type CompactCatalogEntryCore = Omit<CompactCatalogEntry, keyof CatalogEntryDetailFields>;

/**
 * 줄인 카탈로그를 "core"(목록/검색/인덱싱용, 상세 전용 필드 제외)와
 * "detail"(sourceId로 찾는 상세 전용 필드 모음)로 나눕니다.
 * 아직 어디서도 소비하지 않는 준비 단계 함수입니다(card-recommend-catalog-chunk-plan.md 1단계) —
 * 4단계(상세 필드 비동기 병합)가 실제로 소비 지점을 전환하기 전까지는 번들 크기에 영향이 없습니다.
 */
export function splitCatalogForBundle(entries: CompactCatalogEntry[]): {
  core: CompactCatalogEntryCore[];
  detail: Record<number, Partial<CatalogEntryDetailFields>>;
} {
  const core: CompactCatalogEntryCore[] = [];
  const detail: Record<number, Partial<CatalogEntryDetailFields>> = {};
  for (const { annualFeeText, categoryCaps, sourceUrl, ...rest } of entries) {
    core.push(rest);
    detail[rest.sourceId] = { annualFeeText, categoryCaps, sourceUrl };
  }
  return { core, detail };
}

export function expandCatalogEntry(entry: CompactCatalogEntry): CatalogEntry {
  const { imageUrl, spendTiers, ...rest } = entry;
  return {
    ...rest,
    // 빈 구간([])은 "실적 조건 없음"을 뜻하는 표시이므로 문구만 다시 만들고 구간은 없앱니다.
    ...(spendTiers?.length ? { spendTiers } : {}),
    ...(spendTiers && entry.performanceStandard === undefined ? { performanceStandard: describeSpendTiers(spendTiers) } : {}),
    sourceUrl: entry.sourceUrl ?? `${CARD_DETAIL_URL_PREFIX}${entry.sourceId}`,
    imageUrl: imageUrl && !/^https?:\/\//.test(imageUrl) ? `${CARD_IMAGE_URL_PREFIX}${imageUrl}` : imageUrl,
  };
}
