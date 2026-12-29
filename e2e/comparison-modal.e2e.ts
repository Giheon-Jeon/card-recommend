import { expect, test } from "./fixtures.ts";

test.describe("카드 비교 모달", () => {
  test("3장을 비교하면 연회비·순혜택·BEP가 표시되고, 제외하면 빠진다", async ({ page }) => {
    await page.goto("/");
    const compareButtons = page.getByRole("button", { name: /비교함에 담기$/ });
    const names: string[] = [];
    for (let i = 0; i < 3; i++) {
      const btn = compareButtons.nth(0);
      names.push((await btn.getAttribute("aria-label"))!.replace(/ 비교함에 담기$/, ""));
      await btn.click();
    }

    const drawer = page.getByRole("complementary", { name: "카드 비교 서랍" });
    await expect(drawer).toContainText("(3/3)");
    await drawer.getByRole("button", { name: /비교하기/ }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("columnheader")).toHaveCount(4); // "항목" + 카드 3장

    const feeRow = dialog.getByRole("rowheader", { name: "연회비", exact: true }).locator("xpath=ancestor::tr");
    await expect(feeRow).toContainText(/원|정보 없음/);

    for (const name of names) {
      await expect(dialog.getByRole("cell", { name: `${name} 연간 예상 순혜택`, exact: false })).toBeVisible();
      await expect(dialog.getByRole("cell", { name: `${name} 연회비 회수 시점`, exact: false })).toBeVisible();
    }

    await dialog.getByRole("button", { name: `${names[0]} 비교에서 제외` }).click();
    await expect(dialog.getByRole("columnheader")).toHaveCount(3);
    await expect(dialog.getByRole("columnheader", { name: names[0], exact: false })).toHaveCount(0);
    await expect(drawer).toContainText("(2/3)");
  });
});
