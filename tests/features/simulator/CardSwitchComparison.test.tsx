import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import axe from "axe-core";
import { CardSwitchComparison } from "@/features/simulator/CardSwitchComparison";
import { categories } from "@/lib/catalog/loadCatalog";
import type { Card } from "@/types/card";

const card = (id: string, name: string, annualFee: number, rate: number): Card => ({
  id,
  name,
  issuer: "테스트",
  cardType: "credit",
  annualFee,
  tiers: [{ minSpend: 0, benefits: [{ category: "cafe", type: "discount", rate }] }],
});

const mine = card("mine", "지금 카드", 12000, 0.1);
const better = card("better", "좋은 카드", 24000, 0.3);
const worse = card("worse", "나쁜 카드", 50000, 0.05);
const spending = { cafe: 100000 };

describe("CardSwitchComparison (#145)", () => {
  it("기본으로 첫 번째 내 카드와 첫 번째 후보 카드를 비교해 연간 손익을 보여줘야 한다", () => {
    render(
      <CardSwitchComparison baseCards={[mine]} candidateCards={[better, worse]} spending={spending} categories={categories} />,
    );
    // 월 +20,000원 × 12 - 연회비 차이 12,000원 = +228,000원
    expect(screen.getByTestId("switch-annual-delta")).toHaveTextContent("+228,000원");
    expect(screen.getByTestId("switch-verdict")).toHaveTextContent("교체 권장");
    expect(screen.queryByTestId("switch-warning")).not.toBeInTheDocument();
    expect(screen.getByRole("table")).toHaveTextContent("카페/디저트");
  });

  it("손해인 카드를 고르면 교체 비권장 경고를 보여줘야 한다", () => {
    render(
      <CardSwitchComparison baseCards={[mine]} candidateCards={[better, worse]} spending={spending} categories={categories} />,
    );
    fireEvent.change(screen.getByLabelText("바꿀 카드"), { target: { value: "worse" } });
    expect(screen.getByTestId("switch-verdict")).toHaveTextContent("교체 비권장");
    expect(screen.getByTestId("switch-warning")).toHaveTextContent("교체를 권하지 않습니다");
    expect(screen.getByTestId("switch-break-even")).toHaveTextContent("회수 불가");
  });

  it("후보 목록에서 지금 쓰는 카드는 제외하고, 캐시백 입력을 첫해 손익에 반영해야 한다", () => {
    render(
      <CardSwitchComparison baseCards={[mine]} candidateCards={[mine, better]} spending={spending} categories={categories} />,
    );
    const options = Array.from((screen.getByLabelText("바꿀 카드") as HTMLSelectElement).options).map((o) => o.value);
    expect(options).toEqual(["better"]);

    fireEvent.change(screen.getByLabelText("신규 발급 캐시백 (원)"), { target: { value: "30,000" } });
    expect(screen.getByText("+258,000원")).toBeInTheDocument();
    expect(screen.getByTestId("switch-break-even")).toHaveTextContent("발급 비용 없음");
  });

  it("WCAG 접근성 위반이 없어야 한다", async () => {
    const { container } = render(
      <CardSwitchComparison baseCards={[mine]} candidateCards={[better]} spending={spending} categories={categories} />,
    );
    const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(results.violations).toEqual([]);
  });
});

describe("CardSwitchComparison 연회비 문구 (#145)", () => {
  it("연회비가 줄면 절감, 늘면 부담 증가로 표시해야 한다", () => {
    const cheap = card("cheap", "무료 카드", 0, 0.3);
    const { unmount } = render(
      <CardSwitchComparison baseCards={[mine]} candidateCards={[cheap]} spending={spending} categories={categories} />,
    );
    expect(screen.getByText(/연회비 절감 12,000원\/년/)).toBeInTheDocument();
    unmount();

    render(
      <CardSwitchComparison baseCards={[mine]} candidateCards={[better]} spending={spending} categories={categories} />,
    );
    expect(screen.getByText(/연회비 부담 12,000원\/년 증가/)).toBeInTheDocument();
  });
});
