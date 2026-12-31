import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { ReceiptTab } from "@/features/simulator/importer/ReceiptTab";
import type { BatchReceiptItem } from "@/lib/importer/batchReceiptOcr";
import type { BatchProgress } from "@/features/simulator/importer/useReceiptBatch";

function buildItem(overrides: Partial<BatchReceiptItem> = {}): BatchReceiptItem {
  return {
    id: "item-1",
    file: new File(["dummy"], "receipt.jpg", { type: "image/jpeg" }),
    previewUrl: "",
    status: "pending",
    ...overrides,
  };
}

const NO_PROGRESS: BatchProgress = { completed: 0, total: 0 };

function baseProps(overrides: Partial<React.ComponentProps<typeof ReceiptTab>> = {}) {
  return {
    queue: [],
    progress: NO_PROGRESS,
    hasApiKey: true,
    isAnalyzing: false,
    onAddFiles: vi.fn(),
    onRemove: vi.fn(),
    onClear: vi.fn(),
    onAnalyze: vi.fn(),
    onRetry: vi.fn(),
    onAbort: vi.fn(),
    ...overrides,
  };
}

describe("ReceiptTab - 빈 큐", () => {
  it("큐가 비어 있으면 드롭존이 표시되고, 클릭하면 숨겨진 파일 입력이 열린다", () => {
    render(<ReceiptTab {...baseProps()} />);
    const dropzone = screen.getByRole("button", { name: "영수증 또는 이용 명세서 캡처 이미지 업로드" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const clickSpy = vi.spyOn(input, "click").mockImplementation(() => {});

    fireEvent.click(dropzone);
    expect(clickSpy).toHaveBeenCalled();
    clickSpy.mockRestore();
  });

  it("파일을 선택하면 onAddFiles가 선택된 파일들과 함께 호출된다", () => {
    const onAddFiles = vi.fn();
    render(<ReceiptTab {...baseProps({ onAddFiles })} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "a.jpg", { type: "image/jpeg" });

    fireEvent.change(input, { target: { files: [file] } });
    expect(onAddFiles).toHaveBeenCalledWith([file]);
  });

  it("선택한 파일이 없으면 onAddFiles가 호출되지 않는다", () => {
    const onAddFiles = vi.fn();
    render(<ReceiptTab {...baseProps({ onAddFiles })} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, { target: { files: [] } });
    expect(onAddFiles).not.toHaveBeenCalled();
  });

  it("hasApiKey가 false면 API 키 등록 안내 배너가 보인다", () => {
    render(<ReceiptTab {...baseProps({ hasApiKey: false })} />);
    expect(screen.getByText(/Gemini API Key/)).toBeInTheDocument();
  });

  it("hasApiKey가 true면 안내 배너가 보이지 않는다", () => {
    render(<ReceiptTab {...baseProps({ hasApiKey: true })} />);
    expect(screen.queryByText(/Gemini API Key/)).not.toBeInTheDocument();
  });
});

describe("ReceiptTab - 큐에 항목이 있을 때", () => {
  it("큐 개수를 보여주고, '영수증 추가'를 누르면 파일 입력이 열린다", () => {
    render(<ReceiptTab {...baseProps({ queue: [buildItem()] })} />);
    expect(screen.getByText("1 / 10장")).toBeInTheDocument();

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const clickSpy = vi.spyOn(input, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByText("영수증 추가"));
    expect(clickSpy).toHaveBeenCalled();
    clickSpy.mockRestore();
  });

  it("최대 개수에 도달하면 '영수증 추가' 버튼이 사라진다", () => {
    const queue = Array.from({ length: 10 }, (_, i) => buildItem({ id: `item-${i}` }));
    render(<ReceiptTab {...baseProps({ queue })} />);
    expect(screen.queryByText("영수증 추가")).not.toBeInTheDocument();
  });

  it("'전체 비우기'를 누르면 onClear가 호출된다", () => {
    const onClear = vi.fn();
    render(<ReceiptTab {...baseProps({ queue: [buildItem()], onClear })} />);
    fireEvent.click(screen.getByText("전체 비우기"));
    expect(onClear).toHaveBeenCalled();
  });

  it("분석 중에는 '영수증 추가'와 '전체 비우기' 버튼이 비활성화된다", () => {
    render(<ReceiptTab {...baseProps({ queue: [buildItem()], isAnalyzing: true })} />);
    expect(screen.getByText("영수증 추가").closest("button")).toBeDisabled();
    expect(screen.getByText("전체 비우기").closest("button")).toBeDisabled();
  });

  it("분석 버튼을 누르면 onAnalyze가 호출된다", () => {
    const onAnalyze = vi.fn();
    render(<ReceiptTab {...baseProps({ queue: [buildItem()], onAnalyze })} />);
    fireEvent.click(screen.getByText(/영수증 분석 시작/));
    expect(onAnalyze).toHaveBeenCalled();
  });

  it("분석 중에는 분석 시작 버튼 대신 중단 버튼이 보이고, 누르면 onAbort가 호출된다", () => {
    const onAbort = vi.fn();
    render(<ReceiptTab {...baseProps({ queue: [buildItem()], isAnalyzing: true, onAbort })} />);
    expect(screen.queryByText(/영수증 분석 시작/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("분석 중단"));
    expect(onAbort).toHaveBeenCalled();
  });

  it("진행률이 0보다 크면 분석 중이 아니어도 진행 상태 바가 보인다", () => {
    render(
      <ReceiptTab
        {...baseProps({ queue: [buildItem({ status: "completed" })], progress: { completed: 1, total: 1 } })}
      />,
    );
    expect(screen.getByText("분석 진행 상태")).toBeInTheDocument();
    expect(screen.getByText("1 / 1 완료 (100%)")).toBeInTheDocument();
  });

  it("분석 중에는 현재 분석 중인 파일명이 표시된다", () => {
    render(
      <ReceiptTab
        {...baseProps({
          queue: [buildItem({ status: "processing" })],
          isAnalyzing: true,
          progress: { completed: 0, total: 1, currentName: "영수증1.jpg" },
        })}
      />,
    );
    expect(screen.getByText(/현재 분석 중: 영수증1\.jpg/)).toBeInTheDocument();
  });

  it("대기/완료/실패 상태별 뱃지가 올바르게 표시된다", () => {
    render(
      <ReceiptTab
        {...baseProps({
          queue: [
            buildItem({ id: "p", status: "pending" }),
            buildItem({ id: "c", status: "completed", parsedItems: [{ merchant: "스타벅스", amount: 5000, date: "2026-01-01", category: "cafe" }] }),
            buildItem({ id: "e", status: "error", errorMessage: "분석 실패: 네트워크 오류" }),
          ],
        })}
      />,
    );
    expect(screen.getByText("대기중")).toBeInTheDocument();
    expect(screen.getByText("1건 완료")).toBeInTheDocument();
    expect(screen.getByText("실패")).toBeInTheDocument();
    expect(screen.getByText("분석 실패: 네트워크 오류")).toBeInTheDocument();
  });

  it("실패한 항목의 재시도 버튼을 누르면 onRetry가 해당 id와 함께 호출된다", () => {
    const onRetry = vi.fn();
    render(
      <ReceiptTab
        {...baseProps({ queue: [buildItem({ id: "err-1", status: "error", errorMessage: "실패" })], onRetry })}
      />,
    );
    fireEvent.click(screen.getByText("재시도"));
    expect(onRetry).toHaveBeenCalledWith("err-1");
  });

  it("분석 중에는 재시도 버튼이 비활성화된다", () => {
    render(
      <ReceiptTab
        {...baseProps({
          queue: [buildItem({ id: "err-1", status: "error", errorMessage: "실패" })],
          isAnalyzing: true,
        })}
      />,
    );
    expect(screen.getByText("재시도").closest("button")).toBeDisabled();
  });

  it("항목 삭제 버튼을 누르면 onRemove가 해당 id와 함께 호출된다", () => {
    const onRemove = vi.fn();
    render(<ReceiptTab {...baseProps({ queue: [buildItem({ id: "rm-1" })], onRemove })} />);
    fireEvent.click(screen.getByLabelText("영수증 항목 삭제"));
    expect(onRemove).toHaveBeenCalledWith("rm-1");
  });

  it("분석 중에는 삭제 버튼이 렌더링되지 않는다", () => {
    render(<ReceiptTab {...baseProps({ queue: [buildItem()], isAnalyzing: true })} />);
    expect(screen.queryByLabelText("영수증 항목 삭제")).not.toBeInTheDocument();
  });

  it("미리보기 URL이 없으면 업로드 아이콘 placeholder가 표시된다", () => {
    render(<ReceiptTab {...baseProps({ queue: [buildItem({ previewUrl: "" })] })} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("미리보기 URL이 있으면 이미지가 표시된다", () => {
    render(<ReceiptTab {...baseProps({ queue: [buildItem({ previewUrl: "blob:preview-1" })] })} />);
    expect(screen.getByRole("img", { name: "Preview 1" })).toHaveAttribute("src", "blob:preview-1");
  });
});
