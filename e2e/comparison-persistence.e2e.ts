import { expect, tabButton, test } from "./fixtures.ts";

test("비교함에 담은 카드는 새로고침하거나 다른 화면에 다녀와도 남고, 비우면 사라진다", async ({ page }) => {
  await page.goto("/");
  const names: string[] = [];
  for (let i = 0; i < 2; i++) {
    const button = page.getByRole("button", { name: /비교함에 담기$/ }).first();
    names.push((await button.getAttribute("aria-label"))!.replace(/ 비교함에 담기$/, ""));
    await button.click();
  }
  const drawer = page.getByRole("complementary", { name: "카드 비교 서랍" });
  const expectKept = async () => {
    await expect(drawer).toContainText("(2/3)");
    for (const name of names) await expect(drawer.getByText(name, { exact: true })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };

  await page.reload();
  await expectKept();

  await tabButton(page, "내 카드").click();
  await expect(drawer).toHaveCount(0);
  await tabButton(page, "카드 갤러리").click();
  await expectKept();

  await drawer.getByRole("button", { name: "전체 비우기" }).click();
  await expect(drawer).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("catalog-result-count")).toBeVisible();
  await expect(drawer).toHaveCount(0);
});

test("공유 링크로 열면 저장된 비교함 대신 공유 카드가 담기고, 새로고침해도 유지된다", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) localStorage.setItem("card-recommend:compare-cards", "[3]");
    sessionStorage.setItem("seeded", "1");
  });
  await page.goto("/#compare=1_2");
  const drawer = page.getByRole("complementary", { name: "카드 비교 서랍" });
  await expect(page.getByRole("dialog").getByRole("columnheader")).toHaveCount(3); // "항목" + 카드 2장
  await expect(drawer).toContainText("(2/3)");

  await page.reload();
  await expect(drawer).toContainText("(2/3)");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
