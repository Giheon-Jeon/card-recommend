import { render, screen, fireEvent, renderHook, act, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { CatalogEntry } from "@/types/catalog";
import { useCardComparison } from "@/features/gallery/useCardComparison";
import { CardComparisonDrawer } from "@/features/gallery/CardComparisonDrawer";
import { CardComparisonModal } from "@/features/gallery/CardComparisonModal";
import { ToastProvider } from "@/contexts/ToastContext";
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

const mockCard1: CatalogEntry = {
  sourceId: 101,
  sourceUrl: "https://example.com/card1",
  name: "알뜰 할인 카드",
  issuer: "현대카드",
  category: "신용",
  annualFee: 15000,
  annualFeeText: "국내 15,000원",
  benefitSummary: "대중교통 10% 할인\n편의점 5% 할인",
};

const mockCard2: CatalogEntry = {
  sourceId: 102,
  sourceUrl: "https://example.com/card2",
  name: "포인트 플래티넘",
  issuer: "신한카드",
  category: "신용",
  annualFee: 30000,
  annualFeeText: "국내외 30,000원",
  benefitSummary: "모든 가맹점 1% 적립\n카페 10% 적립",
};

const mockCard3: CatalogEntry = {
  sourceId: 103,
  sourceUrl: "https://example.com/card3",
  name: "심플 체크 카드",
  issuer: "KB국민카드",
  category: "체크",
  annualFee: 0,
  annualFeeText: "연회비 없음",
  benefitSummary: "편의점 3% 캐시백",
};

const mockCard4: CatalogEntry = {
  sourceId: 104,
  sourceUrl: "https://example.com/card4",
  name: "프리미엄 블랙",
  issuer: "삼성카드",
  category: "신용",
  annualFee: 100000,
  annualFeeText: "100,000원",
  benefitSummary: "공항 라운지 무료",
};

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <ToastProvider>{children}</ToastProvider>
);

describe("useCardComparison Hook", () => {
  // 비교함은 localStorage에 남으므로 테스트마다 비웁니다.
  beforeEach(() => localStorage.clear());

  it("카드를 추가, 중복 토글 제거, 개별 제거할 수 있어야 한다", () => {
    const { result } = renderHook(() => useCardComparison(), { wrapper });

    expect(result.current.selectedCards).toHaveLength(0);
    expect(result.current.isSelected(mockCard1.sourceId)).toBe(false);

    // 카드 1 추가
    act(() => {
      const ok = result.current.toggleCard(mockCard1);
      expect(ok).toBe(true);
    });
    expect(result.current.selectedCards).toHaveLength(1);
    expect(result.current.isSelected(mockCard1.sourceId)).toBe(true);

    // 같은 카드 토글 시 제거
    act(() => {
      const ok = result.current.toggleCard(mockCard1);
      expect(ok).toBe(true);
    });
    expect(result.current.selectedCards).toHaveLength(0);
    expect(result.current.isSelected(mockCard1.sourceId)).toBe(false);

    // 다시 추가 후 removeCard로 제거
    act(() => {
      result.current.toggleCard(mockCard1);
      result.current.toggleCard(mockCard2);
    });
    expect(result.current.selectedCards).toHaveLength(2);

    act(() => {
      result.current.removeCard(mockCard1.sourceId);
    });
    expect(result.current.selectedCards).toHaveLength(1);
    expect(result.current.selectedCards[0].sourceId).toBe(mockCard2.sourceId);
  });

  it("최대 3장까지만 선택할 수 있고 초과 시 추가되지 않아야 한다", () => {
    const { result } = renderHook(() => useCardComparison(), { wrapper });

    act(() => {
      result.current.toggleCard(mockCard1);
      result.current.toggleCard(mockCard2);
      result.current.toggleCard(mockCard3);
    });
    expect(result.current.selectedCards).toHaveLength(3);
    expect(result.current.isMax).toBe(true);

    // 4번째 카드 추가 시도 -> 실패 반환 및 크기 유지
    act(() => {
      const ok = result.current.toggleCard(mockCard4);
      expect(ok).toBe(false);
    });
    expect(result.current.selectedCards).toHaveLength(3);
    expect(result.current.isSelected(mockCard4.sourceId)).toBe(false);
  });

  it("clear 호출 시 모든 선택이 초기화되어야 한다", () => {
    const { result } = renderHook(() => useCardComparison(), { wrapper });

    act(() => {
      result.current.toggleCard(mockCard1);
      result.current.toggleCard(mockCard2);
    });
    expect(result.current.selectedCards).toHaveLength(2);

    act(() => {
      result.current.clear();
    });
    expect(result.current.selectedCards).toHaveLength(0);
    expect(result.current.isModalOpen).toBe(false);
  });

  it("카드가 2장 미만일 때 openModal을 호출하면 모달이 열리지 않아야 한다", () => {
    const { result } = renderHook(() => useCardComparison(), { wrapper });

    act(() => {
      result.current.toggleCard(mockCard1);
    });
    expect(result.current.selectedCards).toHaveLength(1);

    act(() => {
      result.current.openModal();
    });
    expect(result.current.isModalOpen).toBe(false);

    // 2장 추가 후 openModal
    act(() => {
      result.current.toggleCard(mockCard2);
    });
    act(() => {
      result.current.openModal();
    });
    expect(result.current.isModalOpen).toBe(true);

    // closeModal
    act(() => {
      result.current.closeModal();
    });
    expect(result.current.isModalOpen).toBe(false);
  });
});

