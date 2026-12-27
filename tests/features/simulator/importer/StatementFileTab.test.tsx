import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { StatementFileTab } from "@/features/simulator/importer/StatementFileTab";

const toastWarning = vi.fn();

vi.mock("@/contexts/useToast", () => ({
  useToast: () => ({
    toasts: [],
    showToast: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: toastWarning,
    dismissToast: vi.fn(),
    clearToasts: vi.fn(),
  }),
}));

describe("StatementFileTab", () => {
  beforeEach(() => {
    toastWarning.mockClear();
  });

  it("파일을 1개만 드롭하면 onSelect가 해당 파일로 호출되고 경고가 뜨지 않아야 한다", () => {
    const onSelect = vi.fn();
    render(
      <StatementFileTab file={null} onSelect={onSelect} onClear={vi.fn()} isAnalyzing={false} onAnalyze={vi.fn()} />
    );

    const file = new File(["dummy"], "statement.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const dropZone = screen.getByRole("button", { name: "카드사 결제 내역 엑셀 및 CSV 파일 업로드" });
    fireEvent.drop(dropZone, { dataTransfer: { files: [file] } });

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(file);
    expect(toastWarning).not.toHaveBeenCalled();
  });

  it("파일을 2개 이상 드롭하면 첫 번째 파일만 선택되고 1개만 지원한다는 경고가 떠야 한다", () => {
    const onSelect = vi.fn();
    render(
      <StatementFileTab file={null} onSelect={onSelect} onClear={vi.fn()} isAnalyzing={false} onAnalyze={vi.fn()} />
    );

    const file1 = new File(["dummy1"], "statement1.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const file2 = new File(["dummy2"], "statement2.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const dropZone = screen.getByRole("button", { name: "카드사 결제 내역 엑셀 및 CSV 파일 업로드" });
    fireEvent.drop(dropZone, { dataTransfer: { files: [file1, file2] } });

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(file1);
    expect(toastWarning).toHaveBeenCalledTimes(1);
    expect(toastWarning.mock.calls[0][0]).toContain("1개만");
  });
});
