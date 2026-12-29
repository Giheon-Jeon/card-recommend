/**
 * 번들 크기 예산 검사. 빌드 결과(dist)의 파일 크기를 gzip 기준으로 재서 예산을 넘으면 실패시킵니다.
 * 첫 화면에 필요한 파일은 dist/index.html이 직접 불러오거나 미리 불러오는(modulepreload) 파일로 판단합니다.
 */
export interface BudgetConfig {
  /** 첫 화면 JS 중 앱 코드·라이브러리 (카드 데이터 제외), KB(gzip) */
  initialScriptKB: number;
  /** 첫 화면에 함께 받는 카드 데이터 청크, KB(gzip) */
  catalogDataKB: number;
  /** 첫 화면 CSS 합계, KB(gzip) */
  initialStyleKB: number;
  /** 화면을 열 때 따로 받는(지연 로딩) JS 청크 하나의 최대 크기, KB(gzip) */
  lazyChunkKB: number;
}

export interface AssetSize {
  file: string;
  gzipBytes: number;
}

export interface BudgetReport {
  initialScript: AssetSize[];
  catalogData: AssetSize[];
  initialStyle: AssetSize[];
  lazyChunks: AssetSize[];
}

export interface BudgetResult {
  name: keyof BudgetConfig;
  label: string;
  actualKB: number;
  limitKB: number;
  ok: boolean;
}

const CATALOG_CHUNK = /cards-catalog-[^/]*\.js$/;

/** index.html에서 첫 화면에 쓰는 JS·CSS 경로를 뽑습니다. */
export function findInitialAssets(indexHtml: string): { scripts: string[]; styles: string[] } {
  const scripts = new Set<string>();
  const styles = new Set<string>();
  for (const m of indexHtml.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+)"/g)) scripts.add(m[1]);
  for (const m of indexHtml.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g)) scripts.add(m[1]);
  for (const m of indexHtml.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)) styles.add(m[1]);
  const clean = (p: string) => p.replace(/^\//, "");
  return { scripts: [...scripts].map(clean), styles: [...styles].map(clean) };
}

/**
 * 파일 목록과 크기를 첫 화면 JS / 카드 데이터 / 첫 화면 CSS / 지연 로딩 JS로 나눕니다.
 *
 * 카탈로그 청크 이름 규칙(`cards-catalog-*.js`)에 매칭되더라도 index.html의 첫 화면 목록
 * (스크립트·modulepreload)에 없으면 "실제로는 지연 로딩"이므로 지연 로딩 JS로 분류합니다.
 * 파일명 규칙만 보고 무조건 카드 데이터로 묶으면, 상세 전용 청크처럼 이름만 비슷하고
 * 실제로는 첫 화면에 안 실리는 파일까지 카드 데이터 예산에 섞여 예산 검사의 의미가 없어집니다.
 */
export function classifyAssets(indexHtml: string, assets: AssetSize[]): BudgetReport {
  const { scripts, styles } = findInitialAssets(indexHtml);
  const report: BudgetReport = { initialScript: [], catalogData: [], initialStyle: [], lazyChunks: [] };
  for (const asset of assets) {
    if (asset.file.endsWith(".css")) {
      if (styles.includes(asset.file)) report.initialStyle.push(asset);
    } else if (asset.file.endsWith(".js")) {
      if (!scripts.includes(asset.file)) report.lazyChunks.push(asset);
      else if (CATALOG_CHUNK.test(asset.file)) report.catalogData.push(asset);
      else report.initialScript.push(asset);
    }
  }
  return report;
}

const kb = (bytes: number) => Math.round((bytes / 1024) * 10) / 10;
const sum = (list: AssetSize[]) => list.reduce((total, a) => total + a.gzipBytes, 0);

export function checkBudget(report: BudgetReport, budget: BudgetConfig): BudgetResult[] {
  const largestLazy = report.lazyChunks.reduce((max, a) => Math.max(max, a.gzipBytes), 0);
  const rows: [keyof BudgetConfig, string, number][] = [
    ["initialScript", "첫 화면 JS (카드 데이터 제외)", sum(report.initialScript)],
    ["catalogData", "카드 데이터", sum(report.catalogData)],
    ["initialStyle", "첫 화면 CSS", sum(report.initialStyle)],
    ["lazyChunk", "가장 큰 지연 로딩 JS", largestLazy],
  ].map(([name, label, bytes]) => [`${name}KB` as keyof BudgetConfig, label as string, bytes as number]);
  return rows.map(([name, label, bytes]) => ({
    name,
    label,
    actualKB: kb(bytes),
    limitKB: budget[name],
    ok: kb(bytes) <= budget[name],
  }));
}
