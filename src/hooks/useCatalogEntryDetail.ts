import { useEffect, useState } from "react";
import { getCatalogEntryDetail } from "@/lib/catalog/catalogEntryDetail";
import type { CatalogEntryDetailFields } from "@/types/catalog";

export interface CatalogEntryDetailState {
  detail: Partial<CatalogEntryDetailFields> | undefined;
  loading: boolean;
}

interface Resolved {
  sourceId: number | null | undefined;
  detail: Partial<CatalogEntryDetailFields> | undefined;
}

/**
 * 카드 상세 전용 필드(annualFeeText)를 sourceId로 비동기 조회합니다.
 * sourceId가 바뀌거나 컴포넌트가 사라지면 그 전 요청의 결과는 버립니다(레이스 방지).
 * "로딩 중"은 effect 안에서 setState로 즉시 리셋하지 않고, 마지막으로 완료된 조회의
 * sourceId와 지금 요청된 sourceId를 렌더링 중에 비교해 구합니다 — sourceId가 바뀐 순간
 * 다음 렌더부터 바로 loading=true가 되어, 이전 카드의 상세가 새 카드 화면에 잠깐이라도
 * 남아있는 일이 없습니다.
 * 조회가 실패해도 로딩 상태만 끝내고 던지지 않습니다 — 상세 텍스트 한 줄이 없다고
 * 카드 상세·비교 화면 전체가 깨지면 안 되기 때문입니다.
 */
export function useCatalogEntryDetail(sourceId: number | null | undefined): CatalogEntryDetailState {
  const [resolved, setResolved] = useState<Resolved>({ sourceId: undefined, detail: undefined });

  useEffect(() => {
    if (sourceId == null) return;
    let cancelled = false;
    getCatalogEntryDetail(sourceId)
      .then((detail) => {
        if (!cancelled) setResolved({ sourceId, detail });
      })
      .catch(() => {
        if (!cancelled) setResolved({ sourceId, detail: undefined });
      });
    return () => {
      cancelled = true;
    };
  }, [sourceId]);

  if (sourceId == null) return { detail: undefined, loading: false };
  const loading = resolved.sourceId !== sourceId;
  return { detail: loading ? undefined : resolved.detail, loading };
}
