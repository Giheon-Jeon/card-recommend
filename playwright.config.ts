import { defineConfig, devices } from "@playwright/test";

/**
 * 실제 브라우저로 주요 흐름을 확인하는 E2E 테스트 설정.
 * - 빌드 결과(dist)를 vite preview로 띄워 배포본과 같은 조건(CSP, 서비스 워커 등록 포함)에서 검사합니다.
 * - 먼저 `npm run build`를 한 뒤 `npm run test:e2e`를 실행합니다.
 * - 로컬에서는 설치된 Chrome을 쓰고, CI에서는 Playwright가 내려받은 Chromium을 씁니다.
 */
const PORT = 4173;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], channel: process.env.CI ? undefined : "chrome" },
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"], channel: process.env.CI ? undefined : "chrome" },
    },
  ],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
