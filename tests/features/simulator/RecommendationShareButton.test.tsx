import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { RecommendationShareButton } from "@/features/simulator/RecommendationShareButton";
import { ToastProvider } from "@/contexts/ToastContext";

function setClipboard(writeText: ((text: string) => Promise<void>) | undefined) {
  Object.defineProperty(navigator, "clipboard", {
    value: writeText ? { writeText } : undefined,
    configurable: true,
    writable: true,
  });
}

function setShare(share: ((data: unknown) => Promise<void>) | undefined) {
  if (share) {
    Object.defineProperty(navigator, "share", { value: share, configurable: true, writable: true });
  } else {
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true, writable: true });
  }
  // jsdom에는 기본적으로 canShare가 없어, 존재 시 분기(canShare 검사)가 실행되지 않도록 지웁니다.
  delete (navigator as unknown as Record<string, unknown>).canShare;
}

/** 토스트 메시지는 sr-only live region과 토스트 패널에 동시에 나타나므로 전용 매처로 찾습니다. */
async function findToastText(text: string) {
  const matches = await screen.findAllByText(text);
  expect(matches.length).toBeGreaterThan(0);
  return matches[0];
}

function queryToastText(text: string) {
  return screen.queryAllByText(text);
}

function renderButton(props: Partial<React.ComponentProps<typeof RecommendationShareButton>> = {}) {
  const onGenerateText = props.onGenerateText ?? vi.fn().mockReturnValue("요약 텍스트");
  return render(
    <ToastProvider>
      <RecommendationShareButton title="추천 결과" onGenerateText={onGenerateText} {...props} />
    </ToastProvider>,
  );
}

