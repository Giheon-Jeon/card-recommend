import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadTextFile, toDateKey } from "@/lib/download";

describe("downloadTextFile", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("파일 이름과 내용 그대로 내려받고, 임시 링크와 Blob 주소를 정리한다", async () => {
    const createSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-url");
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    let clicked: { href: string; download: string } | undefined;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked = { href: this.href, download: this.download };
    });

    downloadTextFile("기록.csv", "한글 내용", "text/csv;charset=utf-8;");

    expect(clicked).toEqual({ href: "blob:mock-url", download: "기록.csv" });
    const blob = createSpy.mock.calls[0][0] as Blob;
    expect(blob.type).toContain("text/csv");
    expect(await blob.text()).toBe("한글 내용");
    expect(document.querySelector("a[download]")).toBeNull();

    expect(revokeSpy).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revokeSpy).toHaveBeenCalledWith("blob:mock-url");
  });
});

describe("toDateKey", () => {
  it("UTC가 아니라 로컬 날짜를 쓴다", () => {
    expect(toDateKey(new Date(2027, 0, 1, 0, 30))).toBe("2027-01-01");
    expect(toDateKey(new Date(2026, 11, 31, 23, 30))).toBe("2026-12-31");
  });
});
