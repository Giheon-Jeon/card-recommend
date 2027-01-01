import { readFile } from "node:fs/promises";
import { expect, tabButton, test } from "./fixtures.ts";

test("내 카드의 연회비 청구일과 실적 마감일을 화면과 같은 날짜로 내려받는다", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2028-02-10T00:30:00+09:00"));
  await page.goto("/");
  await page.getByRole("combobox", { name: "정렬 기준" }).selectOption({ label: "연회비 높은순" });
  const addButtons = page.getByRole("button", { name: /내 카드에 추가$/ });
  const names: string[] = [];
  for (let i = 0; i < 3; i++) {
    names.push((await addButtons.first().getAttribute("aria-label"))!.replace(/ 내 카드에 추가$/, ""));
    await addButtons.first().click();
  }

  await tabButton(page, "내 카드").click();
  await page.getByLabel("이번 달 월 지출액 입력").fill("0");
  // 두 장만 청구월을 정하고, 한 장은 날짜 정보가 없는 카드로 둡니다.
  for (const name of names.slice(0, 2)) {
    await page.getByRole("heading", { level: 3, name, exact: true }).click();
    await page.getByLabel(`${name} 연회비 청구월`, { exact: true }).selectOption("3");
  }
  await expect(page.getByTestId("annual-fee-urgent-badge")).toHaveText(Array(2).fill("연회비 청구 D-20 (3월)"));
  const performanceBadges = await page.getByTestId("performance-dday-badge").allTextContents();
  for (const badge of performanceBadges) expect(badge).toBe("말일 D-19");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "캘린더 내보내기" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("my-cards-calendar-2028-02-10.ics");
  await expect(page.getByText(`(연회비 청구일 2건, 실적 마감일 ${performanceBadges.length}건)`)).toBeVisible();

  const bytes = await readFile(await download.path());
  const ics = bytes.toString("utf-8");
  expect(Buffer.from(ics, "utf-8").equals(bytes)).toBe(true);
  expect(ics.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
  for (const line of ics.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);

  const lines = ics.replaceAll("\r\n ", "").split("\r\n");
  const valuesOf = (name: string) =>
    lines.filter((line) => line.startsWith(name)).map((line) => line.slice(name.length));
  const perCard = <T>(value: T) => Array<T>(performanceBadges.length).fill(value);
  expect(valuesOf("DTSTART;VALUE=DATE:")).toEqual(["20280301", "20280301", ...perCard("20280229")]);
  expect(valuesOf("RRULE:")).toEqual(["FREQ=YEARLY", "FREQ=YEARLY", ...perCard("FREQ=MONTHLY;BYMONTHDAY=-1")]);
  expect(new Set(valuesOf("DTSTAMP:"))).toEqual(new Set(["20280209T153000Z"]));
  expect(valuesOf("TRIGGER:")).toEqual(["-P29DT15H", "-P6DT15H", "-P29DT15H", "-P6DT15H"]);
  expect(new Set(valuesOf("UID:")).size).toBe(2 + performanceBadges.length);
});
