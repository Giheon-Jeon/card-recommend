import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { CatalogGallery } from "@/features/gallery/CatalogGallery";
import { catalogCards } from "@/lib/catalog/loadCatalog";

/** 기본 정렬에서 맨 앞에 보이는 판매 중인 카드 */
const firstActiveCard = catalogCards.find((c) => !c.discontinued)!;

describe("CatalogGallery Component Smoke Test", () => {
  const mockMyCards = {
    ids: [1, 2],
    add: vi.fn(),
    remove: vi.fn(),
    toggle: vi.fn(),
    has: vi.fn((id: number) => id === 1),
  };

  it("검색 입력창, 필터 및 정렬 셀렉트 박스, 카드 목록이 올바르게 렌더링되어야 한다", () => {
    render(<CatalogGallery myCards={mockMyCards} />);

    // 검색 입력창 확인
    const searchInput = screen.getByPlaceholderText("카드 이름 또는 카드사로 검색");
    expect(searchInput).toBeInTheDocument();

    // 필터 및 정렬용 셀렉트 박스 확인 (카드사, 종류, 정렬 기준 총 3개)
    const selects = screen.getAllByRole("combobox");
    expect(selects.length).toBe(3);

    // 정렬 셀렉트 박스 확인
    const sortSelect = screen.getByRole("combobox", { name: "정렬 기준" });
    expect(sortSelect).toBeInTheDocument();

    // 정보 부족 카드 제외 버튼 확인
    const filterButton = screen.getByRole("button", { name: /정보 부족 카드 제외/ });
    expect(filterButton).toBeInTheDocument();

    // 총 카드 수 안내 텍스트 확인
    const totalCountText = screen.getByText(/총/);
    expect(totalCountText).toBeInTheDocument();
  });

  it("정렬 옵션을 변경하면 정렬 기준 상태가 반영되어야 한다", () => {
    render(<CatalogGallery myCards={mockMyCards} />);
    const sortSelect = screen.getByRole("combobox", { name: "정렬 기준" }) as HTMLSelectElement;

    // 기본값 확인
    expect(sortSelect.value).toBe("default");

    // 연회비 낮은순으로 변경
    fireEvent.change(sortSelect, { target: { value: "fee-asc" } });
    expect(sortSelect.value).toBe("fee-asc");

    // 카드명 가나다순으로 변경
    fireEvent.change(sortSelect, { target: { value: "name-asc" } });
    expect(sortSelect.value).toBe("name-asc");

    // 인기순으로 변경
    fireEvent.change(sortSelect, { target: { value: "popular" } });
    expect(sortSelect.value).toBe("popular");

    // 혜택 많은 순으로 변경
    fireEvent.change(sortSelect, { target: { value: "benefit-desc" } });
    expect(sortSelect.value).toBe("benefit-desc");

    // 최신 등록순으로 변경
    fireEvent.change(sortSelect, { target: { value: "newest" } });
    expect(sortSelect.value).toBe("newest");
  });

  it("검색어 입력 시 입력값이 정상적으로 반영되어야 한다", () => {
    render(<CatalogGallery myCards={mockMyCards} />);
    const searchInput = screen.getByPlaceholderText("카드 이름 또는 카드사로 검색") as HTMLInputElement;

    fireEvent.change(searchInput, { target: { value: "신한" } });
    expect(searchInput.value).toBe("신한");
  });

  it("검색어 입력 시 초기화(X) 버튼이 노출되고 클릭 시 검색어가 초기화되어야 한다", () => {
    render(<CatalogGallery myCards={mockMyCards} />);
    const searchInput = screen.getByPlaceholderText("카드 이름 또는 카드사로 검색") as HTMLInputElement;

    // 검색어 입력 전에는 초기화 버튼이 없음
    expect(screen.queryByRole("button", { name: "검색어 초기화" })).not.toBeInTheDocument();

    // 검색어 입력
    fireEvent.change(searchInput, { target: { value: "국민" } });
    const clearButton = screen.getByRole("button", { name: "검색어 초기화" });
    expect(clearButton).toBeInTheDocument();

    // 초기화 버튼 클릭
    fireEvent.click(clearButton);
    expect(searchInput.value).toBe("");
    expect(screen.queryByRole("button", { name: "검색어 초기화" })).not.toBeInTheDocument();
  });

  it("더 보기 버튼 클릭 시 추가 카드가 로드되고 맨 위로 이동 버튼이 표시되어야 한다", () => {
    render(<CatalogGallery myCards={mockMyCards} />);

    // 초기에는 맨 위로 이동 버튼이 없음 (20개 렌더링)
    expect(screen.queryByRole("button", { name: "맨 위로 이동" })).not.toBeInTheDocument();

    // 더 보기 버튼 확인 및 클릭
    const loadMoreButton = screen.getByRole("button", { name: /더 보기/ });
    expect(loadMoreButton).toBeInTheDocument();

    fireEvent.click(loadMoreButton);

    // 더 보기 후 맨 위로 이동 버튼 표시 확인
    const scrollToTopButton = screen.getByRole("button", { name: "맨 위로 이동" });
    expect(scrollToTopButton).toBeInTheDocument();
  });

  it("카드 타일에 연회비와 혜택 요약이 렌더링되고, 수집되지 않은 실적 기준은 추정값으로 표시하지 않아야 한다", () => {
    render(<CatalogGallery myCards={mockMyCards} />);

    // 연회비 라벨 확인
    const feeLabels = screen.getAllByText(/^연회비/);
    expect(feeLabels.length).toBeGreaterThan(0);

    // 카드사 기준이 아닌 추정 실적값("전월 30만원 이상" 같은 기본 구간)을 사실처럼 보여주지 않음
    expect(screen.queryAllByText("전월 30만원 이상")).toHaveLength(0);
    expect(screen.queryAllByText("전월 20만원 이상")).toHaveLength(0);

    // 기본으로 단종 카드는 숨기므로, 판매 중인 첫 카드가 보여야 함
    expect(screen.getByText(firstActiveCard.name)).toBeInTheDocument();
    expect(screen.queryByText("신한카드 Hi-Point")).not.toBeInTheDocument();
  });

  it("카드 타일 클릭 시 카드 상세 정보 모달이 열리고 실적 구간별 혜택표가 렌더링되어야 한다", () => {
    render(<CatalogGallery myCards={mockMyCards} />);

    // 판매 중인 첫 카드 타일 버튼 클릭
    const cardButton = screen.getByRole("button", { name: `${firstActiveCard.name} 상세 정보 보기` });
    fireEvent.click(cardButton);

    // 모달 타이틀 확인 (level 2 heading)
    const modalTitle = screen.getByRole("heading", { level: 2, name: firstActiveCard.name });
    expect(modalTitle).toBeInTheDocument();

    // 실적 구간별 혜택표 렌더링 확인
    const benefitsTableHeading = screen.getByText("실적 구간별 혜택표");
    expect(benefitsTableHeading).toBeInTheDocument();

    // 혜택표 헤더 확인
    expect(screen.getByText("혜택 항목")).toBeInTheDocument();
    expect(screen.getByText("할인·적립률")).toBeInTheDocument();

    // 모달 닫기 버튼 클릭
    const closeButton = screen.getByRole("button", { name: "닫기" });
    fireEvent.click(closeButton);
    expect(screen.queryByRole("heading", { level: 2, name: firstActiveCard.name })).not.toBeInTheDocument();
  });
});

