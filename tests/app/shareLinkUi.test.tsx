import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { RecommendationShareButton } from "@/features/simulator/RecommendationShareButton";
import { CatalogGallery } from "@/features/gallery/CatalogGallery";
import { SimulatorPage } from "@/features/simulator/SimulatorPage";
import { SPENDING_BACKUP_KEY } from "@/lib/share/shareLink";
import { catalogCards } from "@/lib/catalog/loadCatalog";

describe("공유 링크 UI (#146)", () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  const originalClipboard = navigator.clipboard;

  beforeEach(() => {
    localStorage.clear();
    writeText.mockClear();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  });

  afterEach(() => {
    Object.defineProperty(navigator, "clipboard", { value: originalClipboard, configurable: true });
  });

  it("공유 옵션에서 시뮬레이션 링크를 복사하면 개인정보 보호 옵션이 링크 생성에 전달되어야 한다", async () => {
    const onGenerateLink = vi.fn().mockReturnValue("https://app.example/#tab=simulator&spend=cafe.1000000&ratio=1");
    render(
      <RecommendationShareButton
        onGenerateText={() => "요약"}
        onGenerateLink={onGenerateLink}
        title="추천"
        testId="share"
      />,
    );

    fireEvent.click(screen.getByTestId("share-options"));
    fireEvent.click(screen.getByTestId("share-copy-link"));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(onGenerateLink.mock.results[0].value));
    expect(onGenerateLink).toHaveBeenCalledWith({ includeSpendDetails: false });
  });

  it("링크 생성 함수가 없으면 링크 복사 액션을 보여주지 않아야 한다", () => {
    render(<RecommendationShareButton onGenerateText={() => "요약"} title="추천" testId="share" />);
    fireEvent.click(screen.getByTestId("share-options"));
    expect(screen.queryByTestId("share-copy-link")).not.toBeInTheDocument();
  });

  it("공유된 비교 카드 2장 이상으로 갤러리를 열면 비교 모달이 바로 열려야 한다", () => {
    const [a, b] = catalogCards;
    const myCards = { ids: [], add: vi.fn(), remove: vi.fn(), toggle: vi.fn(), has: vi.fn(() => false) };
    render(<CatalogGallery myCards={myCards} initialCompareIds={[a.sourceId, b.sourceId, 999999]} />);

    expect(screen.getByRole("heading", { name: "관심 카드 혜택 및 연회비 비교" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "카드 비교 서랍" })).toHaveTextContent("(2/3)");
  });

  it("공유 지출 안내에서 내 지출로 되돌리기를 누르면 백업한 지출로 복원해야 한다", () => {
    localStorage.setItem(SPENDING_BACKUP_KEY, JSON.stringify({ cafe: 70000 }));
    const myCards = {
      ids: [catalogCards[0].sourceId],
      items: [],
      add: vi.fn(),
      remove: vi.fn(),
      toggle: vi.fn(),
      has: vi.fn(() => true),
      importIds: vi.fn(),
      clear: vi.fn(),
    } as unknown as Parameters<typeof SimulatorPage>[0]["myCards"];

    render(
      <SimulatorPage
        myCards={myCards}
        onGoToGallery={vi.fn()}
        sharedSpending={{ ratioOnly: true, hasBackup: true }}
      />,
    );

    const notice = screen.getByTestId("shared-spending-notice");
    expect(notice).toHaveTextContent("실제 금액이 아닙니다");

    fireEvent.click(screen.getByRole("button", { name: "내 지출로 되돌리기" }));
    expect(screen.queryByTestId("shared-spending-notice")).not.toBeInTheDocument();
    expect(screen.getAllByText("70,000원").length).toBeGreaterThan(0);
    expect(localStorage.getItem(SPENDING_BACKUP_KEY)).toBeNull();
  });
});
