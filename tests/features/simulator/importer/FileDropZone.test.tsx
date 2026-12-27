import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { FileDropZone } from "@/features/simulator/importer/FileDropZone";

describe("FileDropZone", () => {
  it("아이콘·제목·힌트 텍스트를 렌더링한다", () => {
    render(
      <FileDropZone
        ariaLabel="테스트 업로드 영역"
        icon={<span data-testid="icon" />}
        title="제목 텍스트"
        hint="최대 10MB, JPG/PNG/WebP 지원"
        onClick={vi.fn()}
        onFiles={vi.fn()}
      />
    );

    expect(screen.getByTestId("icon")).toBeInTheDocument();
    expect(screen.getByText("제목 텍스트")).toBeInTheDocument();
    expect(screen.getByText("최대 10MB, JPG/PNG/WebP 지원")).toBeInTheDocument();
  });

  it("버튼의 접근 가능한 이름(aria-label)과 별개로 힌트 텍스트가 aria-describedby로 연결되어야 한다", () => {
    render(
      <FileDropZone
        ariaLabel="테스트 업로드 영역"
        icon={<span />}
        title="제목 텍스트"
        hint="최대 10MB, JPG/PNG/WebP 지원"
        onClick={vi.fn()}
        onFiles={vi.fn()}
      />
    );

    const button = screen.getByRole("button", { name: "테스트 업로드 영역" });
    const describedById = button.getAttribute("aria-describedby");
    expect(describedById).toBeTruthy();

    const hintEl = document.getElementById(describedById as string);
    expect(hintEl).not.toBeNull();
    expect(hintEl?.textContent).toBe("최대 10MB, JPG/PNG/WebP 지원");
  });

  it("클릭하면 onClick 콜백이 호출되어야 한다", () => {
    const onClick = vi.fn();
    render(
      <FileDropZone
        ariaLabel="테스트 업로드 영역"
        icon={<span />}
        title="제목"
        hint="힌트"
        onClick={onClick}
        onFiles={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "테스트 업로드 영역" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("파일을 드롭하면 onFiles 콜백에 드롭된 파일 목록이 전달되어야 한다", () => {
    const onFiles = vi.fn();
    render(
      <FileDropZone
        ariaLabel="테스트 업로드 영역"
        icon={<span />}
        title="제목"
        hint="힌트"
        onClick={vi.fn()}
        onFiles={onFiles}
      />
    );

    const file = new File(["dummy"], "test.jpg", { type: "image/jpeg" });
    const button = screen.getByRole("button", { name: "테스트 업로드 영역" });

    fireEvent.drop(button, { dataTransfer: { files: [file] } });

    expect(onFiles).toHaveBeenCalledTimes(1);
    expect(onFiles.mock.calls[0][0]).toEqual([file]);
  });

  it("드래그가 영역 위에 있을 때 강조 스타일이 적용되고 벗어나면 해제되어야 한다", () => {
    render(
      <FileDropZone
        ariaLabel="테스트 업로드 영역"
        icon={<span />}
        title="제목"
        hint="힌트"
        onClick={vi.fn()}
        onFiles={vi.fn()}
      />
    );

    const button = screen.getByRole("button", { name: "테스트 업로드 영역" });

    fireEvent.dragOver(button);
    expect(button.className).toContain("border-indigo-500");

    fireEvent.dragLeave(button);
    expect(button.className).not.toContain("border-indigo-500");
  });
});
