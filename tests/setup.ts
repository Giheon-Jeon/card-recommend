import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { resetCardSnapshotCache } from "@/lib/my-cards/cardChanges";

// 테스트는 "동작 줄이기"가 켜진 환경으로 실행해, 숫자 세기·퇴장 대기 없이 곧바로 최종 상태가 되게 합니다.
const realMatchMedia = window.matchMedia?.bind(window);
window.matchMedia = (query: string) =>
  query.includes("prefers-reduced-motion: reduce")
    ? ({
        matches: true,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      } as MediaQueryList)
    : realMatchMedia(query);

afterEach(() => {
  cleanup();
  // 내 카드 변경 알림은 저장소 값을 모듈에 기억해 두므로, 테스트마다 다시 읽게 합니다.
  resetCardSnapshotCache();
});
