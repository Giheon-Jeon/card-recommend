import { useState } from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import axe from "axe-core";
import { MyCardsPage } from "@/features/my-cards/MyCardsPage";
import { ToastProvider } from "@/contexts/ToastContext";
import * as myCardsBackupModule from "@/lib/my-cards/myCardsBackup";
import { useMyCards, type MyCards } from "@/lib/my-cards/myCards";

/** 실제 useMyCards로 동작하는 페이지 (발급월 등 메타 입력처럼 상태가 바뀌는 흐름 검증용) */
function MyCardsPageWithStorage({ ids, currentDate }: { ids: number[]; currentDate?: Date }) {
  const [seeded] = useState(() => {
    localStorage.setItem("card-recommend:my-cards", JSON.stringify(ids));
    localStorage.removeItem("card-recommend:my-cards-meta");
    return true;
  });
  const myCards = useMyCards();
  return seeded ? <MyCardsPage myCards={myCards} currentDate={currentDate} /> : null;
}

describe("MyCardsPage Component", () => {
  const mockMyCards: MyCards = {
    ids: [1, 2],
    items: [{ sourceId: 1 }, { sourceId: 2 }],
    getCardMeta: () => ({}),
    updateCardMeta: vi.fn(),
    add: vi.fn(),
    remove: vi.fn(),
    toggle: vi.fn(),
    has: vi.fn((id: number) => id === 1 || id === 2),
    importIds: vi.fn(() => 2),
    clear: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("카드가 없을 때 빈 화면과 불러오기 버튼이 렌더링되어야 한다", () => {
    const emptyMyCards = {
      ...mockMyCards,
      ids: [],
      has: vi.fn(() => false),
    };

    render(
      <ToastProvider>
        <MyCardsPage myCards={emptyMyCards} />
      </ToastProvider>
    );

    expect(screen.getByText("아직 담아둔 카드가 없습니다.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /백업 파일 불러오기/ })).toBeInTheDocument();
  });

  it("카드가 있을 때 카드 목록과 상단 백업/불러오기 버튼이 렌더링되어야 한다", () => {
    render(
      <ToastProvider>
        <MyCardsPage myCards={mockMyCards} />
      </ToastProvider>
    );

    expect(screen.getByRole("heading", { name: "내 카드" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /백업 다운로드/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /불러오기/ })).toBeInTheDocument();
  });

  it("백업 다운로드 버튼 클릭 시 downloadMyCardsBackup이 호출되어야 한다", () => {
    const spyDownload = vi.spyOn(myCardsBackupModule, "downloadMyCardsBackup").mockImplementation(() => {});

    render(
      <ToastProvider>
        <MyCardsPage myCards={mockMyCards} />
      </ToastProvider>
    );

    const downloadBtn = screen.getByRole("button", { name: /백업 다운로드/ });
    fireEvent.click(downloadBtn);

    expect(spyDownload).toHaveBeenCalledWith(mockMyCards.ids, mockMyCards.items, []);
    expect(screen.getByRole("status")).toHaveTextContent("내 카드 목록 백업 파일이 다운로드되었습니다.");
  });

  it("유효한 JSON 파일 업로드 시 importIds가 호출되고 성공 토스트가 표시되어야 한다", async () => {
    render(
      <ToastProvider>
        <MyCardsPage myCards={mockMyCards} />
      </ToastProvider>
    );

    const fileInput = screen.getByTestId("my-cards-file-input") as HTMLInputElement;
    const validJson = JSON.stringify({
      version: 1,
      exportedAt: "2026-09-11T00:00:00.000Z",
      cardCount: 2,
      cardIds: [10, 20],
    });

    const file = new File([validJson], "backup.json", { type: "application/json" });

    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(mockMyCards.importIds).toHaveBeenCalledWith([10, 20], "merge", undefined);
      const status = screen.getByRole("status");
      expect(status).toHaveTextContent("성공적으로 불러왔습니다");
    });
  });

  it("잘못된 JSON 파일 업로드 시 스키마 검증 실패 및 에러 토스트가 표시되어야 한다", async () => {
    render(
      <ToastProvider>
        <MyCardsPage myCards={mockMyCards} />
      </ToastProvider>
    );

    const fileInput = screen.getByTestId("my-cards-file-input") as HTMLInputElement;
    const invalidJson = JSON.stringify({ wrongField: "notValid" });

    const file = new File([invalidJson], "broken.json", { type: "application/json" });

    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(mockMyCards.importIds).not.toHaveBeenCalled();
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("일치하지 않는 형식");
    });
  });

  it("카드사별 통계 그리드가 정상적으로 렌더링되어야 한다", () => {
    render(
      <ToastProvider>
        <MyCardsPage myCards={mockMyCards} />
      </ToastProvider>
    );

    const statsGrid = screen.getByTestId("issuer-stats-grid");
    expect(statsGrid).toBeInTheDocument();
    expect(screen.getByText("카드사별 보유 현황")).toBeInTheDocument();
    // mockMyCards.ids [1, 2]는 둘 다 신한카드이므로 2장 표시
    expect(screen.getAllByText("신한카드").length).toBeGreaterThan(0);
  });

  it("전체 비우기 버튼 클릭 시 confirm 확인 시 clear가 호출되고 안내 토스트가 표시되어야 한다", () => {
    window.confirm = vi.fn().mockReturnValue(true);

    render(
      <ToastProvider>
        <MyCardsPage myCards={mockMyCards} />
      </ToastProvider>
    );

    const clearBtn = screen.getByRole("button", { name: /전체 비우기/ });
    fireEvent.click(clearBtn);

    expect(window.confirm).toHaveBeenCalledWith("담아둔 모든 카드를 삭제하시겠습니까?");
    expect(mockMyCards.clear).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("담아둔 모든 카드를 삭제했습니다.");
  });

  it("전체 비우기 버튼 클릭 시 confirm 취소 시 clear가 호출되지 않아야 한다", () => {
    window.confirm = vi.fn().mockReturnValue(false);

    render(
      <ToastProvider>
        <MyCardsPage myCards={mockMyCards} />
      </ToastProvider>
    );

    const clearBtn = screen.getByRole("button", { name: /전체 비우기/ });
    fireEvent.click(clearBtn);

    expect(window.confirm).toHaveBeenCalled();
    expect(mockMyCards.clear).not.toHaveBeenCalled();
  });

  it("상단 불러오기 버튼 클릭 시 복원 모드 선택 모달이 열리고 취소 버튼으로 닫을 수 있어야 한다", () => {
    render(
      <ToastProvider>
        <MyCardsPage myCards={mockMyCards} />
      </ToastProvider>
    );

    const openModalBtn = screen.getByRole("button", { name: /불러오기/ });
    fireEvent.click(openModalBtn);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("내 카드 불러오기 방식 선택")).toBeInTheDocument();
    const mergeRadio = screen.getByDisplayValue("merge");
    expect(mergeRadio).toBeChecked();

    const cancelBtn = screen.getByRole("button", { name: "취소" });
    fireEvent.click(cancelBtn);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("불러오기 모달에서 덮어쓰기 모드 선택 후 파일 업로드 시 overwrite로 importIds가 호출되어야 한다", async () => {
    render(
      <ToastProvider>
        <MyCardsPage myCards={mockMyCards} />
      </ToastProvider>
    );

    const openModalBtn = screen.getByRole("button", { name: /불러오기/ });
    fireEvent.click(openModalBtn);

    const overwriteRadio = screen.getByDisplayValue("overwrite");
    fireEvent.click(overwriteRadio);
    expect(overwriteRadio).toBeChecked();

    const fileInput = screen.getByTestId("my-cards-file-input") as HTMLInputElement;
    const validJson = JSON.stringify({
      version: 1,
      exportedAt: "2026-09-11T00:00:00.000Z",
      cardCount: 2,
      cardIds: [30, 40],
    });
    const file = new File([validJson], "backup-overwrite.json", { type: "application/json" });

    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(mockMyCards.importIds).toHaveBeenCalledWith([30, 40], "overwrite", undefined);
      expect(screen.getByRole("status")).toHaveTextContent("기존 카드를 대체하여 총 2장을 불러왔습니다.");
    });
  });

  it("불러오기 모달에서 Escape 키 입력 시 모달이 닫히고 배경 스크롤이 복원되어야 한다", () => {
    document.body.style.overflow = "auto";

    render(
      <ToastProvider>
        <MyCardsPage myCards={mockMyCards} />
      </ToastProvider>
    );

    const openModalBtn = screen.getByRole("button", { name: /불러오기/ });
    fireEvent.click(openModalBtn);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.keyDown(window, { key: "Escape" });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("auto");
  });

  it("전월 실적 트래커 컨트롤 바와 각 카드별 실적 진행바가 렌더링되어야 한다", () => {
    render(
      <ToastProvider>
        <MyCardsPage myCards={mockMyCards} />
      </ToastProvider>
    );

    expect(screen.getByTestId("performance-tracker-control-bar")).toBeInTheDocument();
    expect(screen.getByLabelText("이번 달 월 지출액 입력")).toBeInTheDocument();
    expect(screen.getByText("시뮬레이터 지출 가져오기")).toBeInTheDocument();

    const progressbars = screen.getAllByRole("progressbar");
    expect(progressbars.length).toBe(mockMyCards.ids.length);
  });

  it("월 지출액 입력값 변경 시 실적 달성 현황 및 진행바가 갱신되어야 한다", () => {
    render(
      <ToastProvider>
        <MyCardsPage myCards={mockMyCards} />
      </ToastProvider>
    );

    const spendInput = screen.getByLabelText("이번 달 월 지출액 입력");
    fireEvent.change(spendInput, { target: { value: "1500000" } });

    expect(screen.getByTestId("overview-met-count")).toHaveTextContent("총 2장 중 2장 달성");
  });

  it("시뮬레이터 지출 가져오기 버튼 클릭 시 알림 토스트가 표시되어야 한다", () => {
    render(
      <ToastProvider>
        <MyCardsPage myCards={mockMyCards} />
      </ToastProvider>
    );

    const loadBtn = screen.getByRole("button", { name: /시뮬레이터 지출 가져오기/ });
    fireEvent.click(loadBtn);

    const status = screen.getByRole("status");
    expect(status).toBeInTheDocument();
  });

  it("내 카드 타일에서 발급월/청구월/유효기간 인라인 입력 시 청구 임박(D-30 이내) 경고 뱃지와 알림이 표시되어야 한다", () => {
    // 기준일: 2026-10-29 -> 11월 청구 설정 시 D-3 임박
    render(
      <ToastProvider>
        <MyCardsPageWithStorage ids={[1, 2]} currentDate={new Date(2026, 9, 29)} />
      </ToastProvider>
    );

    const issuedInput = screen.getByTestId("issued-month-input-1") as HTMLInputElement;
    fireEvent.change(issuedInput, { target: { value: "2024-11" } });

    // 발급월 2024-11 입력으로 청구월이 11월로 자동 설정되어 D-3 경고 뱃지 노출
    const urgentBadge = screen.getByTestId("annual-fee-urgent-badge");
    expect(urgentBadge).toHaveTextContent("연회비 청구 D-3 (11월)");
    expect(screen.getByTestId("annual-fee-urgent-alert")).toHaveTextContent("3일 남았습니다");
    expect(screen.getByTestId("overview-urgent-fee-count")).toHaveTextContent("연회비 청구 임박 1장");

    // 유효기간 입력 검증
    const expiryInput = screen.getByTestId("expiry-date-input-1") as HTMLInputElement;
    fireEvent.change(expiryInput, { target: { value: "11/29" } });
    fireEvent.blur(expiryInput);

    expect(screen.getByTestId("card-expiry-badge")).toHaveTextContent("유효기간 11/29");
  });

  it("월 지출액에 따라 갱신/해지 의사결정 보조 위젯이 '유지 권장'과 '해지/교체 검토'로 전환되어야 한다", () => {
    render(
      <ToastProvider>
        <MyCardsPageWithStorage ids={[1, 2]} currentDate={new Date(2026, 9, 29)} />
      </ToastProvider>
    );

    // 기본 월 지출액 50만원에서는 혜택이 연회비를 초과하여 '유지 권장' 표시
    const badgesBefore = screen.getAllByTestId("renewal-decision-badge");
    expect(badgesBefore[0]).toHaveTextContent("유지 권장");

    // 월 지출액을 0원으로 변경하면 실적 미달로 '해지/교체 검토'로 전환
    const spendInput = screen.getByLabelText("이번 달 월 지출액 입력");
    fireEvent.change(spendInput, { target: { value: "0" } });

    const badgesAfter = screen.getAllByTestId("renewal-decision-badge");
    expect(badgesAfter[0]).toHaveTextContent("해지/교체 검토");
  });

  it("인라인 입력 폼과 갱신/해지 위젯이 포함된 상태에서 WCAG 접근성 위반이 없어야 한다", async () => {
    const { container } = render(
      <ToastProvider>
        <MyCardsPageWithStorage ids={[1, 2]} currentDate={new Date(2026, 9, 29)} />
      </ToastProvider>
    );

    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});

