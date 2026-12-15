import { test as base, expect } from "@playwright/test";

/**
 * 모든 E2E 테스트 공통: 콘솔 오류·CSP 위반·처리되지 않은 예외가 하나라도 나면 실패시킵니다.
 * 외부 배지 이미지처럼 네트워크 사정으로 실패할 수 있는 요청은 오류에서 제외합니다.
 */
const IGNORED = [/mangomarket\.ai\.kr/, /cloudfront\.net/, /net::ERR_/];

export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error" && !IGNORED.some((re) => re.test(msg.text()))) errors.push(msg.text());
      });
      page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
      await use(errors);
      expect(errors, "브라우저 콘솔 오류").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** 화면 크기에 따라 헤더 탭(데스크톱) 또는 하단 탭바(모바일)의 탭 버튼 */
export const tabButton = (page: import("@playwright/test").Page, name: string) =>
  page.getByRole("navigation", { name: "주요 화면" }).getByRole("button", { name: new RegExp(name) });
