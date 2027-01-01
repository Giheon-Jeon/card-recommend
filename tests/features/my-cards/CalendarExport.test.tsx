import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MyCardsPage } from "@/features/my-cards/MyCardsPage";
import { ToastProvider } from "@/contexts/ToastContext";
import { catalogCards } from "@/lib/catalog/loadCatalog";
import { getCardPerformanceTiers } from "@/lib/catalog/performanceTracker";
import { useMyCards } from "@/lib/my-cards/myCards";

const feeCards = catalogCards.filter((c) => (c.annualFee ?? 0) > 0 && getCardPerformanceTiers(c).length > 0);
const freeCard = catalogCards.find((c) => c.annualFee === 0)!;

function Page({ currentDate }: { currentDate: Date }) {
  return <MyCardsPage myCards={useMyCards()} currentDate={currentDate} />;
}

const renderPage = (currentDate: Date) =>
  render(
    <ToastProvider>
      <Page currentDate={currentDate} />
    </ToastProvider>,
  );

const setSpend = (value: string) =>
  fireEvent.change(screen.getByLabelText("이번 달 월 지출액 입력"), { target: { value } });

describe("내 카드 캘린더 내보내기", () => {
  const files: { name: string; blob: Blob }[] = [];

  beforeEach(() => {
    localStorage.clear();
    files.length = 0;
    let blob: Blob;
    vi.spyOn(URL, "createObjectURL").mockImplementation((value) => {
      blob = value as Blob;
      return "blob:calendar";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      files.push({ name: this.download, blob });
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it("화면에 보이는 D-Day와 같은 날짜로 연회비 청구일과 실적 마감일을 내려받는다", async () => {
    const [withMonth, withoutMonth] = feeCards;
    localStorage.setItem("card-recommend:my-cards", JSON.stringify([withMonth.sourceId, withoutMonth.sourceId]));
    localStorage.setItem("card-recommend:my-cards-meta", JSON.stringify({ [withMonth.sourceId]: { annualFeeMonth: 3 } }));
    renderPage(new Date(2028, 1, 10));
    setSpend("0");

    expect(screen.getAllByText("연회비 청구 D-20 (3월)").length).toBeGreaterThan(0);
    expect(screen.getAllByText("말일 D-19")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "캘린더 내보내기" }));

    expect(files.map((f) => f.name)).toEqual(["my-cards-calendar-2028-02-10.ics"]);
    const ics = await files[0].blob.text();
    expect(ics.match(/^DTSTART.*$/gm)!.map((line) => line.trim())).toEqual([
      "DTSTART;VALUE=DATE:20280301",
      "DTSTART;VALUE=DATE:20280229",
      "DTSTART;VALUE=DATE:20280229",
    ]);
    expect(ics).toContain(`UID:annual-fee-${withMonth.sourceId}@card-recommend`);
    expect(ics).not.toContain(`UID:annual-fee-${withoutMonth.sourceId}@card-recommend`);
    expect(screen.getByRole("status")).toHaveTextContent(
      "캘린더 파일이 다운로드되었습니다. (연회비 청구일 1건, 실적 마감일 2건) 청구월을 정하지 않은 카드 1장은 연회비 일정에서 빠졌습니다.",
    );
  });

  it("내보낼 일정이 없으면 파일을 만들지 않고 이유를 알려 준다", () => {
    localStorage.setItem("card-recommend:my-cards", JSON.stringify([freeCard.sourceId]));
    renderPage(new Date(2027, 0, 15));
    setSpend("100000000");

    fireEvent.click(screen.getByRole("button", { name: "캘린더 내보내기" }));

    expect(files).toEqual([]);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "내보낼 일정이 없습니다. 청구월을 정한 연회비 카드나 실적을 더 채워야 하는 카드가 있어야 합니다.",
    );
  });
});