describe("CatalogGallery - 고급 필터 (#144)", () => {
  const mockMyCards = {
    ids: [],
    add: vi.fn(),
    remove: vi.fn(),
    toggle: vi.fn(),
    has: vi.fn(() => false),
  };
  const resultCount = () =>
    Number(screen.getByTestId("catalog-result-count").querySelector("span")!.textContent!.replace(/,/g, ""));

  it("고급 필터 패널을 열고 닫을 수 있어야 한다", () => {
    render(<CatalogGallery myCards={mockMyCards} />);
    const toggle = screen.getByRole("button", { name: /고급 필터/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("catalog-advanced-filters")).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("group", { name: "혜택 카테고리" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "연회비 상한" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "전월실적 조건" })).toBeInTheDocument();
  });

  it("조건을 고르면 결과 수가 줄고, 적용 칩으로 개별 해제할 수 있어야 한다", () => {
    render(<CatalogGallery myCards={mockMyCards} />);
    const total = resultCount();
    fireEvent.click(screen.getByRole("button", { name: /고급 필터/ }));

    fireEvent.click(screen.getByRole("checkbox", { name: /카페\/디저트/ }));
    const afterCategory = resultCount();
    expect(afterCategory).toBeLessThan(total);
    expect(afterCategory).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("radio", { name: /2만원 이하/ }));
    expect(resultCount()).toBeLessThan(afterCategory);

    const chips = screen.getByRole("list", { name: "적용 중인 고급 필터" });
    expect(chips).toHaveTextContent("카페/디저트");
    expect(chips).toHaveTextContent("연회비 2만원 이하");
    expect(screen.getByRole("button", { name: /고급 필터/ })).toHaveTextContent("2");

    fireEvent.click(screen.getByRole("button", { name: "연회비 2만원 이하 필터 해제" }));
    expect(resultCount()).toBe(afterCategory);
  });

  it("필터 전체 초기화 시 고급 필터도 모두 해제되어야 한다", () => {
    render(<CatalogGallery myCards={mockMyCards} />);
    const total = resultCount();
    fireEvent.click(screen.getByRole("button", { name: /고급 필터/ }));
    fireEvent.click(screen.getByRole("radio", { name: /실적 조건 없음/ }));
    expect(resultCount()).toBeLessThan(total);

    fireEvent.click(screen.getByRole("button", { name: /필터 전체 초기화/ }));
    expect(resultCount()).toBe(total);
    expect(screen.queryByRole("list", { name: "적용 중인 고급 필터" })).not.toBeInTheDocument();
  });

  it("해당 카드가 있는 전월실적 선택지(실적 조건 없음)는 선택할 수 있어야 한다", () => {
    render(<CatalogGallery myCards={mockMyCards} />);
    fireEvent.click(screen.getByRole("button", { name: /고급 필터/ }));
    const noPerf = screen.getByRole("radio", { name: /실적 조건 없음/ });
    expect(noPerf).not.toBeDisabled();
  });
});
