import { expect, tabButton, test } from "./fixtures.ts";

test("내 카드 백업을 JSON으로 내보내고 다시 불러오면 그대로 복원된다", async ({ page }) => {
  await page.goto("/");
  const addButtons = page.getByRole("button", { name: /내 카드에 추가$/ });
  const names: string[] = [];
  for (let i = 0; i < 2; i++) {
    const btn = addButtons.first();
    names.push((await btn.getAttribute("aria-label"))!.replace(/ 내 카드에 추가$/, ""));
    await btn.click();
  }

  await tabButton(page, "내 카드").click();
  for (const name of names) {
    await expect(page.getByText(name).first()).toBeVisible();
  }

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "백업 다운로드" }).click();
  const download = await downloadPromise;
  const backupPath = await download.path();
  if (!backupPath) throw new Error("백업 파일 경로를 가져오지 못했습니다.");

  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "전체 비우기" }).click();
  await expect(page.getByText("아직 담아둔 카드가 없습니다.")).toBeVisible();

  await page.getByTestId("my-cards-file-input").setInputFiles(backupPath);

  for (const name of names) {
    await expect(page.getByText(name).first()).toBeVisible();
  }
});
