import { describe, expect, it } from "vitest";
import { checkBudget, classifyAssets, findInitialAssets } from "../../scripts/lib/bundleBudget.ts";

const indexHtml = `
  <script>/* 테마 */</script>
  <script type="module" crossorigin src="/assets/index-a.js"></script>
  <link rel="modulepreload" crossorigin href="/assets/vendor-b.js">
  <link rel="modulepreload" crossorigin href="/assets/cards-catalog-c.js">
  <link rel="stylesheet" crossorigin href="/assets/index-d.css">
`;
const KB = 1024;
const assets = [
  { file: "assets/index-a.js", gzipBytes: 30 * KB },
  { file: "assets/vendor-b.js", gzipBytes: 60 * KB },
  { file: "assets/cards-catalog-c.js", gzipBytes: 70 * KB },
  { file: "assets/index-d.css", gzipBytes: 20 * KB },
  { file: "assets/SimulatorPage-e.js", gzipBytes: 40 * KB },
  { file: "assets/MyCardsPage-f.js", gzipBytes: 10 * KB },
  { file: "assets/unused-g.css", gzipBytes: 5 * KB },
];

describe("번들 크기 예산", () => {
  it("index.html에서 첫 화면 JS·CSS를 찾는다", () => {
    expect(findInitialAssets(indexHtml)).toEqual({
      scripts: ["assets/index-a.js", "assets/vendor-b.js", "assets/cards-catalog-c.js"],
      styles: ["assets/index-d.css"],
    });
  });

  it("첫 화면 JS, 카드 데이터, 첫 화면 CSS, 지연 로딩 JS로 나눈다", () => {
    const report = classifyAssets(indexHtml, assets);
    expect(report.initialScript.map((a) => a.file)).toEqual(["assets/index-a.js", "assets/vendor-b.js"]);
    expect(report.catalogData.map((a) => a.file)).toEqual(["assets/cards-catalog-c.js"]);
    expect(report.initialStyle.map((a) => a.file)).toEqual(["assets/index-d.css"]);
    expect(report.lazyChunks.map((a) => a.file)).toEqual(["assets/SimulatorPage-e.js", "assets/MyCardsPage-f.js"]);
  });

  it("예산 안이면 통과하고, 넘은 항목만 실패로 표시한다", () => {
    const report = classifyAssets(indexHtml, assets);
    const results = checkBudget(report, { initialScriptKB: 90, catalogDataKB: 69, initialStyleKB: 20, lazyChunkKB: 40 });
    expect(results.map((r) => [r.name, r.actualKB, r.ok])).toEqual([
      ["initialScriptKB", 90, true],
      ["catalogDataKB", 70, false],
      ["initialStyleKB", 20, true],
      ["lazyChunkKB", 40, true],
    ]);
  });

  it("카탈로그 이름 규칙(cards-catalog-*.js)이어도 첫 화면 목록에 없으면 지연 로딩 JS로 분류한다", () => {
    // 상세 전용 청크(cards-catalog-detail-*.js)처럼 이름은 cards-catalog-*.js 패턴에 맞지만
    // index.html의 modulepreload/script 목록에는 없는 경우 — 실제로는 지연 로딩되므로
    // "카드 데이터" 예산이 아니라 지연 로딩 JS 쪽으로 잡혀야 한다.
    const htmlWithDetailChunk = `
      <script type="module" crossorigin src="/assets/index-a.js"></script>
      <link rel="modulepreload" crossorigin href="/assets/cards-catalog-c.js">
    `;
    const assetsWithDetail = [
      { file: "assets/index-a.js", gzipBytes: 30 * KB },
      { file: "assets/cards-catalog-c.js", gzipBytes: 70 * KB },
      { file: "assets/cards-catalog-detail-h.js", gzipBytes: 5 * KB },
    ];
    const report = classifyAssets(htmlWithDetailChunk, assetsWithDetail);
    expect(report.catalogData.map((a) => a.file)).toEqual(["assets/cards-catalog-c.js"]);
    expect(report.lazyChunks.map((a) => a.file)).toEqual(["assets/cards-catalog-detail-h.js"]);
  });

  it("실제 예산 파일의 항목이 모두 숫자로 채워져 있다", async () => {
    const budget = (await import("../../bundle-budget.json")).default as Record<string, unknown>;
    for (const key of ["initialScriptKB", "catalogDataKB", "initialStyleKB", "lazyChunkKB"]) {
      expect(typeof budget[key]).toBe("number");
    }
  });
});
