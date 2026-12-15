import { expect, tabButton, test } from "./fixtures.ts";

test("지출 프리셋을 고르면 1위 카드와 월 순혜택이 나온다", async ({ page }) => {
  await page.goto("/");
  // 내 카드가 비어 있으면 시뮬레이터 결과가 없으므로 먼저 세 장을 담습니다.
  const addButtons = page.getByRole("button", { name: /내 카드에 추가$/ });
  for (let i = 0; i < 3; i++) await addButtons.first().click();

  await tabButton(page, "혜택 시뮬레이터").click();
  await page.getByRole("button", { name: /직장인 통근러/ }).click();

  const banner = page.getByTestId("top-card-banner");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("최적의 카드 1장");
  await expect(banner).toContainText(/[\d,]+원/);
});

test("키보드 단축키(1·3)로 화면을 바꾼다", async ({ page, isMobile }) => {
  test.skip(isMobile, "키보드가 없는 모바일에서는 확인하지 않습니다");
  await page.goto("/");
  await page.keyboard.press("3");
  await expect(tabButton(page, "혜택 시뮬레이터")).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("1");
  await expect(tabButton(page, "카드 갤러리")).toHaveAttribute("aria-current", "page");
});
