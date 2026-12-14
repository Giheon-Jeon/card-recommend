let query: MediaQueryList | null | undefined;

/** 운영체제의 "동작 줄이기"가 켜져 있는지. 값은 설정을 바꾸면 바로 반영됩니다. */
export function prefersReducedMotion(): boolean {
  if (query === undefined) {
    query =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
  }
  return query?.matches ?? false;
}