describe("MyCardsPage - 직접 등록한 카드 (#142)", () => {
  const emptyMyCards: MyCards = {
    ids: [],
    items: [],
    getCardMeta: () => ({}),
    updateCardMeta: vi.fn(),
    add: vi.fn(),
    remove: vi.fn(),
    toggle: vi.fn(),
    has: vi.fn(() => false),
    importIds: vi.fn(() => 0),
    clear: vi.fn(),
  };

  beforeEach(() => {
    localStorage.clear();
  });

  it("카드를 직접 등록하면 목록에 나타나고, 수정·삭제할 수 있어야 한다", () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(
      <ToastProvider>
        <MyCardsPage myCards={emptyMyCards} />
      </ToastProvider>,
    );

    expect(screen.getByText("아직 직접 등록한 카드가 없습니다.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "카드 직접 등록" }));

    fireEvent.change(screen.getByLabelText("카드 이름"), { target: { value: "동네 지역화폐" } });
    fireEvent.change(screen.getByLabelText("전월실적 (원 이상)"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("1구간 혜택 1 카테고리"), { target: { value: "mart" } });
    fireEvent.change(screen.getByLabelText("1구간 혜택 1 혜택률"), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "카드 등록" }));

    const section = screen.getByTestId("custom-cards-section");
    expect(section).toHaveTextContent("동네 지역화폐");
    expect(section).toHaveTextContent("실적 조건 없음: 대형마트/슈퍼 7%");
    expect(JSON.parse(localStorage.getItem("card-recommend:custom-cards")!)).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "동네 지역화폐 수정" }));
    expect(screen.getByLabelText("카드 이름")).toHaveValue("동네 지역화폐");
    fireEvent.change(screen.getByLabelText("카드 이름"), { target: { value: "동네 지역화폐 2" } });
    fireEvent.click(screen.getByRole("button", { name: "수정 내용 저장" }));
    expect(section).toHaveTextContent("동네 지역화폐 2");

    fireEvent.click(screen.getByRole("button", { name: "동네 지역화폐 2 삭제" }));
    expect(confirmSpy).toHaveBeenCalled();
    expect(screen.getByText("아직 직접 등록한 카드가 없습니다.")).toBeInTheDocument();
    confirmSpy.mockRestore();
  });
});
