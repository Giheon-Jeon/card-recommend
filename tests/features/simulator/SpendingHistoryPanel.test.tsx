import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import axe from "axe-core";
import { SpendingHistoryPanel } from "@/features/simulator/SpendingHistoryPanel";
import { MonthlyTrendChart } from "@/components/charts/MonthlyTrendChart";
import { SPENDING_HISTORY_STORAGE_KEY } from "@/lib/spending/spendingHistory";
import type { CardEvaluation } from "@/types/recommendation";

const ranked: CardEvaluation[] = [
  {
    card: { id: "a", name: "A 카드", issuer: "테스트", cardType: "credit", annualFee: 0, tiers: [] },
    qualifyingSpend: 0,
    meetsMinimum: true,
    tierIndex: 0,
    breakdown: [],
    totalMonthlyBenefit: 12000,
    netMonthlyBenefit: 11000,
  },
];
const now = new Date(2026, 11, 10); // 2026-12

const seed = (entries: [string, number, number][]) =>
  localStorage.setItem(
    SPENDING_HISTORY_STORAGE_KEY,
    JSON.stringify(
      entries.map(([month, spend, benefit]) => ({
        month,
        spending: { cafe: spend },
        cards: [{ id: "a", name: "A 카드", monthlyBenefit: benefit, netMonthlyBenefit: benefit }],
      })),
    ),
  );

describe("SpendingHistoryPanel (#143)", () => {
  beforeEach(() => localStorage.clear());

  it("현재 지출을 선택한 달로 기록하고, 같은 달이면 덮어쓰기로 바뀌어야 한다", () => {
    render(<SpendingHistoryPanel spending={{ cafe: 300000 }} ranked={ranked} onLoadSpending={vi.fn()} now={now} />);

    expect(screen.getByText("아직 기록이 없습니다. 이번 달 지출부터 기록해 보세요.")).toBeInTheDocument();
    expect(screen.getByLabelText("기록할 달")).toHaveValue("2026-12");

    fireEvent.click(screen.getByRole("button", { name: "현재 지출 기록" }));
    const row = screen.getByTestId("history-row-2026-12");
    expect(row).toHaveTextContent("지출 300,000원");
    expect(row).toHaveTextContent("1위 A 카드 +11,000원");
    expect(screen.getByRole("button", { name: "이 달 기록 덮어쓰기" })).toBeInTheDocument();
    expect(screen.getByText("2개월 이상 기록하면 추이 차트가 나타납니다.")).toBeInTheDocument();
  });

  it("지출이 없으면 기록 버튼을 비활성화해야 한다", () => {
    render(<SpendingHistoryPanel spending={{ cafe: 0 }} ranked={[]} onLoadSpending={vi.fn()} now={now} />);
    expect(screen.getByRole("button", { name: "현재 지출 기록" })).toBeDisabled();
  });

  it("2개월 이상이면 추이 차트와 전월 대비 증감을 보여주고, 6/12개월 범위를 바꿀 수 있어야 한다", () => {
    const months: [string, number, number][] = Array.from({ length: 8 }, (_, i) => [
      `2026-${String(i + 5).padStart(2, "0")}`,
      500000 + i * 10000,
      10000 + i * 500,
    ]);
    seed(months);
    render(<SpendingHistoryPanel spending={{ cafe: 1 }} ranked={ranked} onLoadSpending={vi.fn()} now={now} />);

    expect(screen.getByTestId("monthly-trend-chart")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "월별 지출 및 예상 순혜택 표" }).querySelectorAll("tbody tr")).toHaveLength(6);
    fireEvent.click(screen.getByRole("button", { name: "12개월" }));
    expect(screen.getByRole("table", { name: "월별 지출 및 예상 순혜택 표" }).querySelectorAll("tbody tr")).toHaveLength(8);

    const latest = screen.getByTestId("history-row-2026-12");
    expect(latest).toHaveTextContent("전월 대비 지출 +10,000원");
    expect(latest).toHaveTextContent("예상 혜택 +500원");
  });

  it("기록을 불러오면 지출을 넘겨주고, 삭제하면 목록에서 사라져야 한다", () => {
    seed([["2026-11", 420000, 9000]]);
    const onLoad = vi.fn();
    render(<SpendingHistoryPanel spending={{ cafe: 1 }} ranked={ranked} onLoadSpending={onLoad} now={now} />);

    fireEvent.click(screen.getByRole("button", { name: "2026년 11월 지출 불러오기" }));
    expect(onLoad).toHaveBeenCalledWith({ cafe: 420000 });

    fireEvent.click(screen.getByRole("button", { name: "2026년 11월 기록 삭제" }));
    expect(screen.queryByTestId("history-row-2026-11")).not.toBeInTheDocument();
  });

  it("WCAG 접근성 위반이 없어야 한다", async () => {
    seed([
      ["2026-11", 420000, 9000],
      ["2026-12", 480000, -2000],
    ]);
    const { container } = render(
      <SpendingHistoryPanel spending={{ cafe: 1 }} ranked={ranked} onLoadSpending={vi.fn()} now={now} />,
    );
    const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(results.violations).toEqual([]);
  });
});

describe("MonthlyTrendChart (#143)", () => {
  const data = [
    { month: "2026-10", spend: 500000, benefit: 8000 },
    { month: "2026-11", spend: 650000, benefit: -1500 },
    { month: "2026-12", spend: 600000, benefit: 12000 },
  ];

  it("요약 aria-label과 스크린리더용 표를 제공해야 한다", () => {
    render(<MonthlyTrendChart data={data} />);
    expect(screen.getByRole("img", { name: /2026년 10월부터 2026년 12월까지 3개월/ })).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "월별 지출 및 예상 순혜택 표" });
    expect(table).toHaveTextContent("2026년 11월650,000원-1,500원");
  });

  it("월 영역에 마우스를 올리면 그 달의 두 값을 툴팁으로 보여줘야 한다", () => {
    render(<MonthlyTrendChart data={data} />);
    fireEvent.mouseEnter(screen.getByTestId("trend-hit-2026-11"));
    expect(screen.getByTestId("trend-tooltip")).toHaveTextContent("2026년 11월지출 650,000원예상 순혜택 -1,500원");
  });

  it("데이터가 없으면 아무것도 그리지 않아야 한다", () => {
    const { container } = render(<MonthlyTrendChart data={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
