/**
 * 카드 정보 기준일(카탈로그를 마지막으로 수집한 날).
 * 카드 혜택은 자주 바뀌므로 화면에 기준일을 알리고, 오래되면 확인을 권합니다.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
/** 이 기간보다 오래되면 "정보가 바뀌었을 수 있음"을 강조합니다. */
export const STALE_AFTER_DAYS = 90;

export const catalogFetchedAt: Date | null = __CATALOG_FETCHED_AT__ ? new Date(__CATALOG_FETCHED_AT__) : null;

/** 한국 시간 기준 "2026.08.20" 형식 */
export function formatCatalogDate(date: Date): string {
  const parts = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}.${get("month")}.${get("day")}`;
}

export function catalogAgeDays(fetchedAt: Date, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - fetchedAt.getTime()) / DAY_MS));
}

export function isCatalogStale(fetchedAt: Date, now: Date = new Date()): boolean {
  return catalogAgeDays(fetchedAt, now) > STALE_AFTER_DAYS;
}
