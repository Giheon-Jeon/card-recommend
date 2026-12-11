import { describe, it, expect } from "vitest";
import { OFFLINE_CAPABILITIES } from "@/lib/pwa";
import { catalogCards } from "@/lib/catalog/loadCatalog";

describe("OFFLINE_CAPABILITIES", () => {
  it("카드 갤러리 안내 문구는 실제 카탈로그 카드 수를 표시해야 한다", () => {
    const gallery = OFFLINE_CAPABILITIES.find((item) => item.id === "catalog-gallery");
    expect(gallery).toBeDefined();
    expect(gallery!.description).toContain(
      `${catalogCards.length.toLocaleString("ko-KR")}개`,
    );
  });
});
