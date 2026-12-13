import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { MotionGlobalConfig } from "motion/react";

// 테스트에서는 애니메이션을 건너뛰어 화면이 곧바로 최종 상태가 되게 합니다.
MotionGlobalConfig.skipAnimations = true;

afterEach(() => {
  cleanup();
});
