/**
 * 이전 카탈로그와 새로 수집한 카탈로그를 비교해 요약(마크다운)을 만들고, 수집이 깨졌으면 실패합니다.
 * 실행: npx tsx scripts/catalogDiff.ts <이전.json> <새.json> <요약.md>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { diffCatalog, findDiffProblem, formatDiffMarkdown } from "../src/lib/catalog/catalogDiff.ts";
import { latestFetchedAt } from "../src/lib/catalog/catalogCompaction.ts";

const [oldPath, newPath, summaryPath] = process.argv.slice(2);
if (!oldPath || !newPath || !summaryPath) {
  console.error("사용법: npx tsx scripts/catalogDiff.ts <이전.json> <새.json> <요약.md>");
  process.exit(1);
}

const oldEntries = JSON.parse(readFileSync(oldPath, "utf-8"));
const newEntries = JSON.parse(readFileSync(newPath, "utf-8"));
const diff = diffCatalog(oldEntries, newEntries);

const problem = findDiffProblem(diff);
if (problem) {
  console.error(problem);
  process.exit(2);
}

const fetchedDate = (latestFetchedAt(newEntries) ?? new Date().toISOString()).slice(0, 10);
writeFileSync(summaryPath, formatDiffMarkdown(diff, fetchedDate), "utf-8");
console.log(
  `카드 ${diff.oldCount} → ${diff.newCount}, 새 카드 ${diff.added.length}, 사라진 카드 ${diff.removed.length}, 연회비 변경 ${diff.feeChanged.length}`,
);
