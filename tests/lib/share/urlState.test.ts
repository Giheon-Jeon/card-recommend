import { describe, it, expect, beforeEach } from "vitest";
import {
  serializeShareState,
  parseShareHash,
  buildShareUrl,
  toRatioSpending,
  MAX_HASH_LENGTH,
  MAX_SPEND_AMOUNT,
  RATIO_BASE_TOTAL,
} from "@/lib/share/urlState";
import { consumeShareLink, takeSpendingBackup, SPENDING_BACKUP_KEY } from "@/lib/share/shareLink";
import { SPENDING_STORAGE_KEY } from "@/lib/spending/spendingProfile";
import type { Category } from "@/types/card";

const categoryIds = ["cafe", "transport", "convenience", "etc"];
const categories: Category[] = categoryIds.map((id) => ({ id, label: id }));
const opts = { categoryIds, isValidCardId: (id: number) => id < 1000 };

describe("urlState - 직렬화/복원 (#146)", () => {
  it("탭·지출·비교 카드를 직렬화하고 같은 값으로 복원해야 한다", () => {
    const hash = serializeShareState({
      tab: "simulator",
      spending: { cafe: 50000, transport: 120000, convenience: 0 },
      compare: [3, 1, 3],
    });
    expect(hash).toBe("#tab=simulator&spend=cafe.50000_transport.120000&compare=3_1");
    expect(parseShareHash(hash, opts)).toEqual({
      tab: "simulator",
      spending: { cafe: 50000, transport: 120000 },
      compare: [3, 1],
    });
  });

  it("공유 파라미터가 없거나 비어 있으면 null을 반환해야 한다", () => {
    expect(parseShareHash("", opts)).toBeNull();
    expect(parseShareHash("#", opts)).toBeNull();
    expect(parseShareHash("#section-2", opts)).toBeNull();
    expect(parseShareHash("#tab=admin", opts)).toBeNull();
  });

  it("허용되지 않은 카테고리·음수·NaN·소수·초과 금액은 해당 항목만 버려야 한다", () => {
    const parsed = parseShareHash(
      "#spend=cafe.10000_transport.-5_convenience.NaN_etc.1.5_unknown.300_cafe2.1",
      opts,
    );
    expect(parsed?.spending).toEqual({ cafe: 10000 });

    const over = parseShareHash(`#spend=cafe.${MAX_SPEND_AMOUNT + 1}`, opts);
    expect(over).toBeNull();
  });

  it("__proto__·constructor 같은 키로 프로토타입을 오염시킬 수 없어야 한다", () => {
    const parsed = parseShareHash("#spend=__proto__.100_constructor.5_cafe.1000", opts);
    expect(parsed?.spending).toEqual({ cafe: 1000 });
    expect(Object.getPrototypeOf(parsed!.spending)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("스크립트·HTML이 섞인 값은 무시해야 한다", () => {
    const parsed = parseShareHash("#tab=<script>&spend=cafe.<img>&compare=javascript:1", opts);
    expect(parsed).toBeNull();
  });

  it("비교 카드는 존재하는 ID만 최대 3장까지 받아야 한다", () => {
    expect(parseShareHash("#compare=1_2_5000_3_4", opts)?.compare).toEqual([1, 2, 3]);
    expect(parseShareHash("#compare=0_-1_abc", opts)).toBeNull();
  });

  it("지나치게 긴 해시는 파싱하지 않아야 한다", () => {
    expect(parseShareHash(`#tab=simulator&x=${"a".repeat(MAX_HASH_LENGTH)}`, opts)).toBeNull();
  });

  it("ratio 표시는 지출이 있을 때만 인정해야 한다", () => {
    expect(parseShareHash("#spend=cafe.1000&ratio=1", opts)?.ratioOnly).toBe(true);
    expect(parseShareHash("#tab=simulator&ratio=1", opts)?.ratioOnly).toBeUndefined();
  });

  it("비율 환산은 총액 100만원 기준 천원 단위로 반올림해야 한다", () => {
    const ratio = toRatioSpending({ cafe: 30000, transport: 90000, etc: 0 });
    expect(ratio).toEqual({ cafe: 250000, transport: 750000 });
    expect(Object.values(ratio).reduce((a, b) => a + b, 0)).toBe(RATIO_BASE_TOTAL);
    expect(toRatioSpending({ cafe: 0 })).toEqual({});
  });

  it("buildShareUrl은 기존 해시를 교체해야 한다", () => {
    expect(buildShareUrl({ tab: "myCards" }, "https://app.example/path?x=1#old")).toBe(
      "https://app.example/path?x=1#tab=myCards",
    );
  });
});

describe("shareLink - 앱 시작 시 공유 링크 적용 (#146)", () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("공유 지출을 저장소에 반영하고, 기존 내 지출은 백업한 뒤 해시를 지워야 한다", () => {
    localStorage.setItem(SPENDING_STORAGE_KEY, JSON.stringify({ cafe: 7000, transport: 0, convenience: 0, etc: 0 }));
    window.history.replaceState(null, "", "/#tab=simulator&spend=transport.50000");

    const consumed = consumeShareLink(categories, () => true);

    expect(consumed).toMatchObject({ tab: "simulator", spending: { transport: 50000 }, hasSpendingBackup: true });
    expect(JSON.parse(localStorage.getItem(SPENDING_STORAGE_KEY)!)).toEqual({
      cafe: 0,
      transport: 50000,
      convenience: 0,
      etc: 0,
    });
    expect(window.location.hash).toBe("");

    expect(takeSpendingBackup(categories)).toEqual({ cafe: 7000, transport: 0, convenience: 0, etc: 0 });
    expect(localStorage.getItem(SPENDING_BACKUP_KEY)).toBeNull();
  });

  it("기존 지출이 없으면 백업하지 않아야 한다", () => {
    window.history.replaceState(null, "", "/#spend=cafe.1000");
    expect(consumeShareLink(categories, () => true)?.hasSpendingBackup).toBe(false);
    expect(localStorage.getItem(SPENDING_BACKUP_KEY)).toBeNull();
  });

  it("공유 파라미터가 없으면 아무것도 바꾸지 않아야 한다", () => {
    window.history.replaceState(null, "", "/#intro");
    expect(consumeShareLink(categories, () => true)).toBeNull();
    expect(window.location.hash).toBe("#intro");
    expect(localStorage.getItem(SPENDING_STORAGE_KEY)).toBeNull();
  });

  it("손상된 백업은 무시해야 한다", () => {
    localStorage.setItem(SPENDING_BACKUP_KEY, "{not json");
    expect(takeSpendingBackup(categories)).toBeNull();
  });
});
