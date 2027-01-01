import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { ToastProvider } from "@/contexts/ToastContext";
import { COMPARE_STORAGE_KEY, useCardComparison } from "@/features/gallery/useCardComparison";
import { catalogCards } from "@/lib/catalog/loadCatalog";
import { useMyCards } from "@/lib/my-cards/myCards";

const [a, b, c, d] = catalogCards;
const MISSING_ID = Math.max(...catalogCards.map((card) => card.sourceId)) + 1;

const store = (value: unknown) => localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(value));
const stored = () => JSON.parse(localStorage.getItem(COMPARE_STORAGE_KEY) ?? "null");
const renderComparison = (shared?: Parameters<typeof useCardComparison>[0]) =>
  renderHook(() => useCardComparison(shared), {
    wrapper: ({ children }: { children: React.ReactNode }) => <ToastProvider>{children}</ToastProvider>,
  }).result;
const ids = (result: ReturnType<typeof renderComparison>) => result.current.selectedCards.map((card) => card.sourceId);

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("비교함 저장", () => {
  it("담고 뺀 결과를 저장하고, 다시 열면 담은 순서대로 되살린다", () => {
    const first = renderComparison();
    act(() => void first.current.toggleCard(b));
    act(() => void first.current.toggleCard(a));
    act(() => void first.current.toggleCard(c));
    act(() => first.current.removeCard(a.sourceId));
    expect(stored()).toEqual([b.sourceId, c.sourceId]);

    const second = renderComparison();
    expect(ids(second)).toEqual([b.sourceId, c.sourceId]);
    expect(second.current.isModalOpen).toBe(false);
  });

  it("모두 비우면 저장한 값도 지운다", () => {
    store([a.sourceId]);
    const result = renderComparison();
    act(() => result.current.clear());
    expect(localStorage.getItem(COMPARE_STORAGE_KEY)).toBeNull();
  });

  it.each([
    ["깨진 JSON", "[1,2"],
    ["배열이 아닌 값", '{"0":1}'],
    ["문자열", '"1"'],
    ["null", "null"],
    ["숫자가 아닌 항목", JSON.stringify([null, String(a.sourceId), { sourceId: a.sourceId }, [a.sourceId], -1, 1.5])],
  ])("손상된 값은 무시하고 빈 비교함으로 시작한다: %s", (_, raw) => {
    localStorage.setItem(COMPARE_STORAGE_KEY, raw);
    expect(ids(renderComparison())).toEqual([]);
  });

  it("중복과 카탈로그에서 사라진 카드를 뺀 뒤 최대 3장만 남긴다", () => {
    store([MISSING_ID, a.sourceId, a.sourceId, b.sourceId, c.sourceId, d.sourceId]);
    const result = renderComparison();
    expect(ids(result)).toEqual([a.sourceId, b.sourceId, c.sourceId]);
    expect(stored()).toEqual([a.sourceId, b.sourceId, c.sourceId]);
  });

  it("저장 공간을 쓸 수 없어도 화면에서는 계속 비교할 수 있다", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const denied = () => {
      throw new DOMException("denied", "QuotaExceededError");
    };
    vi.stubGlobal("localStorage", { getItem: denied, setItem: denied, removeItem: denied });
    try {
      const result = renderComparison();
      act(() => void result.current.toggleCard(a));
      act(() => void result.current.toggleCard(b));
      expect(ids(result)).toEqual([a.sourceId, b.sourceId]);
      act(() => result.current.clear());
      expect(ids(result)).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("다른 탭에서 바꾼 비교함을 따라간다", () => {
    const result = renderComparison();
    store([c.sourceId]);
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: COMPARE_STORAGE_KEY })));
    expect(ids(result)).toEqual([c.sourceId]);
  });

  it("내 카드를 모두 비워도 비교함은 그대로다", () => {
    store([a.sourceId]);
    const { result } = renderHook(() => useMyCards());
    act(() => result.current.clear());
    expect(stored()).toEqual([a.sourceId]);
  });
});

describe("공유 링크와 저장된 비교함", () => {
  it("공유 카드가 있으면 저장된 비교함 대신 쓰고, 없으면 저장된 비교함을 쓴다", () => {
    store([c.sourceId]);
    const shared = renderComparison([a, b]);
    expect(ids(shared)).toEqual([a.sourceId, b.sourceId]);
    expect(shared.current.isModalOpen).toBe(true);
    expect(stored()).toEqual([a.sourceId, b.sourceId]);

    store([c.sourceId]);
    expect(ids(renderComparison([]))).toEqual([c.sourceId]);
  });

  it("공유 카드를 뺀 뒤 다른 화면에 다녀와도 공유 카드가 되돌아오거나 비교 창이 다시 열리지 않는다", async () => {
    render(<App initialShare={{ compare: [a.sourceId, b.sourceId], hasSpendingBackup: false }} />);
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: `${a.name} 비교에서 제외` }));

    fireEvent.click(screen.getByRole("button", { name: /^내 카드$/ }));
    await waitFor(() => expect(screen.getByText("아직 담아둔 카드가 없습니다.")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /^카드 갤러리$/ }));

    const drawer = await screen.findByRole("complementary", { name: "카드 비교 서랍" });
    expect(drawer).toHaveTextContent("(1/3)");
    expect(drawer).toHaveTextContent(b.name);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
