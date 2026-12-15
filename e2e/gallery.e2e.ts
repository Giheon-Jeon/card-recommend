import { expect, test } from "./fixtures.ts";

test.describe("카드 갤러리", () => {
  test("첫 화면에 카드 목록이 보인다", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "카드 혜택 트래커" })).toBeVisible();
    await expect(page.getByTestId("catalog-result-count")).toContainText(/총 [\d,]+개 카드/);
    await expect(page.locator("article").first()).toBeVisible();
  });

  test("검색하면 결과가 줄고, 지우면 다시 늘어난다", async ({ page }) => {
    await page.goto("/");
    const count = page.getByTestId("catalog-result-count");
    const total = await count.textContent();

    await page.getByTestId("catalog-search-input").fill("신한카드 Deep");
    await expect(count).not.toHaveText(total!);
    await expect(page.locator("article").first()).toContainText("신한카드");

    await page.getByTestId("catalog-search-input").fill("");
    await expect(count).toHaveText(total!);
  });

  test("카드를 누르면 상세 창이 열리고 Esc로 닫힌다", async ({ page }) => {
    await page.goto("/");
    const firstTile = page.getByRole("button", { name: /상세 정보 보기$/ }).first();
    const name = (await firstTile.getAttribute("aria-label"))!.replace(/ 상세 정보 보기$/, "");
    await firstTile.click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name })).toBeVisible();
    await expect(dialog.getByRole("link", { name: /카드고릴라 제공/ })).toHaveAttribute("href", /card-gorilla\.com/);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("두 장을 비교함에 담아 비교 창을 연다", async ({ page }) => {
    await page.goto("/");
    const compareButtons = page.getByRole("button", { name: /비교함에 담기$/ });
    await compareButtons.nth(0).click();
    await compareButtons.nth(1).click();

    const drawer = page.getByRole("complementary", { name: "카드 비교 서랍" });
    await expect(drawer).toContainText("(2/3)");
    await drawer.getByRole("button", { name: /비교하기/ }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });
});
