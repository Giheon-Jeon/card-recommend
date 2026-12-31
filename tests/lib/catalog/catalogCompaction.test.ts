import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { CatalogEntry } from "@/types/catalog";
import {
  CARD_DETAIL_URL_PREFIX,
  CARD_IMAGE_URL_PREFIX,
  compactCatalog,
  compactCatalogEntry,
  expandCatalogEntry,
  splitCatalogForBundle,
} from "@/lib/catalog/catalogCompaction";
import { catalogCards } from "@/lib/catalog/loadCatalog";

// import로 불러오면 빌드 플러그인이 이미 줄인 결과가 오므로 원본 파일을 직접 읽습니다.
const rawCatalog: (CatalogEntry & { fetchedAt?: string })[] = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "../../../data/catalog/cards-catalog.json"), "utf-8"),
);

describe("catalogCompaction", () => {
  it("실제 카탈로그 전체를 줄였다가 펼치면 수집 시각만 빠지고 원본과 같다", () => {
    const restored = compactCatalog(rawCatalog).map(expandCatalogEntry);
    const expected = rawCatalog.map(({ fetchedAt: _fetchedAt, ...entry }) => entry);
    expect(restored).toEqual(expected);
  });

  it("규칙대로 만들 수 있는 상세 주소와 CDN 주소 앞부분을 뺀다", () => {
    const compact = compactCatalogEntry({
      sourceId: 7,
      sourceUrl: `${CARD_DETAIL_URL_PREFIX}7`,
      name: "카드",
      issuer: "카드사",
      category: "신용",
      imageUrl: `${CARD_IMAGE_URL_PREFIX}card/7.png`,
      fetchedAt: "2026-01-01",
    });
    expect(compact).toEqual({ sourceId: 7, name: "카드", issuer: "카드사", category: "신용", imageUrl: "card/7.png" });
  });

  it("규칙과 다른 상세 주소나 다른 이미지 주소는 그대로 보존한다", () => {
    const entry: CatalogEntry = {
      sourceId: 8,
      sourceUrl: "https://example.com/card/8",
      name: "카드",
      issuer: "카드사",
      category: "신용",
      imageUrl: "https://images.example.com/8.png",
    };
    expect(compactCatalogEntry(entry)).toEqual(entry);
    expect(expandCatalogEntry(compactCatalogEntry(entry))).toEqual(entry);
  });

  it("앱이 불러온 카탈로그는 전체 주소로 펼쳐져 있다", () => {
    const first = catalogCards[0];
    expect(first.sourceUrl).toBe(`${CARD_DETAIL_URL_PREFIX}${first.sourceId}`);
    expect(catalogCards.filter((c) => c.imageUrl).every((c) => c.imageUrl!.startsWith("https://"))).toBe(true);
    expect(catalogCards).toHaveLength(rawCatalog.filter((c) => c.name.trim()).length);
  });
});

describe("splitCatalogForBundle", () => {
  const compact = compactCatalog(rawCatalog);
  const { core, detail } = splitCatalogForBundle(compact);

  it("core와 detail을 합치면 원래 줄인 카탈로그와 같다(필드 손실 없음)", () => {
    expect(core).toHaveLength(compact.length);
    const merged = core.map((entry) => ({ ...entry, ...detail[entry.sourceId] }));
    // detail에 없던 필드(undefined)는 원본에도 없었어야 하므로, undefined 값을 지우고 비교합니다.
    const strip = (e: Record<string, unknown>) =>
      Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined));
    expect(merged.map(strip)).toEqual(compact.map(strip));
  });

  it("core에는 상세 전용 필드(annualFeeText)가 없다", () => {
    for (const entry of core) {
      expect(entry).not.toHaveProperty("annualFeeText");
    }
  });

  // categoryCaps는 혜택 금액 계산(cardConverter capPerMonth → benefitCalculator)에 쓰여
  // 비동기로 미루면 시뮬레이터·추천 결과가 로딩 전후로 달라질 위험이 크다. sourceUrl은
  // compaction 단계에서 이미 거의 모든 카드가 기본 규칙값으로 제거되어 분리해도 절감이
  // 없다. 둘 다 의도적으로 core에 남겨둔다(card-recommend-catalog-chunk-plan.md 4단계).
  it("categoryCaps는 혜택 계산에 쓰이므로 core에 그대로 남는다", () => {
    const withCaps = compact.find((e) => e.categoryCaps && Object.keys(e.categoryCaps).length > 0);
    expect(withCaps).toBeDefined();
    const coreEntry = core.find((e) => e.sourceId === withCaps!.sourceId);
    expect(coreEntry?.categoryCaps).toEqual(withCaps!.categoryCaps);
  });

  it("detail은 sourceId별로 annualFeeText를 조회 가능하다", () => {
    const withText = compact.find((e) => e.annualFeeText);
    expect(withText).toBeDefined();
    expect(detail[withText!.sourceId]?.annualFeeText).toEqual(withText!.annualFeeText);
  });
});
