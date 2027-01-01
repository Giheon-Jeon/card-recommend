import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SpendingHistoryPanel } from "@/features/simulator/SpendingHistoryPanel";
import { ToastProvider } from "@/contexts/ToastContext";
import { SPENDING_HISTORY_STORAGE_KEY } from "@/lib/spending/spendingHistory";

const renderPanel = () =>
  render(
    <ToastProvider>
      <SpendingHistoryPanel spending={{ cafe: 1 }} ranked={[]} onLoadSpending={vi.fn()} now={new Date(2026, 11, 10)} />
    </ToastProvider>,
  );

describe("지출 기록 CSV 내보내기", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("저장한 기록을 모두 오래된 달부터 CSV로 내려받는다", async () => {
    localStorage.setItem(
      SPENDING_HISTORY_STORAGE_KEY,
      JSON.stringify([
        { month: "2026-12", spending: { cafe: 30000 }, cards: [{ id: "a", name: "A, 카드", monthlyBenefit: 500, netMonthlyBenefit: -700 }] },
        { month: "2026-11", spending: { cafe: 20000, etc: 5000 }, cards: [] },
      ]),
    );
    const createSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:csv");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    let fileName = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      fileName = this.download;
    });
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "CSV 내보내기" }));

    expect(fileName).toBe("spending-history-2026-12-10.csv");
    const [header, november, december] = (await (createSpy.mock.calls[0][0] as Blob).text()).split("\r\n");
    expect(header).toContain("월,총 지출(원),편의점(원),카페/디저트(원)");
    expect(november).toBe("2026-11,25000,0,20000,0,0,0,0,0,0,0,5000,,,,");
    expect(december).toBe('2026-12,30000,0,30000,0,0,0,0,0,0,0,0,"A, 카드",500,-700,');
    expect(screen.getByRole("status")).toHaveTextContent("지출 기록 2개월이 CSV 파일로 다운로드되었습니다.");
  });

  it("기록이 없으면 버튼 대신 기록하라는 안내만 보인다", () => {
    renderPanel();
    expect(screen.queryByRole("button", { name: "CSV 내보내기" })).not.toBeInTheDocument();
    expect(screen.getByText("아직 기록이 없습니다. 이번 달 지출부터 기록해 보세요.")).toBeInTheDocument();
  });
});
