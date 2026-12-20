import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MerchantSpendingPanel } from "@/features/simulator/MerchantSpendingPanel";

const categories = [
  { id: "cafe", label: "카페" },
  { id: "transport", label: "교통" },
  { id: "mart", label: "마트" },
];

describe("MerchantSpendingPanel", () => {
  it("지출이 있고 브랜드가 있는 카테고리만 보여 준다", () => {
    render(
      <MerchantSpendingPanel
        categories={categories}
        spending={{ cafe: 100000, transport: 50000, mart: 0 }}
        merchantSpending={{}}
        onChange={() => {}}
      />,
    );
    expect(screen.getByRole("group", { name: /카페/ })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /교통/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /마트/ })).not.toBeInTheDocument();
    expect(screen.getByText("입력 안 함")).toBeInTheDocument();
  });

  it("금액을 입력하면 브랜드와 금액을, 비우면 undefined를 넘긴다", () => {
    const onChange = vi.fn();
    render(
      <MerchantSpendingPanel
        categories={categories}
        spending={{ cafe: 100000 }}
        merchantSpending={{ 스타벅스: 30000 }}
        onChange={onChange}
      />,
    );
    const input = screen.getByLabelText("스타벅스 월 지출 금액");
    expect(input).toHaveValue(30000);
    fireEvent.change(input, { target: { value: "45000" } });
    expect(onChange).toHaveBeenLastCalledWith("스타벅스", 45000);
    fireEvent.change(input, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith("스타벅스", undefined);
    expect(screen.getByText("1개 입력함")).toBeInTheDocument();
  });

  it("브랜드 지출 합이 카테고리 지출보다 크면 알려 준다", () => {
    render(
      <MerchantSpendingPanel
        categories={categories}
        spending={{ cafe: 50000 }}
        merchantSpending={{ 스타벅스: 40000, 투썸플레이스: 30000 }}
        onChange={() => {}}
      />,
    );
    expect(screen.getByText(/카페 지출보다 많아요/)).toBeInTheDocument();
  });
});
