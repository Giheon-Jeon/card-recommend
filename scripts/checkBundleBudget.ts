/**
 * 빌드 결과가 번들 크기 예산(bundle-budget.json)을 넘는지 검사합니다. `npm run build` 뒤에 실행합니다.
 * 실행: npm run check:budget
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { checkBudget, classifyAssets, type BudgetConfig } from "./lib/bundleBudget.ts";

const distDir = join(process.cwd(), "dist");
const budget = JSON.parse(readFileSync(join(process.cwd(), "bundle-budget.json"), "utf-8")) as BudgetConfig;
const indexHtml = readFileSync(join(distDir, "index.html"), "utf-8");

const assets = readdirSync(join(distDir, "assets"))
  .filter((file) => /\.(js|css)$/.test(file))
  .map((file) => ({
    file: `assets/${file}`,
    gzipBytes: gzipSync(readFileSync(join(distDir, "assets", file)), { level: 9 }).length,
  }));

const results = checkBudget(classifyAssets(indexHtml, assets), budget);
for (const r of results) {
  console.log(`${r.ok ? "✓" : "✗"} ${r.label}: ${r.actualKB}KB / 예산 ${r.limitKB}KB`);
}
const over = results.filter((r) => !r.ok);
if (over.length > 0) {
  console.error(
    `\n번들 크기 예산을 넘었습니다: ${over.map((r) => r.label).join(", ")}.\n` +
      "꼭 필요한 증가라면 이유를 남기고 bundle-budget.json을 올려 주세요.",
  );
  process.exit(1);
}
