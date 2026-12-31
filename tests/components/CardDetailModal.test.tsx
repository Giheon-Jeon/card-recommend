import { render, screen, waitFor, waitForElementToBeRemoved } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { CardDetailModal } from "@/components/CardDetailModal";
import type { CatalogEntry } from "@/types/catalog";
import { getCatalogEntryDetail } from "@/lib/catalog/catalogEntryDetail";

vi.mock("@/lib/catalog/catalogEntryDetail", () => ({
  getCatalogEntryDetail: vi.fn(),
}));

const mockedGetDetail = vi.mocked(getCatalogEntryDetail);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const sampleCreditCard: CatalogEntry = {
  sourceId: 101,
  sourceUrl: "https://example.com/card/101",
  name: "신한카드 Mr.Life",
  issuer: "신한카드",
  category: "신용",
  annualFee: 15000,
  annualFeeText: "국내전용 15,000원 / 해외겸용 18,000원",
  benefitSummary: "공과금 10% 할인, 편의점 10% 할인, 병원/약국 10% 할인",
  performanceStandard: "전월 30만원 이상",
};

const sampleCheckCard: CatalogEntry = {
  sourceId: 102,
  sourceUrl: "https://example.com/card/102",
  name: "KB국민 노리2 체크카드",
  issuer: "KB국민카드",
  category: "체크",
  annualFee: 0,
  benefitSummary: "스타벅스 10% 할인, 편의점 5% 할인, 이동통신 2,500원 환급",
  performanceStandard: "전월 20만원 이상",
};

