import { useCallback, useEffect, useMemo, useState } from "react";
import { readJson, writeJson } from "@/lib/storage";
import {
  hasAnyMeta,
  migrateMyCardsData,
  normalizeIssuedMonth,
  sanitizeCardMeta,
  type MyCardItem,
  type MyCardMeta,
} from "@/lib/my-cards/myCardMeta";

const STORAGE_KEY = "card-recommend:my-cards";
const STORAGE_META_KEY = "card-recommend:my-cards-meta";
function readStoredState(): { ids: number[]; metaMap: Record<number, MyCardMeta> } {
  const migrated = migrateMyCardsData(readJson(STORAGE_KEY) ?? [], readJson(STORAGE_META_KEY));

  const ids: number[] = [];
  const metaMap: Record<number, MyCardMeta> = {};
  for (const item of migrated) {
    ids.push(item.sourceId);
    const meta = sanitizeCardMeta(item);
    if (hasAnyMeta(meta)) metaMap[item.sourceId] = meta;
  }
  return { ids, metaMap };
}

function writeStoredIds(ids: number[]) {
  writeJson(STORAGE_KEY, ids);
}

function writeStoredMetaMap(metaMap: Record<number, MyCardMeta>) {
  const cleanMap: Record<number, MyCardMeta> = {};
  for (const [key, val] of Object.entries(metaMap)) {
    const id = parseInt(key, 10);
    const sanitized = sanitizeCardMeta(val);
    if (Number.isInteger(id) && id > 0 && hasAnyMeta(sanitized)) cleanMap[id] = sanitized;
  }
  writeJson(STORAGE_META_KEY, Object.keys(cleanMap).length > 0 ? cleanMap : null);
}

/**
 * 카탈로그 카드(sourceId) 및 카드별 메타데이터(발급월, 연회비 청구월, 유효기간)를
 * "내 카드"로 담아 localStorage에 저장합니다.
 * 레거시 number[] 포맷과 하위 호환되며 브라우저 탭 간 동기화를 지원합니다.
 */
export function useMyCards() {
  const [ids, setIds] = useState<number[]>(() => readStoredState().ids);
  const [metaMap, setMetaMap] = useState<Record<number, MyCardMeta>>(
    () => readStoredState().metaMap,
  );

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY || e.key === STORAGE_META_KEY) {
        const nextState = readStoredState();
        setIds(nextState.ids);
        setMetaMap(nextState.metaMap);
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const items: MyCardItem[] = useMemo(() => {
    return ids.map((sourceId) => ({
      sourceId,
      ...(metaMap[sourceId] ?? {}),
    }));
  }, [ids, metaMap]);

  const getCardMeta = useCallback(
    (sourceId: number): MyCardMeta => {
      return metaMap[sourceId] ?? {};
    },
    [metaMap],
  );

  const updateCardMeta = useCallback(
    (sourceId: number, patch: Partial<MyCardMeta>) => {
      setMetaMap((prev) => {
        const current = prev[sourceId] ?? {};
        const merged: Partial<MyCardMeta> = {
          ...current,
          ...patch,
        };

        // 발급월이 새로 입력되었고 연회비 청구월이 아직 설정되지 않은 경우 발급월의 월(month)로 자동 추론
        if (
          patch.issuedMonth !== undefined &&
          !("annualFeeMonth" in patch) &&
          current.annualFeeMonth === undefined
        ) {
          const normalizedIssued = normalizeIssuedMonth(patch.issuedMonth);
          if (normalizedIssued) {
            const monthPart = parseInt(normalizedIssued.split("-")[1], 10);
            if (monthPart >= 1 && monthPart <= 12) {
              merged.annualFeeMonth = monthPart;
            }
          }
        }

        const sanitized = sanitizeCardMeta(merged);
        const next = { ...prev };

        if (hasAnyMeta(sanitized)) next[sourceId] = sanitized;
        else delete next[sourceId];

        writeStoredMetaMap(next);
        return next;
      });
    },
    [],
  );

  const add = useCallback((sourceId: number, initialMeta?: Partial<MyCardMeta>) => {
    setIds((prev) => {
      if (prev.includes(sourceId)) return prev;
      const next = [...prev, sourceId];
      writeStoredIds(next);
      return next;
    });
    if (initialMeta) {
      updateCardMeta(sourceId, initialMeta);
    }
  }, [updateCardMeta]);

  const remove = useCallback((sourceId: number) => {
    setIds((prev) => {
      const next = prev.filter((id) => id !== sourceId);
      writeStoredIds(next);
      return next;
    });
    setMetaMap((prev) => {
      if (!(sourceId in prev)) return prev;
      const next = { ...prev };
      delete next[sourceId];
      writeStoredMetaMap(next);
      return next;
    });
  }, []);

  const toggle = useCallback((sourceId: number) => {
    setIds((prev) => {
      const next = prev.includes(sourceId)
        ? prev.filter((id) => id !== sourceId)
        : [...prev, sourceId];
      writeStoredIds(next);
      return next;
    });
  }, []);

  const has = useCallback((sourceId: number) => ids.includes(sourceId), [ids]);

  const importIds = useCallback(
    (
      newIds: number[],
      mode: "merge" | "overwrite" = "merge",
      importedItems?: MyCardItem[],
    ) => {
      let affectedCount = 0;
      setIds((prev) => {
        let next: number[];
        if (mode === "overwrite") {
          next = Array.from(new Set(newIds));
          affectedCount = next.length;
        } else {
          const set = new Set(prev);
          newIds.forEach((id) => set.add(id));
          next = Array.from(set);
          affectedCount = next.length - prev.length;
        }
        writeStoredIds(next);
        return next;
      });

      if (Array.isArray(importedItems) && importedItems.length > 0) {
        setMetaMap((prev) => {
          const base = mode === "overwrite" ? {} : { ...prev };
          for (const item of importedItems) {
            const sanitized = sanitizeCardMeta(item);
            if (hasAnyMeta(sanitized)) {
              base[item.sourceId] = {
                ...(base[item.sourceId] ?? {}),
                ...sanitized,
              };
            }
          }
          writeStoredMetaMap(base);
          return base;
        });
      } else if (mode === "overwrite") {
        setMetaMap({});
        writeJson(STORAGE_META_KEY, null);
      }

      return affectedCount;
    },
    [],
  );

  const clear = useCallback(() => {
    setIds([]);
    setMetaMap({});
    writeStoredIds([]);
    writeJson(STORAGE_META_KEY, null);
  }, []);

  return {
    ids,
    items,
    getCardMeta,
    updateCardMeta,
    add,
    remove,
    toggle,
    has,
    importIds,
    clear,
  };
}

/** useMyCards가 돌려주는 내 카드 상태와 조작 함수 묶음 */
export type MyCards = ReturnType<typeof useMyCards>;
