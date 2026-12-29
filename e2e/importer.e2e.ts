import { expect, tabButton, test } from "./fixtures.ts";

test("결제 문자 텍스트를 가져오면 지출 항목에 반영되고 추천 결과가 바뀐다", async ({ page }) => {
  await page.goto("/");
  // API Key 없이 동작하는 경로(로컬 키워드 파서)만 검증합니다.
  const addButtons = page.getByRole("button", { name: /내 카드에 추가$/ });
  for (let i = 0; i < 3; i++) await addButtons.first().click();

  await tabButton(page, "혜택 시뮬레이터").click();

  const banner = page.getByTestId("top-card-banner");
  await expect(banner).toBeVisible();
  const beforeText = await banner.innerText();

  await page.getByRole("button", { name: "결제 내역 텍스트" }).click();
  await page
    .locator("textarea")
    .fill(
      "[신한체크승인] 전기헌 08/23 14:15 GS25강남역점 4,500원\n[현대카드] 전기헌 08/22 19:30 스타벅스 12,000원 일시불\n카카오택시 결제금액 16,800원",
    );
  await page.getByRole("button", { name: "분석 실행" }).click();

  await expect(page.getByText("지출 파싱 결과 미리보기 (3건)")).toBeVisible();
  await page.getByRole("button", { name: "지출 시뮬레이터에 적용" }).click();

  await expect(page.getByRole("spinbutton", { name: "편의점 지출 금액 입력" })).toHaveValue("4500");
  await expect(page.getByRole("spinbutton", { name: "카페/디저트 지출 금액 입력" })).toHaveValue("12000");
  await expect(page.getByRole("spinbutton", { name: "대중교통 지출 금액 입력" })).toHaveValue("16800");

  await expect(banner).not.toHaveText(beforeText);
});
