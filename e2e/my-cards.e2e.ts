import { expect, tabButton, test } from "./fixtures.ts";

test("카드를 담으면 내 카드 탭에 보이고, 새로고침해도 남아 있다", async ({ page }) => {
  await page.goto("/");
  const addButton = page.getByRole("button", { name: /내 카드에 추가$/ }).first();
  const name = (await addButton.getAttribute("aria-label"))!.replace(/ 내 카드에 추가$/, "");
  await addButton.click();
  await expect(page.getByRole("button", { name: `${name} 내 카드에서 제거` })).toHaveAttribute("aria-pressed", "true");

  await tabButton(page, "내 카드").click();
  await expect(page.getByText(name).first()).toBeVisible();

  await page.reload();
  await tabButton(page, "내 카드").click();
  await expect(page.getByText(name).first()).toBeVisible();
});