describe("CardDetailModal Component", () => {
  beforeEach(() => {
    mockedGetDetail.mockReset();
    mockedGetDetail.mockResolvedValue({ annualFeeText: sampleCreditCard.annualFeeText });
  });

  it("신용카드에 대해 연간 예상 순혜택 및 연회비 회수 시점 뱃지가 올바르게 렌더링되어야 한다", () => {
    render(
      <CardDetailModal
        entry={sampleCreditCard}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "연간 순혜택 및 연회비 회수 분기점 지표" })).toBeInTheDocument();
    expect(screen.getByText("실질 가치 & 손익분기점 분석")).toBeInTheDocument();
    expect(screen.getByText("연간 예상 순혜택")).toBeInTheDocument();
    expect(screen.getByText("연회비 회수 시점")).toBeInTheDocument();
  });

  it("체크카드(연회비 0원)일 때 '연회비 없음 (즉시 혜택)' 뱃지가 표시되어야 한다", () => {
    render(
      <CardDetailModal
        entry={sampleCheckCard}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText("연회비 없음 (즉시 혜택)")).toBeInTheDocument();
    expect(screen.getByText("첫 달부터 순수 혜택")).toBeInTheDocument();
    expect(screen.getByText("연회비 없음 (100% 순혜택)")).toBeInTheDocument();
  });

  it("monthlyBenefit prop이 주어지면 해당 수치를 기준으로 손익분기점을 계산한다", () => {
    // 연회비 15,000원, 월 혜택 30,000원 -> 당월 회수 (0.5개월), 연간 순혜택: 30,000*12 - 15,000 = 345,000원
    render(
      <CardDetailModal
        entry={sampleCreditCard}
        onClose={vi.fn()}
        monthlyBenefit={30000}
      />
    );

    expect(screen.getByText("당월 회수")).toBeInTheDocument();
    expect(screen.getByText("345,000원")).toBeInTheDocument();
    expect(screen.getByText(/월 예상 혜택: 30,000원 기준/)).toBeInTheDocument();
  });

  it("카드 상세 모달 내에 실적 및 혜택 제외 주의 항목 섹션과 뱃지들이 올바르게 렌더링되어야 한다", () => {
    render(
      <CardDetailModal
        entry={sampleCreditCard}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByRole("region", { name: "실적 및 혜택 제외 항목 안내" })).toBeInTheDocument();
    expect(screen.getByText("실적 산정 및 혜택 제외 주의 항목")).toBeInTheDocument();
    // 공과금 키워드로 감지된 세금·공과금 뱃지
    expect(screen.getByTestId("exclusion-badge-tax")).toBeInTheDocument();
    // 기본 표준 제외 항목인 아파트관리비 및 상품권 뱃지
    expect(screen.getByTestId("exclusion-badge-apartment")).toBeInTheDocument();
    expect(screen.getByTestId("exclusion-badge-voucher")).toBeInTheDocument();
  });

  it("상품권, 관리비 등 제외 키워드가 명시된 카드는 '카드 상품 명시 조건'으로 표기되어야 한다", () => {
    const cardWithExclusions: CatalogEntry = {
      ...sampleCheckCard,
      benefitSummary: "편의점 10% 할인 (상품권, 아파트관리비 제외)",
    };

    render(
      <CardDetailModal
        entry={cardWithExclusions}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText("카드 상품 명시 조건")).toBeInTheDocument();
    expect(screen.getByTestId("exclusion-badge-voucher")).toBeInTheDocument();
    expect(screen.getByTestId("exclusion-badge-apartment")).toBeInTheDocument();
  });

  it("연회비 상세 문구가 도착하기 전에는 '불러오는 중' 표시를, 도착하면 실제 문구를 보여준다", async () => {
    const d = deferred<{ annualFeeText?: string }>();
    mockedGetDetail.mockReturnValue(d.promise);

    render(<CardDetailModal entry={sampleCreditCard} onClose={vi.fn()} />);

    expect(screen.getByTestId("annual-fee-text-loading")).toBeInTheDocument();
    expect(screen.queryByText("국내전용 15,000원 / 해외겸용 18,000원")).not.toBeInTheDocument();

    d.resolve({ annualFeeText: "국내전용 15,000원 / 해외겸용 18,000원" });
    await waitForElementToBeRemoved(() => screen.queryByTestId("annual-fee-text-loading"));
    expect(screen.getByText("국내전용 15,000원 / 해외겸용 18,000원")).toBeInTheDocument();
  });

  it("카드 A를 연 상태에서 바로 카드 B로 바뀌면, 늦게 도착한 A의 상세 문구가 B 화면에 섞이지 않는다", async () => {
    const forA = deferred<{ annualFeeText?: string }>();
    const forB = deferred<{ annualFeeText?: string }>();
    mockedGetDetail.mockImplementation((sourceId: number) =>
      sourceId === sampleCreditCard.sourceId ? forA.promise : forB.promise,
    );

    const { rerender } = render(<CardDetailModal entry={sampleCreditCard} onClose={vi.fn()} />);
    expect(mockedGetDetail).toHaveBeenCalledWith(sampleCreditCard.sourceId);

    // A의 상세가 오기 전에 카드 B(체크카드)로 전환
    rerender(<CardDetailModal entry={sampleCheckCard} onClose={vi.fn()} />);
    expect(mockedGetDetail).toHaveBeenCalledWith(sampleCheckCard.sourceId);

    forB.resolve({ annualFeeText: "체크카드 연회비 문구" });
    await waitFor(() => expect(screen.getByText("체크카드 연회비 문구")).toBeInTheDocument());

    // 뒤늦게 도착한 A의 상세는 지금 화면(B)에 반영되면 안 된다
    forA.resolve({ annualFeeText: "국내전용 15,000원 / 해외겸용 18,000원" });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText("국내전용 15,000원 / 해외겸용 18,000원")).not.toBeInTheDocument();
    expect(screen.getByText("체크카드 연회비 문구")).toBeInTheDocument();
  });

  it("상세 문구 도착 전에 모달이 닫혀도(언마운트) 오류 없이 무시된다", () => {
    const d = deferred<{ annualFeeText?: string }>();
    mockedGetDetail.mockReturnValue(d.promise);

    const { unmount } = render(<CardDetailModal entry={sampleCreditCard} onClose={vi.fn()} />);
    unmount();

    expect(() => d.resolve({ annualFeeText: "뒤늦은 응답" })).not.toThrow();
  });

  it("상세 조회가 실패해도 모달이 깨지지 않고, 연회비 상세 섹션만 조용히 빠진다", async () => {
    mockedGetDetail.mockReset();
    mockedGetDetail.mockRejectedValue(new Error("network error"));

    render(<CardDetailModal entry={sampleCreditCard} onClose={vi.fn()} />);

    await waitForElementToBeRemoved(() => screen.queryByTestId("annual-fee-text-loading"));
    expect(screen.queryByText("국내전용 15,000원 / 해외겸용 18,000원")).not.toBeInTheDocument();
    // 모달의 다른 핵심 내용(금액 계산 등)은 그대로 보여야 한다
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("연간 예상 순혜택")).toBeInTheDocument();
  });
});
