import { expect, test } from "./fixtures.ts";

test("다크 모드로 바꾸면 바로 적용되고 새로고침해도 유지된다", async ({ page }) => {
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).not.toHaveClass(/dark/);

  await page.getByRole("button", { name: "다크 모드" }).click();
  await expect(html).toHaveClass(/dark/);
  await expect(html).toHaveAttribute("data-theme", "dark");

  await page.reload();
  await expect(html).toHaveClass(/dark/);
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "다크 모드" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "라이트 모드" }).click();
  await expect(html).not.toHaveClass(/dark/);
  await expect(html).toHaveAttribute("data-theme", "light");

  await page.reload();
  await expect(html).not.toHaveClass(/dark/);
  await expect(page.getByRole("button", { name: "라이트 모드" })).toHaveAttribute("aria-pressed", "true");
});
