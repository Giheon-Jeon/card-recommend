import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Card } from "@/types/card";
import { buildPaymentGuide } from "@/lib/my-cards/paymentGuide";
import { PaymentGuideSection } from "@/features/my-cards/PaymentGuideSection";

const card = (id: string, minSpend: number, category: string, rate: number): Card => ({
  id,
  name: id,
  issuer: "테스트",
  cardType: "credit",
  annualFee: 0,
  tiers: [{ minSpend, benefits: [{ category, type: "discount", rate }] }],
});
const label = (id: string) => ({ cafe: "카페", mart: "마트", gas: "주유" })[id] ?? id;

describe("PaymentGuideSection", () => {
  it("카드별로 결제할 지출, 실적 진행, 한 카드 대비 이득을 보여 준다", () => {
    const cards = [card("카페카드", 0, "cafe", 0.2), card("마트카드", 300000, "mart", 0.1), card("주유카드", 0, "gas", 0.1)];
    const guide = buildPaymentGuide(cards, { cafe: 50000, mart: 200000 });
    render(<PaymentGuideSection guide={guide} source={{ spending: {}, source: "history", months: 2 }} categoryLabel={label} />);

    expect(screen.getByRole("heading", { name: "이번 달 결제 가이드" })).toBeInTheDocument();
    expect(screen.getByText(/최근 2개월 지출 기록/)).toBeInTheDocument();
    // 마트카드는 실적 30만원을 못 채워 혜택이 없고, 카페카드가 모든 지출을 맡습니다.
    expect(screen.getByTestId("payment-guide-summary")).toHaveTextContent("월 10,000원 혜택");
    const rows = screen.getAllByTestId("payment-guide-row");
    expect(within(rows[0]).getByText("카페카드")).toBeInTheDocument();
    expect(within(rows[0]).getByRole("list", { name: "카페카드 결제 지출" })).toHaveTextContent(/카페 50,000원.*마트 200,000원|마트 200,000원.*카페 50,000원/);
    expect(screen.getAllByText("이번 달은 이 카드로 결제하지 않아도 돼요.")).toHaveLength(2);
  });

  it("실적을 못 채운 카드는 남은 금액을 알려 준다", () => {
    const guide = buildPaymentGuide([card("실적카드", 300000, "cafe", 0.2)], { cafe: 100000 });
    render(<PaymentGuideSection guide={guide} source={{ spending: {}, source: "simulator" }} categoryLabel={label} />);
    expect(screen.getByText(/200,000원/)).toBeInTheDocument();
    expect(screen.getByText(/더 써야 혜택을 받아요/)).toBeInTheDocument();
  });

  it("지출 정보가 없으면 입력 안내만 보여 준다", () => {
    render(<PaymentGuideSection guide={null} source={null} categoryLabel={label} />);
    expect(screen.getByText(/혜택 시뮬레이터에서 카테고리별 지출을 입력하면/)).toBeInTheDocument();
    expect(screen.queryByTestId("payment-guide-summary")).toBeNull();
  });
});
