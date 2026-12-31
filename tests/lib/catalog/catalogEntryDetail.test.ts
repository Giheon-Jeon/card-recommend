import { describe, expect, it } from "vitest";
import { getCatalogEntryDetail } from "@/lib/catalog/catalogEntryDetail";
import { catalogCards, findCatalogEntry } from "@/lib/catalog/loadCatalog";

describe("catalogEntryDetail - getCatalogEntryDetail", () => {
  it("sourceId의 상세 전용 필드(annualFeeText)를 돌려준다", async () => {
    // catalogCards(core)에는 annualFeeText가 빠져 있으므로, 상세 조회 결과 자체로 값의 존재를 확인한다.
    const sample = catalogCards[0];
    const detail = await getCatalogEntryDetail(sample.sourceId);
    expect(detail).toBeDefined();
    expect(typeof detail?.annualFeeText).toBe("string");
  });

  it("존재하지 않는 sourceId는 undefined를 돌려준다", async () => {
    const detail = await getCatalogEntryDetail(-1);
    expect(detail).toBeUndefined();
  });

  it("catalogCards(core 소비 지점)에는 annualFeeText가 없고, categoryCaps/sourceUrl 등 나머지 필드는 그대로 남아있다", () => {
    const entry = findCatalogEntry(catalogCards[0].sourceId);
    expect(entry).toEqual(catalogCards[0]);
    expect(catalogCards[0]).not.toHaveProperty("annualFeeText");
    expect(catalogCards[0].sourceUrl).toBeTruthy();
  });
});
