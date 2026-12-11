/**
 * localStorage에 JSON을 읽고 쓰는 공용 헬퍼.
 *
 * 사생활 보호 모드나 저장 공간 부족(QuotaExceededError)처럼 저장소를 쓸 수 없는 상황에서도
 * 예외가 화면까지 번지지 않도록 실패를 값으로 돌려줍니다. 저장에 실패해도 화면 상태는 유지되고
 * 새로고침할 때만 유실됩니다.
 */

/** 저장된 JSON을 읽습니다. 값이 없거나, 읽을 수 없거나, JSON이 깨졌으면 undefined. */
export function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** 값을 JSON으로 저장합니다. null/undefined를 넘기면 키를 지웁니다. 성공 여부를 반환합니다. */
export function writeJson(key: string, value: unknown): boolean {
  try {
    if (value === null || value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn(`브라우저 저장소(${key})에 쓰지 못했습니다:`, error);
    return false;
  }
}

/** 평범한 객체(배열·null 제외)인지 확인합니다. 저장소에서 읽은 값을 검증할 때 씁니다. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