describe("CardComparisonDrawer Component", () => {
  it("선택된 카드가 없으면 렌더링되지 않아야 한다", () => {
    const { container } = render(
      <CardComparisonDrawer
        selectedCards={[]}
        onRemoveCard={vi.fn()}
        onClear={vi.fn()}
        onOpenModal={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("1장 선택 시 비교하기 버튼이 비활성화 상태여야 한다", () => {
    const handleOpenModal = vi.fn();
    render(
      <CardComparisonDrawer
        selectedCards={[mockCard1]}
        onRemoveCard={vi.fn()}
        onClear={vi.fn()}
        onOpenModal={handleOpenModal}
      />,
    );

    expect(screen.getByText("알뜰 할인 카드")).toBeInTheDocument();
    expect(screen.getByText(/비교하려면 1장 이상 더 담아주세요/)).toBeInTheDocument();

    const compareButton = screen.getByRole("button", { name: /비교하기/ });
    expect(compareButton).toBeDisabled();

    fireEvent.click(compareButton);
    expect(handleOpenModal).not.toHaveBeenCalled();
  });

  it("2장 선택 시 비교하기 버튼이 활성화되고 클릭 시 onOpenModal이 호출되어야 한다", () => {
    const handleOpenModal = vi.fn();
    render(
      <CardComparisonDrawer
        selectedCards={[mockCard1, mockCard2]}
        onRemoveCard={vi.fn()}
        onClear={vi.fn()}
        onOpenModal={handleOpenModal}
      />,
    );

    const compareButton = screen.getByRole("button", { name: /비교하기 \(2종\)/ });
    expect(compareButton).not.toBeDisabled();

    fireEvent.click(compareButton);
    expect(handleOpenModal).toHaveBeenCalledTimes(1);
  });

  it("개별 삭제 버튼 및 전체 비우기 버튼 클릭 시 콜백이 실행되어야 한다", () => {
    const handleRemove = vi.fn();
    const handleClear = vi.fn();

    render(
      <CardComparisonDrawer
        selectedCards={[mockCard1, mockCard2]}
        onRemoveCard={handleRemove}
        onClear={handleClear}
        onOpenModal={vi.fn()}
      />,
    );

    const removeBtn = screen.getByLabelText(`${mockCard1.name} 비교함에서 제거`);
    fireEvent.click(removeBtn);
    expect(handleRemove).toHaveBeenCalledWith(mockCard1.sourceId);

    const clearButtons = screen.getAllByRole("button", { name: "전체 비우기" });
    fireEvent.click(clearButtons[0]);
    expect(handleClear).toHaveBeenCalled();
  });
});

describe("CardComparisonModal Component", () => {
  beforeEach(() => {
    mockedGetDetail.mockReset();
    mockedGetDetail.mockImplementation(async (sourceId: number) => {
      const card = [mockCard1, mockCard2, mockCard3, mockCard4].find((c) => c.sourceId === sourceId);
      return { annualFeeText: card?.annualFeeText };
    });
  });

  it("isOpen=false이면 아무것도 렌더링하지 않아야 한다", () => {
    const { container } = render(
      <CardComparisonModal
        isOpen={false}
        cards={[mockCard1, mockCard2]}
        onClose={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("isOpen=true일 때 선택된 카드들의 대조 정보가 정상 렌더링되어야 한다", () => {
    const handleClose = vi.fn();
    const handleToggleMyCards = vi.fn();
    const handleRemoveCard = vi.fn();

    render(
      <CardComparisonModal
        isOpen={true}
        cards={[mockCard1, mockCard2]}
        onClose={handleClose}
        inMyCards={(id) => id === mockCard1.sourceId}
        onToggleMyCards={handleToggleMyCards}
        onRemoveCard={handleRemoveCard}
      />,
    );

    // 모달 제목 및 카드 정보 확인
    expect(screen.getByRole("heading", { name: "관심 카드 혜택 및 연회비 비교" })).toBeInTheDocument();
    expect(screen.getByText("알뜰 할인 카드")).toBeInTheDocument();
    expect(screen.getByText("포인트 플래티넘")).toBeInTheDocument();

    // 연회비 정보 확인
    expect(screen.getAllByText("15,000원").length).toBeGreaterThan(0);
    expect(screen.getAllByText("30,000원").length).toBeGreaterThan(0);

    // 내 카드 보관 상태 버튼 확인
    expect(screen.getByText("내 카드 담김 ✓")).toBeInTheDocument();
    const addMyCardBtn = screen.getByText("+ 내 카드 담기");
    expect(addMyCardBtn).toBeInTheDocument();

    fireEvent.click(addMyCardBtn);
    expect(handleToggleMyCards).toHaveBeenCalledWith(mockCard2);

    // 카드 제외 버튼 클릭
    const excludeButtons = screen.getAllByText("제외");
    fireEvent.click(excludeButtons[0]);
    expect(handleRemoveCard).toHaveBeenCalledWith(mockCard1.sourceId);

    // 닫기 버튼 클릭
    const closeButtons = screen.getAllByRole("button", { name: /닫기/ });
    fireEvent.click(closeButtons[0]);
    expect(handleClose).toHaveBeenCalled();
  });

  it("카드 기본 스펙(카드 유형, 최소 실적 기준) 및 10개 카테고리별 혜택 대조표가 렌더링되어야 한다", () => {
    render(
      <CardComparisonModal
        isOpen={true}
        cards={[mockCard1, mockCard2]}
        onClose={vi.fn()}
      />,
    );

    // 기본 스펙 행 확인
    expect(screen.getByText("기본 스펙 대조")).toBeInTheDocument();
    expect(screen.getByText("카드 유형")).toBeInTheDocument();
    expect(screen.getByText("최소 실적 기준")).toBeInTheDocument();
    // 실적 기준이 수집되지 않은 카드는 추정값 대신 확인 필요로 표시
    expect(screen.getAllByText("카드사 확인 필요")).toHaveLength(2);

    // 10개 카테고리 대조 섹션 및 카테고리 라벨 확인
    expect(screen.getByText("10개 소비 카테고리별 혜택 비교")).toBeInTheDocument();
    expect(screen.getByText("대중교통")).toBeInTheDocument();
    expect(screen.getByText("카페/디저트")).toBeInTheDocument();
    expect(screen.getByText("편의점")).toBeInTheDocument();

    // 혜택률 렌더링 확인
    expect(screen.getAllByText(/10% 할인/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/10% 적립/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/5% 할인/).length).toBeGreaterThan(0);

    // 최고 혜택 강조 배지 확인 (대중교통: mockCard1, 카페: mockCard2 등)
    const bestBadges = screen.getAllByText("★ 최고 혜택");
    expect(bestBadges.length).toBeGreaterThan(0);
  });

  it("연간 예상 순혜택 및 연회비 회수 시점(BEP) 비교 행과 우위 배지가 올바르게 렌더링되어야 한다", () => {
    render(
      <CardComparisonModal
        isOpen={true}
        cards={[mockCard1, mockCard2, mockCard3]}
        onClose={vi.fn()}
      />,
    );

    // 순혜택 및 손익분기점 행 헤더 확인
    expect(screen.getByText("연간 예상 순혜택")).toBeInTheDocument();
    expect(screen.getByText("연회비 회수 시점")).toBeInTheDocument();
    expect(screen.getByText("손익분기점(BEP)")).toBeInTheDocument();

    // 체크카드(mockCard3, 연회비 0원)의 즉시 혜택 배지 확인
    expect(screen.getByText("연회비 없음 (즉시 혜택)")).toBeInTheDocument();

    // 우위 배지 확인 (최고 순혜택, 최단 회수)
    expect(screen.getByText("★ 최고 순혜택")).toBeInTheDocument();
    expect(screen.getByText("★ 최단 회수")).toBeInTheDocument();
  });

  it("Escape 키 입력 시 onClose가 호출되어야 한다", () => {
    const handleClose = vi.fn();
    render(
      <CardComparisonModal
        isOpen={true}
        cards={[mockCard1, mockCard2]}
        onClose={handleClose}
      />,
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it("비교 모달 내 인쇄/PDF 버튼 클릭 시 window.print가 호출되어야 한다", () => {
    const originalPrint = window.print;
    const printSpy = vi.fn();
    window.print = printSpy;

    render(
      <CardComparisonModal
        isOpen={true}
        cards={[mockCard1, mockCard2]}
        onClose={vi.fn()}
      />,
    );

    const headerPrintBtn = screen.getByTestId("print-comparison-btn");
    expect(headerPrintBtn).toBeInTheDocument();
    expect(headerPrintBtn).toHaveAttribute("aria-label", "카드 비교표 인쇄 및 PDF 저장");
    fireEvent.click(headerPrintBtn);
    expect(printSpy).toHaveBeenCalledTimes(1);

    const footerPrintBtn = screen.getByTestId("print-comparison-footer-btn");
    expect(footerPrintBtn).toBeInTheDocument();
    fireEvent.click(footerPrintBtn);
    expect(printSpy).toHaveBeenCalledTimes(2);

    window.print = originalPrint;
  });

  it("카드 비교 모달에 인쇄 전용 헤더와 푸터가 올바르게 구성되어야 한다", () => {
    render(
      <CardComparisonModal
        isOpen={true}
        cards={[mockCard1, mockCard2]}
        onClose={vi.fn()}
      />,
    );

    // 인쇄 전용 헤더
    const printTitle = screen.getByRole("heading", { level: 1, name: "관심 카드 혜택 및 연회비 비교 분석표" });
    expect(printTitle).toBeInTheDocument();
    expect(printTitle.closest(".print-only")).toBeInTheDocument();
    expect(screen.getByText("비교 대상: 총 2종 카드")).toBeInTheDocument();

    // 인쇄 전용 푸터
    expect(
      screen.getByText(/본 비교표는 공식 상품공시실 기준 정보를 바탕으로 작성되었습니다/),
    ).toBeInTheDocument();
  });

  it("비교 모달에 3장을 올리면 카드별로 상세를 각각 조회하고, 각자의 연회비 문구가 섞이지 않고 채워진다", async () => {
    const forCard1 = deferred<{ annualFeeText?: string }>();
    const forCard2 = deferred<{ annualFeeText?: string }>();
    const forCard3 = deferred<{ annualFeeText?: string }>();
    mockedGetDetail.mockImplementation((sourceId: number) => {
      if (sourceId === mockCard1.sourceId) return forCard1.promise;
      if (sourceId === mockCard2.sourceId) return forCard2.promise;
      return forCard3.promise;
    });

    render(
      <CardComparisonModal
        isOpen={true}
        cards={[mockCard1, mockCard2, mockCard3]}
        onClose={vi.fn()}
      />,
    );

    expect(mockedGetDetail).toHaveBeenCalledWith(mockCard1.sourceId);
    expect(mockedGetDetail).toHaveBeenCalledWith(mockCard2.sourceId);
    expect(mockedGetDetail).toHaveBeenCalledWith(mockCard3.sourceId);

    // 응답이 들어오는 순서가 요청 순서와 달라도(2 -> 1) 각 카드 칸에 맞게 채워져야 한다
    forCard2.resolve({ annualFeeText: mockCard2.annualFeeText });
    await waitFor(() => expect(screen.getByText(mockCard2.annualFeeText!)).toBeInTheDocument());

    forCard1.resolve({ annualFeeText: mockCard1.annualFeeText });
    await waitFor(() => expect(screen.getByText(mockCard1.annualFeeText!)).toBeInTheDocument());

    forCard3.resolve({ annualFeeText: mockCard3.annualFeeText });
    await waitFor(() => expect(screen.getByText(mockCard3.annualFeeText!)).toBeInTheDocument());
  });

  it("카드를 제외해 비교 목록이 바뀌어도 늦게 도착한 이전 카드의 상세가 화면에 나타나지 않는다", async () => {
    const forCard1 = deferred<{ annualFeeText?: string }>();
    mockedGetDetail.mockImplementation((sourceId: number) =>
      sourceId === mockCard1.sourceId ? forCard1.promise : Promise.resolve({ annualFeeText: mockCard2.annualFeeText }),
    );

    const { rerender } = render(
      <CardComparisonModal isOpen={true} cards={[mockCard1, mockCard2]} onClose={vi.fn()} />,
    );

    // mockCard1을 비교에서 제외(언마운트)한 뒤에야 상세 응답이 도착
    rerender(<CardComparisonModal isOpen={true} cards={[mockCard2]} onClose={vi.fn()} />);
    forCard1.resolve({ annualFeeText: mockCard1.annualFeeText });

    await waitFor(() => expect(screen.getByText(mockCard2.annualFeeText!)).toBeInTheDocument());
    expect(screen.queryByText(mockCard1.annualFeeText!)).not.toBeInTheDocument();
  });

  it("상세 조회가 실패한 카드는 '불러오는 중' 표시만 사라지고 나머지 비교표는 그대로 보인다", async () => {
    mockedGetDetail.mockImplementation((sourceId: number) =>
      sourceId === mockCard1.sourceId
        ? Promise.reject(new Error("network error"))
        : Promise.resolve({ annualFeeText: mockCard2.annualFeeText }),
    );

    render(<CardComparisonModal isOpen={true} cards={[mockCard1, mockCard2]} onClose={vi.fn()} />);

    await waitFor(() => expect(screen.getByText(mockCard2.annualFeeText!)).toBeInTheDocument());
    expect(screen.queryByText("불러오는 중…")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "관심 카드 혜택 및 연회비 비교" })).toBeInTheDocument();
  });
});

