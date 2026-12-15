import { CalendarClock } from "lucide-react";
import { catalogFetchedAt, formatCatalogDate, isCatalogStale } from "@/lib/catalog/catalogFreshness";

/** 카드 정보 기준일 안내. 오래되면(90일 초과) 신청 전 확인을 권하는 문구로 바뀝니다. */
export function CatalogFreshnessNote({ now = new Date() }: { now?: Date }) {
  if (!catalogFetchedAt) return null;
  const date = formatCatalogDate(catalogFetchedAt);
  const stale = isCatalogStale(catalogFetchedAt, now);

  return (
    <p
      data-testid="catalog-freshness"
      className={`flex items-center gap-1 text-xs ${stale ? "text-mark-ink" : "text-ink-subtle"}`}
    >
      <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        카드 정보 <time dateTime={catalogFetchedAt.toISOString()}>{date}</time> 기준
        {stale ? " · 이후 바뀐 혜택이 있을 수 있으니 신청 전 카드사에서 확인하세요" : " · 출처 카드고릴라"}
      </span>
    </p>
  );
}
