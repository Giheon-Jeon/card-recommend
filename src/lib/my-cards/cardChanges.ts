import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import type { CatalogEntry } from "@/types/catalog";
import { findCatalogEntry } from "@/lib/catalog/loadCatalog";
import { isPlainObject, readJson, writeJson } from "@/lib/storage";

/**
 * 내 카드 정보 변경 알림.
 * 카드를 처음 본 순간(또는 마지막으로 "확인했어요"를 누른 순간)의 정보를 브라우저에 기억해 두고,
 * 카탈로그가 갱신되어 연회비·혜택·실적 기준이 바뀌거나 단종되거나 카탈로그에서 사라지면 알려 줍니다.
 */
export const CARD_SNAPSHOT_STORAGE_KEY = "card-recommend:my-card-snapshots";

/** 비교에 쓰는 카드 정보 */
export interface CardSnapshot {
  name: string;
  annualFee?: number;
  benefitSummary?: string;
  performanceStandard?: string;
  discontinued?: boolean;
  /** 카탈로그에서 사라진 것을 이미 확인함 */
  removed?: boolean;
}

export type CardChangeDetail =
  | { type: "annualFee"; before?: number; after?: number }
  | { type: "benefit"; before?: string; after?: string }
  | { type: "performance"; before?: string; after?: string }
  | { type: "discontinued" }
  | { type: "removed" };

export interface CardChange {
  sourceId: number;
  name: string;
  details: CardChangeDetail[];
}

export type SnapshotMap = Record<number, CardSnapshot>;

export function snapshotOf(entry: CatalogEntry): CardSnapshot {
  return {
    name: entry.name,
    annualFee: entry.annualFee,
    benefitSummary: entry.benefitSummary,
    performanceStandard: entry.performanceStandard,
    discontinued: entry.discontinued || undefined,
  };
}

const normalizeText = (text?: string) => text?.replace(/\s+/g, " ").trim() || undefined;

/** 기억해 둔 정보와 지금 카탈로그를 비교합니다. 처음 보는 카드는 비교할 기준이 없으므로 변경 없음으로 봅니다. */
export function diffCard(snapshot: CardSnapshot, current: CatalogEntry | undefined): CardChangeDetail[] {
  if (!current) return snapshot.removed ? [] : [{ type: "removed" }];
  const details: CardChangeDetail[] = [];
  if (current.discontinued && !snapshot.discontinued) details.push({ type: "discontinued" });
  if (current.annualFee !== snapshot.annualFee) {
    details.push({ type: "annualFee", before: snapshot.annualFee, after: current.annualFee });
  }
  // 실적 기준을 처음 수집한 경우(이전에 없음)는 변경이 아니라 정보 추가이므로 알리지 않습니다.
  if (snapshot.performanceStandard !== undefined && snapshot.performanceStandard !== current.performanceStandard) {
    details.push({ type: "performance", before: snapshot.performanceStandard, after: current.performanceStandard });
  }
  if (normalizeText(snapshot.benefitSummary) !== normalizeText(current.benefitSummary)) {
    details.push({ type: "benefit", before: snapshot.benefitSummary, after: current.benefitSummary });
  }
  return details;
}

export function detectCardChanges(
  ids: number[],
  snapshots: SnapshotMap,
  lookup: (sourceId: number) => CatalogEntry | undefined = findCatalogEntry,
): CardChange[] {
  const changes: CardChange[] = [];
  for (const sourceId of ids) {
    const snapshot = snapshots[sourceId];
    if (!snapshot) continue;
    const details = diffCard(snapshot, lookup(sourceId));
    if (details.length > 0) changes.push({ sourceId, name: snapshot.name, details });
  }
  return changes;
}

/**
 * 내 카드 목록에 맞춰 기억해 둔 정보를 정리합니다.
 * - 처음 담은 카드는 지금 정보를 기준으로 기억합니다.
 * - 내 카드에서 뺀 카드의 정보는 지웁니다.
 * - acknowledge에 넣은 카드는 지금 정보로 다시 기억합니다(사라진 카드는 확인했다고 표시).
 */
export function syncSnapshots(
  ids: number[],
  snapshots: SnapshotMap,
  acknowledge: number[] = [],
  lookup: (sourceId: number) => CatalogEntry | undefined = findCatalogEntry,
): SnapshotMap {
  const next: SnapshotMap = {};
  for (const sourceId of ids) {
    const previous = snapshots[sourceId];
    const current = lookup(sourceId);
    if (previous && !acknowledge.includes(sourceId)) next[sourceId] = previous;
    else if (current) next[sourceId] = snapshotOf(current);
    else if (previous) next[sourceId] = { ...previous, removed: true };
  }
  return next;
}

export function sanitizeSnapshots(raw: unknown): SnapshotMap {
  if (!isPlainObject(raw)) return {};
  const result: SnapshotMap = {};
  for (const [key, value] of Object.entries(raw)) {
    const id = Number(key);
    if (!Number.isInteger(id) || !isPlainObject(value) || typeof value.name !== "string") continue;
    result[id] = {
      name: value.name,
      annualFee: typeof value.annualFee === "number" ? value.annualFee : undefined,
      benefitSummary: typeof value.benefitSummary === "string" ? value.benefitSummary : undefined,
      performanceStandard: typeof value.performanceStandard === "string" ? value.performanceStandard : undefined,
      discontinued: value.discontinued === true || undefined,
      removed: value.removed === true || undefined,
    };
  }
  return result;
}

// 앱 머리글(탭 배지)과 내 카드 화면이 같은 값을 보도록 작은 저장소로 공유합니다.
const listeners = new Set<() => void>();
let cache: SnapshotMap | null = null;

function readSnapshots(): SnapshotMap {
  cache ??= sanitizeSnapshots(readJson(CARD_SNAPSHOT_STORAGE_KEY));
  return cache;
}

function writeSnapshots(next: SnapshotMap) {
  cache = next;
  writeJson(CARD_SNAPSHOT_STORAGE_KEY, Object.keys(next).length > 0 ? next : null);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === CARD_SNAPSHOT_STORAGE_KEY) {
      cache = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** 테스트에서 저장소를 비운 뒤 캐시를 버릴 때 씁니다. */
export function resetCardSnapshotCache() {
  cache = null;
}

const sameKeys = (a: SnapshotMap, b: SnapshotMap) => {
  const ak = Object.keys(a);
  return ak.length === Object.keys(b).length && ak.every((k) => k in b);
};

/** 내 카드 목록의 정보 변경과, 확인 처리 함수를 돌려줍니다. */
export function useCardChanges(ids: number[]) {
  const snapshots = useSyncExternalStore(subscribe, readSnapshots, readSnapshots);

  // 새로 담은 카드는 기준 정보를 기억하고, 뺀 카드는 지웁니다.
  useEffect(() => {
    const synced = syncSnapshots(ids, snapshots);
    if (!sameKeys(synced, snapshots)) writeSnapshots(synced);
  }, [ids, snapshots]);

  const changes = useMemo(() => detectCardChanges(ids, snapshots), [ids, snapshots]);

  const acknowledge = useCallback(
    (sourceIds?: number[]) => writeSnapshots(syncSnapshots(ids, readSnapshots(), sourceIds ?? ids)),
    [ids],
  );

  return { changes, acknowledge };
}