describe("RecommendationShareButton", () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  afterEach(() => {
    setClipboard(undefined);
    setShare(undefined);
  });

  it("Web Share API를 지원하면 공유창을 열고 완료 상태와 성공 토스트를 보여준다", async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    setShare(shareMock);
    renderButton();

    fireEvent.click(screen.getByTestId("recommendation-share-btn"));

    await waitFor(() => expect(shareMock).toHaveBeenCalledWith({ title: "추천 결과", text: "요약 텍스트" }));
    await waitFor(() => expect(screen.getByText("복사 완료!")).toBeInTheDocument());
    await findToastText("추천 결과 공유창을 열었습니다.");

    await waitFor(() => expect(screen.queryByText("복사 완료!")).not.toBeInTheDocument(), { timeout: 3000 });
  });

  it("공유 시트를 취소하면 아무 토스트도 뜨지 않고 완료 상태로 바뀌지 않는다", async () => {
    const abortError = Object.assign(new Error("취소됨"), { name: "AbortError" });
    const shareMock = vi.fn().mockRejectedValue(abortError);
    setShare(shareMock);
    renderButton();

    fireEvent.click(screen.getByTestId("recommendation-share-btn"));

    await waitFor(() => expect(shareMock).toHaveBeenCalled());
    expect(screen.queryByText("복사 완료!")).not.toBeInTheDocument();
    expect(queryToastText("추천 결과 공유창을 열었습니다.")).toHaveLength(0);
  });

  it("Web Share가 없으면 클립보드로 복사하고, 복사 실패 시 실패 토스트를 보여준다", async () => {
    setShare(undefined);
    setClipboard(vi.fn().mockRejectedValue(new Error("거부됨")));
    renderButton();

    fireEvent.click(screen.getByTestId("recommendation-share-btn"));

    expect(await screen.findByText("결과 공유에 실패했습니다.")).toBeInTheDocument();
    expect(screen.queryByText("복사 완료!")).not.toBeInTheDocument();
  });

  it("옵션 드롭다운에서 '텍스트 클립보드에 복사'를 누르면 클립보드에 복사되고 2초 후 완료 표시가 사라진다", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard(writeText);
    renderButton();

    fireEvent.click(screen.getByTestId("recommendation-share-btn-options"));
    const dialog = screen.getByRole("dialog", { name: "공유 세부 옵션" });
    fireEvent.click(within(dialog).getByText("텍스트 클립보드에 복사"));

    expect(writeText).toHaveBeenCalledWith("요약 텍스트");
    expect(await screen.findByText("복사 완료!")).toBeInTheDocument();
    await findToastText("추천 결과가 클립보드에 복사되었습니다.");
    expect(screen.queryByRole("dialog", { name: "공유 세부 옵션" })).not.toBeInTheDocument();

    await waitFor(() => expect(screen.queryByText("복사 완료!")).not.toBeInTheDocument(), { timeout: 3000 });
  });

  it("강제 클립보드 복사가 실패하면 실패 토스트를 보여주고 완료 상태로 바뀌지 않는다", async () => {
    setClipboard(vi.fn().mockRejectedValue(new Error("거부됨")));
    renderButton();

    fireEvent.click(screen.getByTestId("recommendation-share-btn-options"));
    const dialog = screen.getByRole("dialog", { name: "공유 세부 옵션" });
    fireEvent.click(within(dialog).getByText("텍스트 클립보드에 복사"));

    expect(await screen.findByText("클립보드 복사에 실패했습니다.")).toBeInTheDocument();
    expect(screen.queryByText("복사 완료!")).not.toBeInTheDocument();
  });

  it("onGenerateLink가 주어지면 시뮬레이션 링크 복사 버튼이 나타나고, 세부 지출 포함 여부에 따라 문구가 달라진다", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard(writeText);
    const onGenerateLink = vi.fn().mockReturnValue("https://example.com/share");
    renderButton({ onGenerateLink });

    fireEvent.click(screen.getByTestId("recommendation-share-btn-options"));
    fireEvent.click(screen.getByTestId("recommendation-share-btn-copy-link"));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://example.com/share"));
    expect(onGenerateLink).toHaveBeenCalledWith({ includeSpendDetails: false });
    await findToastText("시뮬레이션 링크를 복사했습니다. 실제 금액 대신 지출 비율만 담겼습니다.");
  });

  it("onGenerateLink가 없으면 시뮬레이션 링크 복사 버튼이 렌더링되지 않는다", () => {
    renderButton();
    fireEvent.click(screen.getByTestId("recommendation-share-btn-options"));
    expect(screen.queryByTestId("recommendation-share-btn-copy-link")).not.toBeInTheDocument();
  });

  it("링크 복사가 실패하면 실패 토스트를 보여준다", async () => {
    setClipboard(vi.fn().mockRejectedValue(new Error("거부됨")));
    const onGenerateLink = vi.fn().mockReturnValue("https://example.com/share");
    renderButton({ onGenerateLink });

    fireEvent.click(screen.getByTestId("recommendation-share-btn-options"));
    fireEvent.click(screen.getByTestId("recommendation-share-btn-copy-link"));

    expect(await screen.findByText("링크 복사에 실패했습니다.")).toBeInTheDocument();
  });

  it("세부 지출액 포함 체크박스를 켜면 버튼 접근성 라벨과 링크 복사 문구가 달라진다", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard(writeText);
    const onGenerateLink = vi.fn().mockReturnValue("https://example.com/share?full=1");
    renderButton({ onGenerateLink });

    fireEvent.click(screen.getByTestId("recommendation-share-btn-options"));
    fireEvent.click(screen.getByLabelText("카테고리별 세부 지출액 포함"));
    expect(screen.getByLabelText("결과 공유 (세부 지출액 포함)")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("recommendation-share-btn-copy-link"));
    await waitFor(() => expect(onGenerateLink).toHaveBeenCalledWith({ includeSpendDetails: true }));
    await findToastText("시뮬레이션 링크를 복사했습니다. 링크에 지출 금액이 포함됩니다.");
  });

  it("드롭다운의 '외부 앱으로 바로 공유' 버튼도 주 버튼과 동일하게 공유를 실행한다", async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    setShare(shareMock);
    renderButton();

    fireEvent.click(screen.getByTestId("recommendation-share-btn-options"));
    fireEvent.click(screen.getByText("외부 앱으로 바로 공유 (SNS/메신저)"));

    await waitFor(() => expect(shareMock).toHaveBeenCalledWith({ title: "추천 결과", text: "요약 텍스트" }));
  });

  it("드롭다운이 열린 상태에서 바깥을 클릭하면 닫힌다", () => {
    renderButton();
    fireEvent.click(screen.getByTestId("recommendation-share-btn-options"));
    expect(screen.getByRole("dialog", { name: "공유 세부 옵션" })).toBeInTheDocument();

    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("dialog", { name: "공유 세부 옵션" })).not.toBeInTheDocument();
  });

  it("드롭다운이 열린 상태에서 Escape를 누르면 닫힌다", () => {
    renderButton();
    fireEvent.click(screen.getByTestId("recommendation-share-btn-options"));
    expect(screen.getByRole("dialog", { name: "공유 세부 옵션" })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "공유 세부 옵션" })).not.toBeInTheDocument();
  });

  it("언마운트 시 대기 중인 타이머를 정리한다", async () => {
    const clearSpy = vi.spyOn(window, "clearTimeout");
    setShare(vi.fn().mockResolvedValue(undefined));
    const { unmount } = renderButton();

    fireEvent.click(screen.getByTestId("recommendation-share-btn"));
    expect(await screen.findByText("복사 완료!")).toBeInTheDocument();

    unmount();
    expect(clearSpy).toHaveBeenCalled();
    clearSpy.mockRestore();
  });

  it("primary variant는 기본 라벨 대신 커스텀 label과 testId를 사용할 수 있다", () => {
    renderButton({ variant: "primary", label: "커스텀 공유", testId: "custom-share" });
    expect(screen.getByTestId("custom-share")).toHaveTextContent("커스텀 공유");
  });
});
