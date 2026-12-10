import type { SpendingProfile } from "@/types/card";

/**
 * [Issue #146] 시뮬레이션 상태(탭·지출 프로필·비교 카드)를 URL 해시로 직렬화/복원합니다.
 *
 * 형식: #tab=simulator&spend=cafe.50000_transport.120000&compare=1_2_3&ratio=1
 * - 해시(#)는 서버로 전송되지 않으므로 지출 정보가 접속 로그에 남지 않습니다.
 * - 복원은 허용 목록(탭 이름·카테고리 ID·카드 ID) 기반으로만 수행해
 *   비정상 문자열, 음수·NaN, 프로토타입 오염 키(__proto__ 등)를 모두 무시합니다.
 */

export const SHARE_TABS = ["gallery", "myCards", "simulator"] as const;
export type ShareTab = (typeof SHARE_TABS)[number];

export interface ShareState {
  tab?: ShareTab;
  spending?: SpendingProfile;
  compare?: number[];
  /** true면 실제 금액이 아닌 비율(총액 RATIO_BASE_TOTAL 기준) 지출 */
  ratioOnly?: boolean;
}

/** 해시 최대 길이: 비정상적으로 긴 입력은 파싱하지 않음 */
export const MAX_HASH_LENGTH = 1000;
/** 카테고리별 지출 상한 (1억원) */
export const MAX_SPEND_AMOUNT = 100_000_000;
/** 비교 카드 최대 수 */
export const MAX_COMPARE_IDS = 3;
/** 비율 공유 시 환산 기준 총액 */
export const RATIO_BASE_TOTAL = 1_000_000;

/** 지출 항목 조각 최대 처리 수 (정상 입력은 카테고리 수 이하, 잘못된 조각이 섞여도 뒤의 정상 항목을 살리도록 여유 있게) */
const MAX_SPEND_PARTS = 40;
const CATEGORY_ID_PATTERN = /^[a-zA-Z][a-zA-Z0-9]{0,31}$/;
const AMOUNT_PATTERN = /^\d{1,9}$/;
const CARD_ID_PATTERN = /^\d{1,7}$/;

export interface ParseShareOptions {
  /** 허용되는 지출 카테고리 ID 목록 */
  categoryIds: readonly string[];
  /** 비교 카드 ID가 실제 카탈로그에 있는지 확인 */
  isValidCardId?: (id: number) => boolean;
}

function isShareTab(value: string | null): value is ShareTab {
  return value !== null && (SHARE_TABS as readonly string[]).includes(value);
}

/** 지출 프로필을 비율(총액 RATIO_BASE_TOTAL 기준, 천원 단위 반올림)로 환산합니다. */
export function toRatioSpending(spending: SpendingProfile): SpendingProfile {
  const entries = Object.entries(spending).filter(([, v]) => Number.isFinite(v) && v > 0);
  const total = entries.reduce((sum, [, v]) => sum + v, 0);
  if (total <= 0) return {};
  const result: SpendingProfile = {};
  for (const [id, value] of entries) {
    result[id] = Math.round(((value / total) * RATIO_BASE_TOTAL) / 1000) * 1000;
  }
  return result;
}

/** 공유 상태를 해시 문자열(# 포함)로 직렬화합니다. 0원 카테고리는 생략합니다. */
export function serializeShareState(state: ShareState): string {
  const params: string[] = [];

  if (state.tab && isShareTab(state.tab)) {
    params.push(`tab=${state.tab}`);
  }

  if (state.spending) {
    const parts = Object.entries(state.spending)
      .filter(([id, v]) => CATEGORY_ID_PATTERN.test(id) && Number.isFinite(v) && v > 0)
      .map(([id, v]) => `${id}.${Math.min(MAX_SPEND_AMOUNT, Math.floor(v))}`);
    if (parts.length > 0) {
      params.push(`spend=${parts.join("_")}`);
    }
  }

  if (state.compare && state.compare.length > 0) {
    const ids = Array.from(new Set(state.compare.filter((id) => Number.isInteger(id) && id > 0))).slice(
      0,
      MAX_COMPARE_IDS,
    );
    if (ids.length > 0) params.push(`compare=${ids.join("_")}`);
  }

  if (state.ratioOnly) {
    params.push("ratio=1");
  }

  return params.length > 0 ? `#${params.join("&")}` : "";
}

/**
 * 해시 문자열을 안전하게 파싱합니다. 공유 파라미터가 하나도 없으면 null을 반환합니다.
 * 잘못된 값은 해당 항목만 버리고 나머지는 살립니다.
 */
export function parseShareHash(hash: string, options: ParseShareOptions): ShareState | null {
  if (!hash) return null;
  const body = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!body || body.length > MAX_HASH_LENGTH) return null;

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(body);
  } catch {
    return null;
  }

  const state: ShareState = {};
  const allowedCategories = new Set(options.categoryIds);

  const tab = params.get("tab");
  if (isShareTab(tab)) state.tab = tab;

  const spendRaw = params.get("spend");
  if (spendRaw) {
    const spending: SpendingProfile = {};
    let count = 0;
    for (const part of spendRaw.split("_").slice(0, MAX_SPEND_PARTS)) {
      const [id, amountText, ...rest] = part.split(".");
      if (rest.length > 0 || !id || !amountText) continue;
      if (!allowedCategories.has(id) || !AMOUNT_PATTERN.test(amountText)) continue;
      const amount = Number(amountText);
      if (!Number.isSafeInteger(amount) || amount < 0 || amount > MAX_SPEND_AMOUNT) continue;
      spending[id] = amount;
      count++;
    }
    if (count > 0) state.spending = spending;
  }

  const compareRaw = params.get("compare");
  if (compareRaw) {
    const ids: number[] = [];
    for (const part of compareRaw.split("_")) {
      if (!CARD_ID_PATTERN.test(part)) continue;
      const id = Number(part);
      if (id <= 0 || ids.includes(id)) continue;
      if (options.isValidCardId && !options.isValidCardId(id)) continue;
      ids.push(id);
      if (ids.length >= MAX_COMPARE_IDS) break;
    }
    if (ids.length > 0) state.compare = ids;
  }

  if (state.spending && params.get("ratio") === "1") {
    state.ratioOnly = true;
  }

  return state.tab || state.spending || state.compare ? state : null;
}

/** 현재 페이지 주소(해시 제외)에 공유 해시를 붙인 전체 URL을 만듭니다. */
export function buildShareUrl(state: ShareState, baseUrl: string): string {
  const base = baseUrl.split("#")[0];
  return `${base}${serializeShareState(state)}`;
}
