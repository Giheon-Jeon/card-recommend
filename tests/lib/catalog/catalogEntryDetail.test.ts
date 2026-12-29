import { describe, expect, it } from "vitest";
import { getCatalogEntryDetail } from "@/lib/catalog/catalogEntryDetail";
import { catalogCards, findCatalogEntry } from "@/lib/catalog/loadCatalog";

describe("catalogEntryDetail - getCatalogEntryDetail", () => {
  it("sourceId의 상세 전용 필드(annualFeeText/categoryCaps/sourceUrl)를 돌려준다", async () => {
    const sample = catalogCards[0];
    const detail = await getCatalogEntryDetail(sample.sourceId);
    expect(detail).toBeDefined();
    expect(detail?.annualFeeText).toBe(sample.annualFeeText);
    expect(detail?.categoryCaps).toEqual(sample.categoryCaps);
  });

  it("존재하지 않는 sourceId는 undefined를 돌려준다", async () => {
    const detail = await getCatalogEntryDetail(-1);
    expect(detail).toBeUndefined();
  });

  it("catalogCards(core 소비 지점)는 여전히 상세 필드를 그대로 가지고 있다 — 4단계 전까지 동작 불변", () => {
    const entry = findCatalogEntry(catalogCards[0].sourceId);
    expect(entry).toEqual(catalogCards[0]);
  });
});
