/**
 * 내 카드 목록 JSON 백업: 내보내기, 불러올 때 검증, 파일 다운로드.
 */
import { categories } from "@/lib/catalog/loadCatalog";
import { sanitizeCustomCards, type CustomCard } from "@/lib/my-cards/customCards";
import { hasAnyMeta, migrateMyCardsData, type MyCardItem } from "@/lib/my-cards/myCardMeta";

export interface MyCardsBackupData {
  version: 1;
  exportedAt: string;
  cardCount: number;
  cardIds: number[];
  items?: MyCardItem[];
  /** 직접 등록한 커스텀 카드 (#142, 선택) */
  customCards?: CustomCard[];
}

export type ValidateBackupResult =
  | { success: true; cardIds: number[]; count: number; items?: MyCardItem[]; customCards?: CustomCard[] }
  | { success: false; error: string };

export function exportMyCards(ids: number[], items?: MyCardItem[], customCards?: CustomCard[]): string {
  const hasMetadata = Array.isArray(items) && items.some(hasAnyMeta);

  const data: MyCardsBackupData = {
    version: 1,
    exportedAt: new Date().toISOString(),
    cardCount: ids.length,
    cardIds: [...ids],
    ...(hasMetadata ? { items: items!.map((item) => ({ ...item })) } : {}),
    ...(customCards && customCards.length > 0 ? { customCards: customCards.map((card) => ({ ...card })) } : {}),
  };
  return JSON.stringify(data, null, 2);
}

export function parseAndValidateMyCardsBackup(rawJson: string): ValidateBackupResult {
  if (!rawJson || !rawJson.trim()) {
    return { success: false, error: "파일 내용이 비어 있습니다." };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { success: false, error: "올바른 JSON 형식이 아닙니다." };
  }

  let rawIds: unknown;
  let rawItems: unknown;
  const customCards =
    parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? sanitizeCustomCards((parsed as { customCards?: unknown }).customCards, categories.map((c) => c.id))
      : [];
  const customPart = customCards.length > 0 ? { customCards } : {};

  if (Array.isArray(parsed)) {
    // 배열 원소가 MyCardItem 형태인지 확인
    if (parsed.length > 0 && typeof parsed[0] === "object" && parsed[0] !== null && "sourceId" in parsed[0]) {
      rawItems = parsed;
      rawIds = parsed.map((entry) =>
        entry && typeof entry === "object" && "sourceId" in entry
          ? (entry as { sourceId: unknown }).sourceId
          : entry,
      );
    } else {
      rawIds = parsed;
    }
  } else if (parsed && typeof parsed === "object") {
    const obj = parsed as { cardIds?: unknown; items?: unknown };
    if ("cardIds" in obj) {
      rawIds = obj.cardIds;
      rawItems = obj.items;
    } else if (Array.isArray(obj.items)) {
      rawItems = obj.items;
      rawIds = obj.items.map((entry) =>
        entry && typeof entry === "object" && "sourceId" in entry
          ? (entry as { sourceId: unknown }).sourceId
          : entry,
      );
    } else {
      return { success: false, error: "내 카드 백업 스키마와 일치하지 않는 형식입니다." };
    }
  } else {
    return { success: false, error: "내 카드 백업 스키마와 일치하지 않는 형식입니다." };
  }

  if (!Array.isArray(rawIds)) {
    return { success: false, error: "카드 목록(cardIds)이 배열 형식이 아닙니다." };
  }

  if (rawIds.length === 0) {
    if (customCards.length > 0) {
      return { success: true, cardIds: [], count: 0, ...customPart };
    }
    return { success: false, error: "백업 파일에 저장된 카드 목록이 없습니다." };
  }

  const validIds: number[] = [];
  for (let i = 0; i < rawIds.length; i++) {
    const item = rawIds[i];
    if (typeof item !== "number" || !Number.isInteger(item) || item <= 0) {
      return { success: false, error: `유효하지 않은 카드 ID(${String(item)})가 포함되어 있습니다.` };
    }
    validIds.push(item);
  }

  const uniqueIds = Array.from(new Set(validIds));

  if (Array.isArray(rawItems)) {
    const migratedItems = migrateMyCardsData({ cardIds: uniqueIds, items: rawItems });
    return {
      success: true,
      cardIds: uniqueIds,
      count: uniqueIds.length,
      items: migratedItems,
      ...customPart,
    };
  }

  return { success: true, cardIds: uniqueIds, count: uniqueIds.length, ...customPart };
}

export function downloadMyCardsBackup(ids: number[], items?: MyCardItem[], customCards?: CustomCard[]) {
  const jsonString = exportMyCards(ids, items, customCards);
  const blob = new Blob([jsonString], { type: "application/json;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const dateStr = new Date().toISOString().slice(0, 10);
  const a = document.createElement("a");
  a.href = url;
  a.download = `my-cards-backup-${dateStr}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // 일부 브라우저는 click 직후 즉시 revoke하면 다운로드가 취소되므로 다음 태스크로 미룹니다.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
