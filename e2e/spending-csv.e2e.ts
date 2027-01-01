import { readFile } from "node:fs/promises";
import { expect, tabButton, test } from "./fixtures.ts";

test("월별 지출 기록을 엑셀에서 열 수 있는 CSV로 내려받는다", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /내 카드에 추가$/ }).first().click();
  await page.evaluate(() =>
    localStorage.setItem(
      "card-recommend:spending-history",
      JSON.stringify([
        {
          month: "2026-11",
          spending: { cafe: 50000, etc: 20000 },
          cards: [{ id: "custom-1", name: '=HYPERLINK("http://a","b")', monthlyBenefit: 1000, netMonthlyBenefit: -1500 }],
          savedAt: "2026-11-30T15:30:00.000Z",
        },
      ]),
    ),
  );

  await tabButton(page, "혜택 시뮬레이터").click();
  await page.getByRole("button", { name: /직장인 통근러/ }).click();
  await page.getByLabel("기록할 달").fill("2026-12");
  await page.getByRole("button", { name: "현재 지출 기록" }).click();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "CSV 내보내기" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^spending-history-\d{4}-\d{2}-\d{2}\.csv$/);
  await expect(page.getByText("지출 기록 2개월이 CSV 파일로 다운로드되었습니다.")).toBeVisible();

  const bytes = await readFile(await download.path());
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const [header, november, december, end] = bytes.subarray(3).toString("utf-8").split("\r\n");
  expect(header).toBe(
    "월,총 지출(원),편의점(원),카페/디저트(원),대중교통(원),통신비(원),온라인쇼핑(원),대형마트/슈퍼(원),외식(원),영화/공연/OTT(원),주유(원),그 외 일반가맹점(원),1위 카드,1위 카드 월 혜택(원),1위 카드 월 순혜택(원),기록한 날",
  );
  expect(november).toBe(
    '2026-11,70000,0,50000,0,0,0,0,0,0,0,20000,"\'=HYPERLINK(""http://a"",""b"")",1000,-1500,2026-12-01',
  );

  // 화면에 보이는 총 지출과 파일의 총 지출·카테고리 합계가 같아야 합니다.
  const cells = december.split(",").slice(1, 12).map(Number);
  await expect(page.getByTestId("history-row-2026-12")).toContainText(`지출 ${cells[0].toLocaleString("ko-KR")}원`);
  expect(cells.slice(1).reduce((sum, value) => sum + value, 0)).toBe(cells[0]);
  expect(end).toBe("");
});
