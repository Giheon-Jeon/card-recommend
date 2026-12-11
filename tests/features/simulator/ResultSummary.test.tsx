import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { ResultSummary } from "@/features/simulator/ResultSummary";
import type { CardEvaluation } from "@/types/recommendation";
import type { Card } from "@/types/card";

const makeCard = (id: string, name: string, annualFee: number): Card => ({
  id,
  name,
  issuer: "테스트카드",
  cardType: "credit",
  annualFee,
  tiers: [{ minSpend: 0, benefits: [] }],
});

const makeEval = (card: Card, total: number, meetsMinimum = true): CardEvaluation => ({
  card,
  qualifyingSpend: 500000,
  meetsMinimum,
  tierIndex: meetsMinimum ? 0 : null,
  breakdown: [],
  totalMonthlyBenefit: total,
  netMonthlyBenefit: total - card.annualFee / 12,
});

describe("ResultSummary - 시뮬레이터 결과 요약", () => {
  it("지출이 0원이면 입력을 안내하고 모바일 요약 바를 표시하지 않아야 한다", () => {
    render(<ResultSummary ranked={[]} monthlySpend={0} detailsId="details" />);

    expect(screen.getByText("지출을 입력해 보세요")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /자세한 결과 보기/ })).not.toBeInTheDocument();
  });

  it("실적을 충족한 1위 카드의 월 순혜택과 2·3위를 표시해야 한다", () => {
    const ranked = [
      makeEval(makeCard("a", "A카드", 12000), 16000),
      makeEval(makeCard("b", "B카드", 0), 9000),
      makeEval(makeCard("c", "C카드", 120000), 6000),
      makeEval(makeCard("d", "D카드", 0), 50000, false),
    ];
    render(<ResultSummary ranked={ranked} monthlySpend={1200000} detailsId="details" />);

    // 1위: 16,000 - 12,000/12 = +15,000원 (데스크톱 패널 + 모바일 바)
    expect(screen.getAllByText("+15,000원").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("혜택 16,000원 − 연회비 월 1,000원")).toBeInTheDocument();
    // 순혜택이 음수인 카드는 − 기호로 표시
    expect(screen.getByText("−4,000원")).toBeInTheDocument();
    // 실적 미충족 카드(D카드)는 순위에 나오지 않음
    expect(screen.queryByText("D카드")).not.toBeInTheDocument();
  });

  it("자세한 결과 보기를 누르면 상세 영역으로 스크롤해야 한다", () => {
    const target = document.createElement("div");
    target.id = "details";
    target.scrollIntoView = vi.fn();
    document.body.appendChild(target);

    render(
      <ResultSummary
        ranked={[makeEval(makeCard("a", "A카드", 0), 10000)]}
        monthlySpend={300000}
        detailsId="details"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^자세한 결과 보기/ }));
    expect(target.scrollIntoView).toHaveBeenCalled();
    target.remove();
  });
});
