import { renderHook, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { useCatalogEntryDetail } from "@/hooks/useCatalogEntryDetail";
import { getCatalogEntryDetail } from "@/lib/catalog/catalogEntryDetail";

vi.mock("@/lib/catalog/catalogEntryDetail", () => ({
  getCatalogEntryDetail: vi.fn(),
}));

const mockedGetDetail = vi.mocked(getCatalogEntryDetail);

/** resolve/reject 타이밍을 테스트에서 직접 제어하기 위한 지연 프라미스 */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useCatalogEntryDetail", () => {
  beforeEach(() => {
    mockedGetDetail.mockReset();
  });

  it("sourceId가 없으면 조회하지 않고 바로 loading=false를 반환한다", () => {
    const { result } = renderHook(() => useCatalogEntryDetail(null));
    expect(result.current).toEqual({ detail: undefined, loading: false });
    expect(mockedGetDetail).not.toHaveBeenCalled();
  });

  it("조회 중에는 loading=true이고, 끝나면 detail이 채워진다", async () => {
    const d = deferred<{ annualFeeText?: string }>();
    mockedGetDetail.mockReturnValue(d.promise);

    const { result } = renderHook(() => useCatalogEntryDetail(101));
    expect(result.current.loading).toBe(true);
    expect(result.current.detail).toBeUndefined();

    d.resolve({ annualFeeText: "국내 15,000원" });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.detail).toEqual({ annualFeeText: "국내 15,000원" });
  });

  it("조회가 실패해도 던지지 않고 loading만 끝내며 detail은 undefined로 남는다", async () => {
    const d = deferred<{ annualFeeText?: string }>();
    mockedGetDetail.mockReturnValue(d.promise);

    const { result } = renderHook(() => useCatalogEntryDetail(101));
    d.reject(new Error("network error"));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.detail).toBeUndefined();
  });

  it("카드 A 조회 중 카드 B로 바뀌면, A의 응답이 늦게 와도 B 결과에 섞이지 않는다", async () => {
    const forA = deferred<{ annualFeeText?: string }>();
    const forB = deferred<{ annualFeeText?: string }>();
    mockedGetDetail.mockImplementation((sourceId: number) => (sourceId === 1 ? forA.promise : forB.promise));

    const { result, rerender } = renderHook(({ sourceId }) => useCatalogEntryDetail(sourceId), {
      initialProps: { sourceId: 1 },
    });
    expect(mockedGetDetail).toHaveBeenCalledWith(1);

    // 카드 A 상세가 오기 전에 카드 B로 전환
    rerender({ sourceId: 2 });
    expect(mockedGetDetail).toHaveBeenCalledWith(2);
    // 전환 즉시 로딩 상태로 리셋되어, A의 마지막 detail이 B 화면에 남아있지 않아야 한다
    expect(result.current.loading).toBe(true);
    expect(result.current.detail).toBeUndefined();

    // B의 상세가 먼저 도착
    forB.resolve({ annualFeeText: "B카드 연회비" });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.detail).toEqual({ annualFeeText: "B카드 연회비" });

    // 뒤늦게 도착한 A의 응답은 버려져야 한다(지금 화면은 B)
    forA.resolve({ annualFeeText: "A카드 연회비" });
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current.detail).toEqual({ annualFeeText: "B카드 연회비" });
  });

  it("응답이 오기 전에 컴포넌트가 사라지면 언마운트 후 상태를 갱신하지 않는다", async () => {
    const d = deferred<{ annualFeeText?: string }>();
    mockedGetDetail.mockReturnValue(d.promise);

    const { result, unmount } = renderHook(() => useCatalogEntryDetail(101));
    unmount();

    d.resolve({ annualFeeText: "뒤늦은 응답" });
    // React의 "unmounted 컴포넌트에 상태 갱신" 경고 없이 조용히 무시되어야 한다.
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current.loading).toBe(true); // 마지막으로 읽힌 값(언마운트 전) 그대로, 갱신 없음
  });
});
