import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuickRecommendModal } from "@/features/quick-recommend/QuickRecommendModal";
import { CatalogGallery } from "@/features/gallery/CatalogGallery";
import { SimulatorPage } from "@/features/simulator/SimulatorPage";
import { replaceStoredSpending, SPENDING_BACKUP_KEY } from "@/lib/share/shareLink";
import { readStoredSpending, SPENDING_STORAGE_KEY } from "@/lib/spending/spendingProfile";
import { categories } from "@/lib/catalog/loadCatalog";
import type { MyCards } from "@/lib/my-cards/myCards";

const makeMyCards = (owned: number[] = []) =>
  ({
    ids: owned,
    items: [],
    add: vi.fn(),
    remove: vi.fn(),
    toggle: vi.fn(),
    has: vi.fn((id: number) => owned.includes(id)),
    importIds: vi.fn(),
    clear: vi.fn(),
  }) as unknown as MyCards;

/** 네 질문에 답해 결과 화면까지 갑니다. */
function answerAll(focus: string[] = ["외식", "온라인쇼핑"]) {
  fireEvent.click(screen.getByRole("button", { name: "100만원 안팎" }));
  for (const label of focus) fireEvent.click(screen.getByRole("button", { name: label }));
  fireEvent.click(screen.getByRole("button", { name: /다음|건너뛰기/ }));
  fireEvent.click(screen.getByRole("button", { name: "3만원까지" }));
  fireEvent.click(screen.getByRole("button", { name: "신용카드" }));
}

describe("질문형 추천 창", () => {
  beforeEach(() => localStorage.clear());

  it("질문을 하나씩 보여주고 진행 단계를 표시한다", () => {
    render(<QuickRecommendModal myCards={makeMyCards()} onClose={vi.fn()} onOpenSimulator={vi.fn()} />);
    expect(screen.getByRole("dialog")).toHaveAccessibleName("질문으로 카드 추천받기");
    expect(screen.getByTestId("quick-recommend-progress")).toHaveTextContent("1 / 4");
    expect(screen.getByRole("heading", { name: "한 달에 카드를 얼마나 쓰세요?" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "50만원 안팎" }));
    expect(screen.getByTestId("quick-recommend-progress")).toHaveTextContent("2 / 4");
    expect(screen.getByRole("button", { name: "건너뛰기" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "이전 질문" }));
    expect(screen.getByRole("button", { name: "50만원 안팎" })).toHaveAttribute("aria-pressed", "true");
  });

  it("주로 쓰는 곳은 세 곳까지만 고를 수 있다", () => {
    render(<QuickRecommendModal myCards={makeMyCards()} onClose={vi.fn()} onOpenSimulator={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "30만원 안팎" }));
    for (const label of ["편의점", "카페/디저트", "주유"]) fireEvent.click(screen.getByRole("button", { name: label }));
    expect(screen.getByRole("button", { name: "외식" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "3곳 골랐어요 · 다음" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "주유" }));
    expect(screen.getByRole("button", { name: "외식" })).toBeEnabled();
  });

  it("답을 마치면 조건에 맞는 카드 세 장을 순혜택 순으로 보여준다", () => {
    render(<QuickRecommendModal myCards={makeMyCards()} onClose={vi.fn()} onOpenSimulator={vi.fn()} />);
    answerAll();
    const result = screen.getByTestId("quick-recommend-result");
    const items = within(result).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    for (const item of items) {
      expect(item).toHaveTextContent("신용");
      expect(item).toHaveTextContent(/월 순혜택 약 [\d,]+원/);
    }
  });

  it("결과에서 내 카드에 담고, 예상 지출로 시뮬레이터를 연다", () => {
    const myCards = makeMyCards();
    const onOpenSimulator = vi.fn();
    render(<QuickRecommendModal myCards={myCards} onClose={vi.fn()} onOpenSimulator={onOpenSimulator} />);
    answerAll();

    fireEvent.click(screen.getAllByRole("button", { name: /내 카드에 담기$/ })[0]);
    expect(myCards.toggle).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "시뮬레이터에서 자세히 보기" }));
    const spending = onOpenSimulator.mock.calls[0][0] as Record<string, number>;
    expect(Object.values(spending).reduce((a, b) => a + b, 0)).toBeGreaterThan(950_000);
    expect(spending.dining).toBeGreaterThan(spending.cafe);
  });

  it("다시 하기를 누르면 첫 질문으로 돌아간다", () => {
    render(<QuickRecommendModal myCards={makeMyCards()} onClose={vi.fn()} onOpenSimulator={vi.fn()} />);
    answerAll([]);
    fireEvent.click(screen.getByRole("button", { name: "다시 하기" }));
    expect(screen.getByTestId("quick-recommend-progress")).toHaveTextContent("1 / 4");
    expect(screen.getByRole("button", { name: "100만원 안팎" })).toHaveAttribute("aria-pressed", "false");
  });

  it("Esc를 누르면 닫힌다", () => {
    const onClose = vi.fn();
    render(<QuickRecommendModal myCards={makeMyCards()} onClose={onClose} onOpenSimulator={vi.fn()} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("갤러리 위의 버튼으로 창을 연다", async () => {
    render(<CatalogGallery myCards={makeMyCards()} />);
    fireEvent.click(screen.getByTestId("open-quick-recommend"));
    await waitFor(() => expect(screen.getByTestId("quick-recommend-modal")).toBeInTheDocument());
  });
});

describe("예상 지출을 시뮬레이터로 넘기기", () => {
  beforeEach(() => localStorage.clear());

  it("기존 내 지출을 백업하고 새 지출로 바꾼다", () => {
    localStorage.setItem(SPENDING_STORAGE_KEY, JSON.stringify({ cafe: 70000 }));
    expect(replaceStoredSpending({ dining: 300000 }, categories)).toBe(true);
    expect(JSON.parse(localStorage.getItem(SPENDING_BACKUP_KEY)!)).toMatchObject({ cafe: 70000 });
    expect(readStoredSpending(categories)).toMatchObject({ dining: 300000, cafe: 0 });
  });

  it("백업할 지출이 없으면 백업하지 않는다", () => {
    expect(replaceStoredSpending({ dining: 300000 }, categories)).toBe(false);
    expect(localStorage.getItem(SPENDING_BACKUP_KEY)).toBeNull();
  });

  it("질문형 추천에서 왔으면 전체 카드 기준으로 열고 안내를 보여준다", () => {
    replaceStoredSpending({ dining: 300000, onlineShopping: 200000 }, categories);
    render(
      <SimulatorPage
        myCards={makeMyCards()}
        onGoToGallery={vi.fn()}
        sharedSpending={{ source: "quiz", ratioOnly: false, hasBackup: false }}
      />,
    );
    expect(screen.getByTestId("shared-spending-notice")).toHaveTextContent("질문 답변으로 만든 예상 지출");
    expect(screen.getByRole("button", { name: "전체 카드 중 추천" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("top-card-banner")).toBeInTheDocument();
  });
});
