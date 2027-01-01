/**
 * 카드고릴라 카드 상세 API 응답에서 전월실적 기준, 단종 여부, 혜택 한도를 뽑아 카탈로그 필드로 만듭니다.
 *
 * 카드사 혜택 설명은 형식이 제각각이라 아래처럼 "확실한 문구"만 한도로 읽습니다.
 * - 구간별 통합 한도: "전월실적 30만원 이상: 월 1만원 할인한도" 또는 표가 한 줄로 풀린
 *   "전월 실적 30만원 이상 50만원 이상 … 월간 할인 한도 5천원 1만원 …" (설명에 '통합'이 있을 때만 카드 전체 한도로 봅니다)
 * - 혜택별 월 한도: "월 최대 3천원 할인", "월 1,500원 한도", "월 적립한도: 5천", 혜택별 구간 표(가장 낮은 구간 값)
 * '한도'라는 말이 없는 금액(1회 결제 금액 등)은 한도로 보지 않고, 1,000원 미만 "한도"(리터당 금액 등)는 버립니다.
 *
 * 수집 스크립트(scripts/fetchCardCatalog.ts)에서도 불러오므로 경로 별칭(@/)을 쓰지 않습니다.
 */
import { KEYWORD_MAP, matchesCategoryKeyword } from "./categoryKeywords.ts";
import { describeSpendTiers } from "./performanceText.ts";
import { AMOUNT, parseKoreanAmount } from "./koreanAmount.ts";

export interface CardApiBenefit {
  title?: string | null;
  comment?: string | null;
  info?: string | null;
}

/** API 응답 중 여기서 쓰는 필드만 */
export interface CardApiDetail {
  pre_month_money?: number | null;
  is_discon?: boolean | null;
  key_benefit?: CardApiBenefit[] | null;
}

export interface SpendTier {
  /** 이 구간의 전월실적 기준(원) */
  minSpend: number;
  /** 이 구간의 월 통합 혜택 한도(원). 모르면 없음 */
  monthlyCap?: number;
}

/** 카탈로그 항목에 더하는 필드 */
export interface CardLimitFields {
  performanceStandard?: string;
  spendTiers?: SpendTier[];
  /** 카테고리별 월 혜택 한도(원) */
  categoryCaps?: Record<string, number>;
  discontinued?: true;
}

/** 이 금액보다 작은 "한도"는 리터당 할인액 같은 다른 값으로 봅니다. */
const MIN_CAP = 1000;

