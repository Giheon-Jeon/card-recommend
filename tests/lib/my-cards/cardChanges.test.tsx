import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogEntry } from "@/types/catalog";
import {
  CARD_SNAPSHOT_STORAGE_KEY,
  detectCardChanges,
  diffCard,
  resetCardSnapshotCache,
  sanitizeSnapshots,
  snapshotOf,
  syncSnapshots,
  useCardChanges,
} from "@/lib/my-cards/cardChanges";
import { CardChangeNotice } from "@/features/my-cards/CardChangeNotice";
import { catalogCards } from "@/lib/catalog/loadCatalog";

const base: CatalogEntry = {
  sourceId: 7,
  sourceUrl: "",
  name: "테스트 카드",
  issuer: "A카드",
  category: "신용",
  annualFee: 10000,
  benefitSummary: "커피 10% 할인",
  performanceStandard: "전월실적 30만원 이상",
};

describe("내 카드 정보 변경 감지", () => {
  it("바뀐 것이 없으면 변경 없음", () => {
    expect(diffCard(snapshotOf(base), base)).toEqual([]);
    // 공백만 다른 혜택 설명은 같은 것으로 봅니다.
    expect(diffCard(snapshotOf(base), { ...base, benefitSummary: " 커피  10% 할인 " })).toEqual([]);
  });

  it("연회비·혜택·실적 기준 변경과 단종을 찾는다", () => {
    const current = { ...base, annualFee: 15000, benefitSummary: "커피 5% 할인", performanceStandard: "전월실적 40만원 이상", discontinued: true };
    expect(diffCard(snapshotOf(base), current).map((d) => d.type)).toEqual(["discontinued", "annualFee", "performance", "benefit"]);
    expect(diffCard(snapshotOf(base), current)[1]).toEqual({ type: "annualFee", before: 10000, after: 15000 });
  });

  it("실적 기준을 처음 수집한 것은 변경으로 보지 않는다", () => {
    const old = snapshotOf({ ...base, performanceStandard: undefined });
    expect(diffCard(old, base)).toEqual([]);
  });

  it("카탈로그에서 사라지면 알리고, 확인한 뒤에는 다시 알리지 않는다", () => {
    expect(diffCard(snapshotOf(base), undefined)).toEqual([{ type: "removed" }]);
    expect(diffCard({ ...snapshotOf(base), removed: true }, undefined)).toEqual([]);
  });

  it("처음 담은 카드는 기준을 만들고, 뺀 카드는 지우고, 확인한 카드는 지금 정보로 바꾼다", () => {
    const catalog = new Map<number, CatalogEntry>([[7, { ...base, annualFee: 20000 }], [8, { ...base, sourceId: 8, name: "새 카드" }]]);
    const lookup = (id: number) => catalog.get(id);
    const snapshots = { 7: snapshotOf(base), 9: snapshotOf({ ...base, sourceId: 9 }) };

    const synced = syncSnapshots([7, 8], snapshots, [], lookup);
    expect(Object.keys(synced)).toEqual(["7", "8"]);
    expect(synced[7].annualFee).toBe(10000);
    expect(detectCardChanges([7, 8], synced, lookup).map((c) => c.sourceId)).toEqual([7]);

    const acknowledged = syncSnapshots([7, 8], synced, [7], lookup);
    expect(acknowledged[7].annualFee).toBe(20000);
    expect(detectCardChanges([7, 8], acknowledged, lookup)).toEqual([]);

    const removed = syncSnapshots([10], { 10: snapshotOf({ ...base, sourceId: 10 }) }, [10], lookup);
    expect(removed[10].removed).toBe(true);
  });

  it("깨진 저장값은 버린다", () => {
    expect(sanitizeSnapshots("x")).toEqual({});
    expect(sanitizeSnapshots({ a: { name: "x" }, 3: { name: 1 }, 4: { name: "ok", annualFee: "1" } })).toEqual({
      4: { name: "ok", annualFee: undefined, benefitSummary: undefined, performanceStandard: undefined, discontinued: undefined, removed: undefined },
    });
  });
});

describe("useCardChanges", () => {
  const real = catalogCards[0];
  beforeEach(() => {
    localStorage.clear();
    resetCardSnapshotCache();
  });

  it("처음 담은 카드는 기준만 저장하고 알리지 않는다", () => {
    const { result } = renderHook(() => useCardChanges([real.sourceId]));
    expect(result.current.changes).toEqual([]);
    const stored = JSON.parse(localStorage.getItem(CARD_SNAPSHOT_STORAGE_KEY)!);
    expect(stored[real.sourceId].name).toBe(real.name);
  });

  it("저장된 기준과 다르면 알리고, 확인하면 사라진다", () => {
    localStorage.setItem(
      CARD_SNAPSHOT_STORAGE_KEY,
      JSON.stringify({ [real.sourceId]: { ...snapshotOf(real), annualFee: (real.annualFee ?? 0) + 5000 } }),
    );
    const { result } = renderHook(() => useCardChanges([real.sourceId]));
    expect(result.current.changes).toHaveLength(1);
    expect(result.current.changes[0].details[0].type).toBe("annualFee");
    act(() => result.current.acknowledge());
    expect(result.current.changes).toEqual([]);
  });
});

describe("CardChangeNotice", () => {
  const changes = [
    { sourceId: 1, name: "카드 A", details: [{ type: "annualFee" as const, before: 10000, after: 15000 }, { type: "discontinued" as const }] },
    { sourceId: 2, name: "카드 B", details: [{ type: "benefit" as const, before: "커피 10%", after: "커피 5%" }] },
  ];

  it("바뀐 내용을 카드별로 보여주고 확인 버튼을 누를 수 있다", () => {
    const onAcknowledge = vi.fn();
    render(<CardChangeNotice changes={changes} onAcknowledge={onAcknowledge} />);
    expect(screen.getByRole("heading", { name: "담아 둔 카드 2장의 정보가 바뀌었어요" })).toBeInTheDocument();
    expect(screen.getByText(/10,000원/)).toBeInTheDocument();
    expect(screen.getByText(/단종됐어요/)).toBeInTheDocument();
    expect(screen.getByText("혜택 설명이 바뀌었어요")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "카드 A 변경 확인했어요" }));
    expect(onAcknowledge).toHaveBeenCalledWith([1]);
    fireEvent.click(screen.getByRole("button", { name: "모두 확인했어요" }));
    expect(onAcknowledge).toHaveBeenLastCalledWith();
  });

  it("변경이 없으면 아무것도 그리지 않는다", () => {
    const { container } = render(<CardChangeNotice changes={[]} onAcknowledge={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
