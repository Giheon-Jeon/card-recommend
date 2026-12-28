import { renderHook, act, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { useReceiptBatch } from "@/features/simulator/importer/useReceiptBatch";
import * as importerParser from "@/lib/importer/importerParser";

function createMockFile(name: string, size = 100, type = "image/jpeg"): File {
  return new File([new Uint8Array(size)], name, { type });
}

describe("useReceiptBatch", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  function setup() {
    const setIsAnalyzing = vi.fn();
    const setError = vi.fn();
    const setParsedItems = vi.fn();
    const { result } = renderHook(() =>
      useReceiptBatch({ apiKey: "test-api-key", setIsAnalyzing, setError, setParsedItems }),
    );
    return { result, setIsAnalyzing, setError, setParsedItems };
  }

  it("정상적으로 여러 장을 순차 분석하고 결과를 병합해 전달한다", async () => {
    vi.spyOn(importerParser, "parseWithGemini").mockImplementation(async (_key, _text, file) => [
      { merchant: `${file?.name} 상점`, amount: 1000, category: "cafe" },
    ]);

    const { result, setParsedItems, setIsAnalyzing } = setup();
    act(() => {
      result.current.addFiles([createMockFile("r1.jpg"), createMockFile("r2.jpg")]);
    });
    expect(result.current.queue).toHaveLength(2);

    await act(async () => {
      await result.current.analyze();
    });

    expect(result.current.queue.every((item) => item.status === "completed")).toBe(true);
    expect(setParsedItems).toHaveBeenCalledWith([
      expect.objectContaining({ merchant: "r1.jpg 상점" }),
      expect.objectContaining({ merchant: "r2.jpg 상점" }),
    ]);
    expect(setIsAnalyzing).toHaveBeenCalledWith(true);
    expect(setIsAnalyzing).toHaveBeenLastCalledWith(false);
  });

  it("일부 영수증이 실패해도 나머지는 계속 분석되고, 실패 건은 개별 재시도할 수 있다", async () => {
    let callCount = 0;
    vi.spyOn(importerParser, "parseWithGemini").mockImplementation(async () => {
      callCount++;
      if (callCount === 1) throw new Error("Rate Limit 초과");
      return [{ merchant: "성공 상점", amount: 2000, category: "dining" }];
    });

    const { result, setParsedItems } = setup();
    act(() => {
      result.current.addFiles([createMockFile("fail.jpg"), createMockFile("ok.jpg")]);
    });

    await act(async () => {
      await result.current.analyze();
    });

    expect(result.current.queue[0].status).toBe("error");
    expect(result.current.queue[0].errorMessage).toContain("Rate Limit");
    expect(result.current.queue[1].status).toBe("completed");
    // 실패 건이 있으므로 성공분만 병합되어 전달된다
    expect(setParsedItems).toHaveBeenCalledWith([expect.objectContaining({ merchant: "성공 상점" })]);

    // 실패 건 개별 재시도: 이번엔 성공하도록 모킹
    vi.mocked(importerParser.parseWithGemini).mockResolvedValueOnce([
      { merchant: "재시도 성공", amount: 3000, category: "mart" },
    ]);
    await act(async () => {
      await result.current.retry(result.current.queue[0].id);
    });
    expect(result.current.queue[0].status).toBe("completed");
    expect(result.current.queue[0].parsedItems?.[0].merchant).toBe("재시도 성공");
  });

  it("모든 영수증이 실패하면 추출된 지출 내역이 없다는 에러를 설정한다", async () => {
    vi.spyOn(importerParser, "parseWithGemini").mockRejectedValue(new Error("분석 실패"));

    const { result, setError, setParsedItems } = setup();
    act(() => {
      result.current.addFiles([createMockFile("fail1.jpg"), createMockFile("fail2.jpg")]);
    });

    await act(async () => {
      await result.current.analyze();
    });

    expect(result.current.queue.every((item) => item.status === "error")).toBe(true);
    expect(setError).toHaveBeenCalledWith(expect.stringContaining("추출하지 못했습니다"));
    expect(setParsedItems).not.toHaveBeenCalled();
  });

  it("abort를 호출하면 남은 항목은 분석되지 않고 완료된 항목만 보존된다", async () => {
    vi.spyOn(importerParser, "parseWithGemini").mockImplementation(
      async () => [{ merchant: "상점", amount: 500, category: "mart" }],
    );

    const { result, setIsAnalyzing } = setup();
    act(() => {
      result.current.addFiles([createMockFile("a.jpg"), createMockFile("b.jpg"), createMockFile("c.jpg")]);
    });

    let analyzePromise!: Promise<void>;
    act(() => {
      analyzePromise = result.current.analyze();
    });

    // 첫 항목이 처리를 시작한 직후 중단한다
    await waitFor(() => expect(result.current.progress.completed + result.current.progress.total).toBeGreaterThan(0));
    act(() => {
      result.current.abort();
    });

    await act(async () => {
      await analyzePromise;
    });

    expect(setIsAnalyzing).toHaveBeenLastCalledWith(false);
    // 중단되었으므로 전체 3건이 모두 완료 상태는 아니다
    expect(result.current.queue.some((item) => item.status !== "completed")).toBe(true);
  });

  it("빈 큐로 분석을 시도하면 에러를 안내하고 Gemini를 호출하지 않는다", async () => {
    const parseSpy = vi.spyOn(importerParser, "parseWithGemini");
    const { result, setError } = setup();

    await act(async () => {
      await result.current.analyze();
    });

    expect(setError).toHaveBeenCalledWith(expect.stringContaining("선택"));
    expect(parseSpy).not.toHaveBeenCalled();
  });

  it("같은 가맹점·금액의 중복 지출을 isDuplicate로 표시해 전달한다", async () => {
    vi.spyOn(importerParser, "parseWithGemini").mockImplementation(async () => [
      { merchant: "스타벅스", amount: 4500, category: "cafe" },
    ]);

    const { result, setParsedItems } = setup();
    act(() => {
      result.current.addFiles([createMockFile("d1.jpg"), createMockFile("d2.jpg")]);
    });

    await act(async () => {
      await result.current.analyze();
    });

    expect(setParsedItems).toHaveBeenCalledWith([
      expect.objectContaining({ merchant: "스타벅스", isDuplicate: false }),
      expect.objectContaining({ merchant: "스타벅스", isDuplicate: true }),
    ]);
  });

  it("재시도도 다시 실패하면 에러 토스트를 보여주고 상태를 error로 유지한다", async () => {
    vi.spyOn(importerParser, "parseWithGemini").mockRejectedValue(new Error("1차 실패"));

    const { result } = setup();
    act(() => {
      result.current.addFiles([createMockFile("retry-fail.jpg")]);
    });
    await act(async () => {
      await result.current.analyze();
    });
    expect(result.current.queue[0].status).toBe("error");

    await act(async () => {
      await result.current.retry(result.current.queue[0].id);
    });
    expect(result.current.queue[0].status).toBe("error");
  });

  it("apiKey 없이 재시도를 시도하면 안내 메시지만 설정하고 재시도하지 않는다", async () => {
    const setIsAnalyzing = vi.fn();
    const setError = vi.fn();
    const setParsedItems = vi.fn();
    const { result } = renderHook(() =>
      useReceiptBatch({ apiKey: "", setIsAnalyzing, setError, setParsedItems }),
    );
    const parseSpy = vi.spyOn(importerParser, "parseWithGemini");

    act(() => {
      result.current.addFiles([createMockFile("r.jpg")]);
    });
    await act(async () => {
      await result.current.retry(result.current.queue[0].id);
    });

    expect(setError).toHaveBeenCalledWith(expect.stringContaining("재시도"));
    expect(parseSpy).not.toHaveBeenCalled();
  });

  it("removeItem과 clear로 큐를 비울 수 있다", () => {
    const { result } = setup();
    act(() => {
      result.current.addFiles([createMockFile("x.jpg"), createMockFile("y.jpg")]);
    });
    const firstId = result.current.queue[0].id;

    act(() => {
      result.current.removeItem(firstId);
    });
    expect(result.current.queue).toHaveLength(1);

    act(() => {
      result.current.clear();
    });
    expect(result.current.queue).toHaveLength(0);
    expect(result.current.progress).toEqual({ completed: 0, total: 0 });
  });

  it("apiKey가 없으면 분석을 시도하지 않고 안내 메시지를 설정한다", async () => {
    const setIsAnalyzing = vi.fn();
    const setError = vi.fn();
    const setParsedItems = vi.fn();
    const { result } = renderHook(() =>
      useReceiptBatch({ apiKey: "", setIsAnalyzing, setError, setParsedItems }),
    );
    const parseSpy = vi.spyOn(importerParser, "parseWithGemini");

    act(() => {
      result.current.addFiles([createMockFile("n.jpg")]);
    });
    await act(async () => {
      await result.current.analyze();
    });

    expect(setError).toHaveBeenCalledWith(expect.stringContaining("Gemini API Key"));
    expect(parseSpy).not.toHaveBeenCalled();
  });
});
