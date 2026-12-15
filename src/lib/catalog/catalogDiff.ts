/**
 * 정기 수집한 카드 카탈로그를 이전 것과 비교합니다. (scripts/catalogDiff.ts, GitHub Actions에서 사용)
 * 이 파일은 tsx로 바로 실행되는 스크립트에서도 불러오므로 경로 별칭(@/)을 쓰지 않습니다.
 */
export interface DiffableEntry {
  sourceId: number;
  name: string;
  issuer?: string;
  annualFee?: number;
  benefitSummary?: string;
  discontinued?: boolean;
}

export interface CatalogDiff {
  oldCount: number;
  newCount: number;
  added: DiffableEntry[];
  removed: DiffableEntry[];
  feeChanged: { entry: DiffableEntry; before?: number; after?: number }[];
  /** 이번에 새로 단종된 카드 */
  discontinued: DiffableEntry[];
  benefitChangedCount: number;
}

/** 새 카드 수가 이전의 이 비율 밑으로 떨어지면 수집이 깨진 것으로 보고 갱신을 멈춥니다. */
export const MIN_KEEP_RATIO = 0.9;

export function diffCatalog(oldEntries: DiffableEntry[], newEntries: DiffableEntry[]): CatalogDiff {
  const oldById = new Map(oldEntries.map((e) => [e.sourceId, e]));
  const newById = new Map(newEntries.map((e) => [e.sourceId, e]));
  const diff: CatalogDiff = {
    oldCount: oldEntries.length,
    newCount: newEntries.length,
    added: [],
    removed: [],
    feeChanged: [],
    discontinued: [],
    benefitChangedCount: 0,
  };

  for (const entry of newEntries) {
    const before = oldById.get(entry.sourceId);
    if (!before) {
      diff.added.push(entry);
      continue;
    }
    if (before.annualFee !== entry.annualFee) {
      diff.feeChanged.push({ entry, before: before.annualFee, after: entry.annualFee });
    }
    if ((before.benefitSummary ?? "") !== (entry.benefitSummary ?? "")) diff.benefitChangedCount++;
    if (entry.discontinued && !before.discontinued) diff.discontinued.push(entry);
  }
  for (const entry of oldEntries) {
    if (!newById.has(entry.sourceId)) diff.removed.push(entry);
  }
  return diff;
}

/** 갱신을 멈춰야 하는 이유. 문제가 없으면 null */
export function findDiffProblem(diff: CatalogDiff): string | null {
  if (diff.newCount === 0) return "수집된 카드가 0장입니다. 출처 사이트 구조가 바뀌었을 수 있습니다.";
  if (diff.newCount < diff.oldCount * MIN_KEEP_RATIO) {
    return `카드 수가 ${diff.oldCount}장에서 ${diff.newCount}장으로 ${Math.round(
      (1 - diff.newCount / diff.oldCount) * 100,
    )}% 줄었습니다. 수집 오류일 수 있어 갱신하지 않습니다.`;
  }
  return null;
}

const won = (value?: number) => (value === undefined ? "정보 없음" : `${value.toLocaleString("ko-KR")}원`);
const label = (e: DiffableEntry) => `${e.name}${e.issuer ? ` (${e.issuer})` : ""}`;

function list(title: string, lines: string[], max = 30): string {
  if (lines.length === 0) return "";
  const shown = lines.slice(0, max).map((line) => `- ${line}`);
  if (lines.length > max) shown.push(`- 외 ${lines.length - max}장`);
  return `\n### ${title} (${lines.length})\n\n${shown.join("\n")}\n`;
}

/** PR 본문용 마크다운 요약 */
export function formatDiffMarkdown(diff: CatalogDiff, fetchedDate: string): string {
  return [
    `## 카드 카탈로그 정기 갱신 (${fetchedDate} 수집)`,
    "",
    `| 항목 | 값 |`,
    `|---|---|`,
    `| 카드 수 | ${diff.oldCount} → ${diff.newCount} |`,
    `| 새 카드 | ${diff.added.length} |`,
    `| 사라진 카드 | ${diff.removed.length} |`,
    `| 새로 단종 | ${diff.discontinued.length} |`,
    `| 연회비 변경 | ${diff.feeChanged.length} |`,
    `| 혜택 요약 변경 | ${diff.benefitChangedCount} |`,
    list("새 카드", diff.added.map(label)),
    list("사라진 카드 (출처에서 삭제)", diff.removed.map(label)),
    list("새로 단종된 카드", diff.discontinued.map(label)),
    list(
      "연회비 변경",
      diff.feeChanged.map(({ entry, before, after }) => `${label(entry)}: ${won(before)} → ${won(after)}`),
    ),
    "",
    "테스트와 빌드는 이 PR을 만들기 전에 워크플로에서 통과했습니다. 내용을 확인한 뒤 머지해 주세요.",
    "",
  ].join("\n");
}
