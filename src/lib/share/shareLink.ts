import type { Category, SpendingProfile } from "@/types/card";
import {
  getInitialSpending,
  readStoredSpending,
  sanitizeSpending,
  writeStoredSpending,
} from "@/lib/spending/spendingProfile";
import { readJson, writeJson } from "@/lib/storage";
import { parseShareHash, type ShareState } from "@/lib/share/urlState";

/** 공유 링크로 지출이 바뀌기 직전의 내 지출 프로필 백업 */
export const SPENDING_BACKUP_KEY = "card-recommend:spending-before-share";

export interface ConsumedShareLink extends ShareState {
  /** 공유 지출로 덮어쓰기 전에 백업해 둔 내 지출이 있는지 */
  hasSpendingBackup: boolean;
}

const hasAnySpend = (profile: SpendingProfile) => Object.values(profile).some((v) => v > 0);

/**
 * 앱 시작 시 주소의 공유 해시를 한 번만 읽어 적용합니다.
 * - 공유 지출이 있으면 현재 내 지출을 백업한 뒤 저장소에 반영합니다(시뮬레이터가 마운트되며 읽음).
 * - 새로고침 시 다시 덮어쓰지 않도록 해시는 주소창에서 제거합니다.
 */
export function consumeShareLink(
  categories: Category[],
  isValidCardId: (id: number) => boolean,
  win: Window | undefined = typeof window !== "undefined" ? window : undefined,
): ConsumedShareLink | null {
  if (!win) return null;
  const parsed = parseShareHash(win.location.hash, {
    categoryIds: categories.map((c) => c.id),
    isValidCardId,
  });
  if (!parsed) return null;

  let hasSpendingBackup = false;
  if (parsed.spending) {
    const current = readStoredSpending(categories);
    // 저장 공간 부족 등으로 백업에 실패해도 공유 지출은 그대로 적용합니다.
    if (hasAnySpend(current)) hasSpendingBackup = writeJson(SPENDING_BACKUP_KEY, current);
    writeStoredSpending({ ...getInitialSpending(categories), ...parsed.spending });
  }

  try {
    win.history.replaceState(null, "", win.location.pathname + win.location.search);
  } catch {
    // history API를 쓸 수 없는 환경은 무시
  }

  return { ...parsed, hasSpendingBackup };
}

/** 백업해 둔 내 지출을 꺼내고 백업은 삭제합니다. */
export function takeSpendingBackup(categories: Category[]): SpendingProfile | null {
  const backup = readJson(SPENDING_BACKUP_KEY);
  writeJson(SPENDING_BACKUP_KEY, null);
  return sanitizeSpending(backup, categories);
}
