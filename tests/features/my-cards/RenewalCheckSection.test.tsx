import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CatalogEntry } from "@/types/catalog";
import type { MyCardStatus } from "@/lib/my-cards/myCardsSummary";
import type { RenewalCheckItem } from "@/lib/my-cards/renewalCheck";
import { RenewalCheckSection } from "@/features/my-cards/RenewalCheckSection";

const entry = (sourceId: number, name: string): CatalogEntry => ({
  sourceId,
  sourceUrl: "",
  name,
  issuer: "테스트",
  category: "신용",
  annualFee: 30000,
});
const status = (net: number, urgent = false): MyCardStatus =>
  ({
    spend: 500000,
    renewal: {
      annualBenefit: 30000 + net,
      annualFee: 30000,
      annualNetBenefit: net,
      annualFeeDday: urgent ? { dDay: 10, isUrgent: true, dDayLabel: "연회비 청구 D-10 (1월)" } : null,
    },
  }) as unknown as MyCardStatus;

describe("RenewalCheckSection", () => {
  it("판단, 손익, 청구 D-Day, 더 나은 카드를 보여 준다", () => {
    const better = entry(9, "더 나은 카드");
    const items: RenewalCheckItem[] = [
      { entry: entry(1, "손해 카드"), status: status(-12000, true), verdict: "switch", alternative: { entry: better, annualNet: 60000, gain: 72000 } },
      { entry: entry(2, "좋은 카드"), status: status(40000), verdict: "keep", alternative: null },
    ];
    const onShowDetail = vi.fn();
    render(<RenewalCheckSection items={items} mix={{ shares: { cafe: 1 }, source: "history", months: 3 }} onShowDetail={onShowDetail} />);

    expect(screen.getByRole("heading", { name: "연회비 갱신 점검" })).toBeInTheDocument();
    expect(screen.getByText(/최근 3개월 지출 기록/)).toBeInTheDocument();
    expect(screen.getAllByTestId("renewal-check-item")).toHaveLength(2);
    expect(screen.getByText("교체 검토")).toBeInTheDocument();
    expect(screen.getByText("유지")).toBeInTheDocument();
    expect(screen.getByText("연회비 청구 D-10 (1월)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /더 나은 카드 더 나은 카드 · 같은 지출로 연 72,000원 더 받아요/ }));
    expect(onShowDetail).toHaveBeenCalledWith(better);
  });

  it("지출 비율이 없으면 고르게 나눠 계산했다고 알리고, 점검할 카드가 없으면 숨긴다", () => {
    const { rerender, container } = render(
      <RenewalCheckSection items={[{ entry: entry(1, "A"), status: status(-5000), verdict: "cancel", alternative: null }]} mix={null} onShowDetail={vi.fn()} />,
    );
    expect(screen.getByText(/고르게 나눠 계산했어요/)).toBeInTheDocument();
    expect(screen.getByText("해지 검토")).toBeInTheDocument();
    rerender(<RenewalCheckSection items={[]} mix={null} onShowDetail={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