const ENTITIES: Record<string, string> = { nbsp: " ", middot: "·", amp: "&", lt: "<", gt: ">", quot: '"', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', apos: "'" };

/** HTML 조각을 한 줄 텍스트로 바꿉니다. */
export function htmlToText(html: string | null | undefined): string {
  return (html ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#\d+|[a-z]+);/gi, (m, name: string) =>
      name.startsWith("#") ? String.fromCharCode(Number(name.slice(1))) : (ENTITIES[name.toLowerCase()] ?? m),
    )
    .replace(/Powered by Froala Editor/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export { parseKoreanAmount };

const UNIT = String.raw`\s*(?:원|점|포인트|P)?`;
/** 금액 뒤에 이상·미만·%가 오면 한도가 아니라 실적 기준이나 비율입니다. */
const NOT_CAP = String.raw`(?!${UNIT}\s*(?:이상|미만|~|%))`;

/** 이 금액보다 큰 "혜택별 월 한도"는 이용 금액 한도 등을 잘못 읽은 것으로 봅니다. */
const MAX_CATEGORY_CAP = 100_000;
/** 구간별 통합 한도의 상한. 이보다 크면 실적 기준을 한도로 잘못 읽은 것으로 봅니다. */
const MAX_TIER_CAP = 300_000;

interface TierRun {
  rows: { minSpend: number; cap: number }[];
  start: number;
  end: number;
}

/** "전월실적", "전월 이용금액", "전월 국내 가맹점 이용실적", "지난달 실적" 같은 실적 기준 머리말 */
const PERF_LABEL = String.raw`(?:전월|지난\s*달)\s*(?:[가-힣]{1,4}\s+){0,3}?(?:이용\s*)?(?:실적|이용\s*금액)`;
const ANCHOR = new RegExp(`${PERF_LABEL}|한도`, "g");
const TOKEN = new RegExp(String.raw`(${AMOUNT})${UNIT}\s*(이상|미만)?`, "y");
/** 금액 사이에 와도 되는 말. 다른 혜택 문장(1회·건당·글머리표 -)이 나오면 표가 끝난 것으로 봅니다. */
const FILLER = /[^\d\-※]{0,24}/y;
const FILLER_STOP = /회|건당|\d/;
const USAGE_LIMIT = /^\s*(?:이용|결제|승인)/;

/**
 * 실적 구간별 한도 표를 찾습니다. 금액을 순서대로 읽어
 * "이상"이 붙은 금액은 구간 기준, 아무것도 붙지 않은 금액은 한도로 보고 같은 순서끼리 짝짓습니다.
 * - "전월실적 30만원 이상: 월 1만원 할인한도"
 * - "전월 실적 30만원 이상 50만원 이상 … 월간 할인 한도 5천원 1만원 …"
 * - "월 할인 한도 30만원 이상 60만원 미만 1만원 60만원 이상 … 2만원"
 */
function findTierRuns(text: string): TierRun[] {
  const runs: TierRun[] = [];
  for (const anchor of text.matchAll(ANCHOR)) {
    let pos = anchor.index! + anchor[0].length;
    const thresholds: number[] = [];
    const caps: number[] = [];
    let usageLimit = false;
    let end = pos;
    for (;;) {
      FILLER.lastIndex = pos;
      const gap = FILLER.exec(text)!;
      // 금액 바로 앞까지만 건너뜁니다(FILLER가 다음 금액 앞에서 멈추도록 숫자는 받지 않음).
      // 1회·건당 금액은 전월실적 기준이 아니므로 거기서 멈춥니다.
      if (FILLER_STOP.test(gap[0].replace(/\s/g, ""))) break;
      TOKEN.lastIndex = pos + gap[0].length;
      const token = TOKEN.exec(text);
      if (!token) break;
      // 표 중간의 비율("할인율 5%")은 건너뜁니다.
      if (/^\s*%/.test(text.slice(TOKEN.lastIndex))) {
        pos = TOKEN.lastIndex + text.slice(TOKEN.lastIndex).indexOf("%") + 1;
        continue;
      }
      const value = parseKoreanAmount(token[1]);
      if (value === null) break;
      // "50만~100만원 미만"처럼 ~ 앞의 금액은 그 구간의 기준입니다.
      const startsRange = /^\s*~/.test(text.slice(TOKEN.lastIndex));
      if (token[2] === "이상" || startsRange) thresholds.push(value);
      else if (!token[2]) {
        // 표는 실적 기준부터 시작합니다. 한도가 먼저 나오면 다른 문장입니다.
        if (thresholds.length === 0) break;
        // "10만원 이용금액까지"는 혜택 한도가 아니라 할인 대상 이용 금액의 한도입니다.
        if (USAGE_LIMIT.test(text.slice(TOKEN.lastIndex, TOKEN.lastIndex + 8))) {
          usageLimit = true;
          break;
        }
        caps.push(value);
      }
      pos = end = TOKEN.lastIndex;
    }
    // "…월 1만원 할인한도"처럼 '한도'가 표 뒤에 오기도 하므로 앞뒤를 조금 더 봅니다.
    const window = text.slice(Math.max(0, anchor.index! - 12), end + 10);
    const validCaps = caps.every((c) => c >= MIN_CAP && c <= MAX_TIER_CAP);
    if (!usageLimit && thresholds.length > 0 && thresholds.length === caps.length && /한도/.test(window) && validCaps) {
      runs.push({ rows: thresholds.map((minSpend, i) => ({ minSpend, cap: caps[i] })), start: anchor.index!, end });
    }
  }
  return runs;
}

function uniqueSortedTiers(rows: { minSpend: number; cap: number }[]): SpendTier[] {
  const byMin = new Map<number, number>();
  // 같은 구간에 다른 한도가 적혀 있으면 작은 값을 씁니다(과대 추정 방지).
  for (const { minSpend, cap } of rows) byMin.set(minSpend, Math.min(byMin.get(minSpend) ?? Infinity, cap));
  const sorted = [...byMin.entries()].sort((a, b) => a[0] - b[0]).map(([minSpend, monthlyCap]) => ({ minSpend, monthlyCap }));
  // 실적이 높은데 한도가 줄어드는 구간은 원문 오타 등으로 보고, 거기서부터 버립니다.
  const drop = sorted.findIndex((tier, i) => i > 0 && tier.monthlyCap < sorted[i - 1].monthlyCap);
  return drop === -1 ? sorted : sorted.slice(0, drop);
}

/**
 * 기준과 한도가 떨어져 있는 표: "전월 … 이용실적 20만원 이상 50만원 이상 70만원 이상 (카테고리별 행들) 통합 월 캐시백 한도 1만원 2만원 3만원"
 * 기준 개수와 통합 한도 개수가 같을 때만 짝짓습니다.
 */
function findGridTiers(text: string): { minSpend: number; cap: number }[] {
  const head = new RegExp(String.raw`${PERF_LABEL}((?:\s*${AMOUNT}${UNIT}\s*이상)+)`, "g");
  const capRow = new RegExp(String.raw`통합[^\d\-]{0,15}?한도((?:\s*${AMOUNT}${UNIT})+)`, "y");
  for (const m of text.matchAll(head)) {
    const thresholds = [...m[1].matchAll(new RegExp(`(${AMOUNT})`, "g"))].map((t) => parseKoreanAmount(t[1]));
    if (thresholds.length < 2 || thresholds.some((t) => t === null)) continue;
    const after = m.index! + m[0].length;
    const searchEnd = Math.min(text.length, after + 300);
    for (let i = text.indexOf("통합", after); i !== -1 && i < searchEnd; i = text.indexOf("통합", i + 2)) {
      capRow.lastIndex = i;
      const row = capRow.exec(text);
      if (!row) continue;
      const caps = [...row[1].matchAll(new RegExp(`(${AMOUNT})`, "g"))].map((c) => parseKoreanAmount(c[1]));
      if (caps.length === thresholds.length && caps.every((c) => c !== null && c >= MIN_CAP && c <= MAX_TIER_CAP)) {
        return thresholds.map((minSpend, k) => ({ minSpend: minSpend!, cap: caps[k]! }));
      }
    }
  }
  return [];
}

/** 카드 전체 통합 한도 구간. 설명에 '통합'과 '한도'가 함께 있을 때만 읽습니다. */
export function parseIntegratedTiers(text: string): SpendTier[] {
  if (!/통합/.test(text) || !/한도/.test(text)) return [];
  const grid = findGridTiers(text);
  if (grid.length > 0) return uniqueSortedTiers(grid);
  return uniqueSortedTiers(findTierRuns(text).flatMap((run) => run.rows));
}

/**
 * "...최대 10만원 한도(최대 1만원 할인한도)"처럼, 사용 금액 한도 바로 뒤 괄호 안에
 * 진짜 할인 한도가 따로 적혀 있으면 바깥 금액은 한도가 아닙니다(괄호 안 값만 한도).
 */
const OVERRIDE_CAP_AHEAD = /^\s*[(（][^)）]{0,20}?(?:할인|적립|캐시백)\s*한도\s*[)）]/;

/** 혜택 하나의 설명에서 월 한도를 찾습니다. 여러 개면 가장 큰 값, 혜택별 구간 표는 가장 낮은 구간 값. */
export function parseBenefitMonthlyCap(text: string): number | null {
  const runs = findTierRuns(text);
  // 통합이 아닌 혜택별 구간 표를 확실히 읽었으면, "월 최대 X 할인" 같은 머리말의 상한 문구보다
  // 표의 가장 낮은 구간 값을 우선합니다(실적이 낮은 사용자는 머리말 상한을 받지 못합니다).
  if (runs.length > 0 && !/통합/.test(text)) {
    const lowest = Math.min(...runs.flatMap((run) => run.rows.map((r) => r.cap)));
    return lowest <= MAX_CATEGORY_CAP ? lowest : null;
  }
  const inRun = (index: number) => runs.some((r) => index >= r.start && index < r.end);
  const patterns = [
    String.raw`월\s*(?:최대\s*)?(${AMOUNT})${NOT_CAP}${UNIT}\s*(?:까지\s*)?(?:할인|적립|캐시백)?\s*한도`,
    String.raw`월\s*최대\s*(${AMOUNT})${NOT_CAP}${UNIT}\s*(?:까지\s*)?(?:할인|적립|캐시백|청구)`,
    String.raw`월간?\s*(?:통합\s*)?(?:할인|적립|캐시백)\s*한도\s*[:：]?\s*(${AMOUNT})${NOT_CAP}`,
    String.raw`월\s*\d+\s*회\s*,?\s*최대\s*(${AMOUNT})${NOT_CAP}${UNIT}\s*한도`,
    // 괄호 안에 적힌 진짜 할인/적립/캐시백 한도(바깥의 사용 금액 한도를 덮어씁니다).
    String.raw`[(（]\s*(?:최대\s*)?(${AMOUNT})${NOT_CAP}${UNIT}\s*(?:할인|적립|캐시백)\s*한도\s*[)）]`,
  ];
  const caps: number[] = [];
  for (const p of patterns) {
    for (const m of text.matchAll(new RegExp(p, "g"))) {
      if (inRun(m.index!)) continue;
      // "결제금액 기준 월 10만원 한도"는 혜택 한도가 아니라 대상 금액의 한도입니다.
      if (/(?:이용|결제|승인)\s*금액\s*(?:기준)?\s*$/.test(text.slice(Math.max(0, m.index! - 12), m.index!))) continue;
      // 바로 뒤 괄호 안에 진짜 할인 한도가 따로 있으면 이 금액(사용 금액 한도)은 건너뜁니다.
      if (OVERRIDE_CAP_AHEAD.test(text.slice(m.index! + m[0].length, m.index! + m[0].length + 30))) continue;
      const v = parseKoreanAmount(m[1]);
      if (v !== null && v >= MIN_CAP && v <= MAX_CATEGORY_CAP) caps.push(v);
    }
  }
  return caps.length > 0 ? Math.max(...caps) : null;
}

/** 혜택 제목·한 줄 설명으로 지출 카테고리를 찾습니다. */
export function matchBenefitCategories(benefit: CardApiBenefit): string[] {
  const label = `${benefit.title ?? ""} ${htmlToText(benefit.comment)}`;
  return Object.entries(KEYWORD_MAP)
    .filter(([, keywords]) => keywords.some((k) => matchesCategoryKeyword(label, k)))
    .map(([category]) => category);
}

/**
 * 카드 전체 통합 한도 구간을 투표로 선택합니다.
 * 혜택마다 같은 통합 한도 표를 반복해 적는 경우가 많아, 가장 여러 번 나온 표(같으면 구간이 많은 표)를 씁니다.
 * base(기본 실적 기준)가 표의 첫 구간보다 낮으면, 첫 구간과 같은 한도로 그 앞에 구간을 추가합니다.
 */
function selectIntegratedTiers(allBenefits: CardApiBenefit[], base: number | null): SpendTier[] {
  const tierSets = new Map<string, { tiers: SpendTier[]; count: number }>();
  for (const b of allBenefits) {
    const parsed = parseIntegratedTiers(htmlToText(b.info));
    if (parsed.length === 0) continue;
    const key = JSON.stringify(parsed);
    const prev = tierSets.get(key);
    tierSets.set(key, { tiers: parsed, count: (prev?.count ?? 0) + 1 });
  }
  let tiers: SpendTier[] =
    [...tierSets.values()].sort((a, b) => b.count - a.count || b.tiers.length - a.tiers.length)[0]?.tiers ?? [];

  if (base !== null && tiers.length > 0 && tiers[0].minSpend > base) {
    // 통합 한도 표보다 낮은 기본 실적 구간(조건 없음 포함)이 있으면 앞에 둡니다.
    // 실적이 늘었는데 혜택이 줄지 않도록 첫 표의 한도를 그대로 씁니다.
    tiers.unshift({ minSpend: base, monthlyCap: tiers[0].monthlyCap });
  }
  if (tiers.length === 0 && base !== null && base > 0) tiers = [{ minSpend: base }];
  return tiers;
}

/**
 * 유의사항을 뺀 혜택들의 설명에서 혜택별 월 한도를 읽어 카테고리별로 집계합니다.
 * 여러 혜택이 같은 카테고리에 걸리면 가장 큰 한도를 씁니다.
 */
function aggregateCategoryCaps(benefits: CardApiBenefit[]): Record<string, number> {
  const categoryCaps: Record<string, number> = {};
  for (const b of benefits) {
    const cap = parseBenefitMonthlyCap(htmlToText(b.info));
    if (cap === null) continue;
    for (const category of matchBenefitCategories(b)) {
      categoryCaps[category] = Math.max(categoryCaps[category] ?? 0, cap);
    }
  }
  return categoryCaps;
}

/** API 응답을 카탈로그 필드로 바꿉니다. */
export function extractCardLimits(detail: CardApiDetail): CardLimitFields {
  const fields: CardLimitFields = {};
  if (detail.is_discon) fields.discontinued = true;

  const allBenefits = detail.key_benefit ?? [];
  // 유의사항은 특정 혜택 설명이 아니므로 혜택별 한도에서는 빼지만, 카드 전체 통합 한도는 주로 여기에 적혀 있습니다.
  const benefits = allBenefits.filter((b) => !/유의사항/.test(b.title ?? ""));

  const base = typeof detail.pre_month_money === "number" && detail.pre_month_money >= 0 ? detail.pre_month_money : null;
  const tiers = selectIntegratedTiers(allBenefits, base);
  if (tiers.length > 0) fields.spendTiers = tiers;
  if (tiers.length > 0 || base === 0) fields.performanceStandard = describeSpendTiers(tiers);

  const categoryCaps = aggregateCategoryCaps(benefits);
  if (Object.keys(categoryCaps).length > 0) fields.categoryCaps = categoryCaps;

  return fields;
}
