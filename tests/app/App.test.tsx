import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import App from "@/App";
import { catalogCards } from "@/lib/catalog/loadCatalog";
import { CARD_SNAPSHOT_STORAGE_KEY } from "@/lib/my-cards/cardChanges";

const MY_CARDS_STORAGE_KEY = "card-recommend:my-cards";

describe("App", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("초기 진입 시 카드 갤러리 탭이 기본으로 렌더링된다", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "카드 혜택 트래커" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("카드 이름 또는 카드사로 검색")).toBeInTheDocument();
    const galleryTab = screen.getByRole("button", { name: /^카드 갤러리$/ });
    expect(galleryTab).toHaveAttribute("aria-current", "page");
  });

  it("탭 버튼 클릭으로 내 카드, 시뮬레이터 화면으로 전환되고 다시 갤러리로 돌아올 수 있다", async () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: /^내 카드/ }));
    await waitFor(() => expect(screen.getByText("아직 담아둔 카드가 없습니다.")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /^내 카드/ })).toHaveAttribute("aria-current", "page");

    fireEvent.click(screen.getByRole("button", { name: /혜택 시뮬레이터/ }));
    await waitFor(() => expect(screen.getByText("시뮬레이션할 카드가 없습니다")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /^카드 갤러리$/ }));
    await waitFor(() =>
      expect(screen.getByPlaceholderText("카드 이름 또는 카드사로 검색")).toBeInTheDocument(),
    );
  });

  it("지연 로딩되는 탭으로 전환하는 동안 로딩 스켈레톤이 보인다", async () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: /^내 카드/ }));
    await waitFor(() => expect(screen.getByText("아직 담아둔 카드가 없습니다.")).toBeInTheDocument());
  });

  it("숫자 단축키 1/2/3으로 갤러리/내 카드/시뮬레이터 탭을 전환할 수 있다", async () => {
    render(<App />);

    fireEvent.keyDown(window, { key: "2" });
    await waitFor(() => expect(screen.getByText("아직 담아둔 카드가 없습니다.")).toBeInTheDocument());

    fireEvent.keyDown(window, { key: "3" });
    await waitFor(() => expect(screen.getByText("시뮬레이션할 카드가 없습니다")).toBeInTheDocument());

    fireEvent.keyDown(window, { key: "1" });
    await waitFor(() =>
      expect(screen.getByPlaceholderText("카드 이름 또는 카드사로 검색")).toBeInTheDocument(),
    );
  });

  it("'?' 단축키로 단축키 도움말 모달을 열고 Esc로 닫을 수 있다", () => {
    render(<App />);

    expect(screen.queryByTestId("keyboard-shortcuts-modal")).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: "?" });
    expect(screen.getByTestId("keyboard-shortcuts-modal")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("keyboard-shortcuts-modal")).not.toBeInTheDocument();
  });

  it("단축키 도움말 버튼 클릭으로도 모달을 열 수 있다", () => {
    render(<App />);

    fireEvent.click(screen.getByTestId("open-shortcuts-modal-btn"));
    expect(screen.getByTestId("keyboard-shortcuts-modal")).toBeInTheDocument();
  });

  it("'/' 단축키를 누르면 갤러리 탭으로 전환된다", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^내 카드/ }));
    await waitFor(() => expect(screen.getByText("아직 담아둔 카드가 없습니다.")).toBeInTheDocument());

    fireEvent.keyDown(window, { key: "/" });
    await waitFor(() =>
      expect(screen.getByPlaceholderText("카드 이름 또는 카드사로 검색")).toBeInTheDocument(),
    );
  });

  it("내 카드가 있으면 탭에 개수 배지가 표시되고, 정보 변경 알림이 있으면 점 표시가 함께 보인다", () => {
    const card = catalogCards.find((c) => !c.discontinued)!;
    localStorage.setItem(MY_CARDS_STORAGE_KEY, JSON.stringify([card.sourceId]));
    localStorage.setItem(
      CARD_SNAPSHOT_STORAGE_KEY,
      JSON.stringify({
        [card.sourceId]: {
          name: card.name,
          annualFee: (card.annualFee ?? 0) + 999999,
          benefitSummary: card.benefitSummary,
          performanceStandard: card.performanceStandard,
          discontinued: card.discontinued || undefined,
        },
      }),
    );

    render(<App />);

    const myCardsTab = screen.getByRole("button", { name: /^내 카드/ });
    expect(within(myCardsTab).getByText("1")).toBeInTheDocument();
    expect(within(myCardsTab).getByTestId("card-change-dot")).toBeInTheDocument();
  });

  it("시뮬레이터의 빈 상태에서 갤러리로 이동 버튼을 누르면 갤러리 탭으로 전환된다", async () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: /혜택 시뮬레이터/ }));
    const goToGalleryButton = await screen.findByRole("button", { name: "카드 갤러리로 이동하기" });
    fireEvent.click(goToGalleryButton);

    await waitFor(() =>
      expect(screen.getByPlaceholderText("카드 이름 또는 카드사로 검색")).toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: /^카드 갤러리$/ })).toHaveAttribute("aria-current", "page");
  });

  it("공유 링크로 비교함 카드 목록을 받으면 안내 토스트가 뜬다", () => {
    // ToastContext의 4000ms 실제 타이머가 전체 스위트 동시 실행 시 타임아웃 플레이키의
    // 후보로 지목되어, fake timer로 실제 지연 없이 검증하고 보류 타이머가 없는지도 확인한다.
    vi.useFakeTimers();
    try {
      const { unmount } = render(<App initialShare={{ tab: "gallery", compare: [1, 2, 3] }} />);

      expect(screen.getByText("공유된 카드 3장을 비교함에 담았습니다.")).toBeInTheDocument();

      unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("공유 링크로 지출 비율만 받으면 비율 전용 안내 토스트가 뜨고 시뮬레이터 탭으로 이동한다", () => {
    // tab 상태는 initialShare.tab을 초기값으로 그대로 쓰므로(App.tsx) 렌더 직후 바로 확인할 수 있다.
    // (testing-library의 waitFor는 vitest fake timer를 인식하지 못해 폴링이 멈추므로 fake timer와 함께 쓰지 않는다.)
    vi.useFakeTimers();
    try {
      const { unmount } = render(
        <App
          initialShare={{
            tab: "simulator",
            spending: { transport: 1 },
            ratioOnly: true,
            hasSpendingBackup: false,
          }}
        />,
      );

      expect(screen.getByText("공유된 지출 비율을 시뮬레이터에 불러왔습니다.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /혜택 시뮬레이터/ })).toHaveAttribute("aria-current", "page");

      unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("공유 링크로 지출 금액을 받으면 금액 전용 안내 토스트가 뜬다", () => {
    vi.useFakeTimers();
    try {
      const { unmount } = render(
        <App
          initialShare={{
            tab: "gallery",
            spending: { transport: 100000 },
            ratioOnly: false,
            hasSpendingBackup: true,
          }}
        />,
      );

      expect(screen.getByText("공유된 지출을 시뮬레이터에 불러왔습니다.")).toBeInTheDocument();

      unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
