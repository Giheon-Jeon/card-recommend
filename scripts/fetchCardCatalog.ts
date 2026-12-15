/**
 * 카드고릴라(card-gorilla.com)에서 카드 카탈로그를 수집합니다. 카드마다 두 곳을 읽습니다.
 * 1. 상세 페이지에 SEO용으로 정적 렌더링되는 application/ld+json(schema.org Product)
 *    → 카드명, 카드사, 카드 유형(신용/체크), 연회비, 이미지 URL, 혜택 요약 텍스트
 * 2. 상세 페이지가 쓰는 카드 API(/v1/cards/{id})
 *    → 전월실적 기준, 단종 여부, 구간별 통합 한도, 혜택별 월 한도 (해석: src/lib/catalog/cardLimitParser.ts)
 * API를 읽지 못해도 1번 정보만으로 카드를 남깁니다.
 *
 * 실행: npx tsx scripts/fetchCardCatalog.ts [--limit=50] [--concurrency=4] [--api-cache=.cache/card-api] [--limits-only]
 * - --api-cache: API 응답 원문을 폴더에 저장하고, 있으면 다시 받지 않고 씁니다. (해석 규칙을 고칠 때 다시 수집하지 않도록)
 * - --limits-only: 기존 카탈로그는 그대로 두고 실적·한도·단종 필드만 다시 만들고, 빠진 숫자 연회비를 문구에서 채웁니다. (--api-cache와 함께 쓰면 요청 없이 다시 해석)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { extractCardLimits, type CardApiDetail, type CardLimitFields } from "../src/lib/catalog/cardLimitParser.ts";
import { parseAnnualFeeText } from "../src/lib/catalog/annualFeeText.ts";

const SITEMAP_URL = "https://www.card-gorilla.com/sitemap-cards.xml";
const DETAIL_URL = (id: number) => `https://www.card-gorilla.com/card/detail/${id}`;
const API_URL = (id: number) => `https://api.card-gorilla.com:8080/v1/cards/${id}`;
// 연락처는 코드에 적지 않고, 필요하면 CATALOG_CONTACT 환경 변수(예: GitHub 저장소 변수)로 넣습니다.
const CONTACT = process.env.CATALOG_CONTACT?.trim() || "https://card-recommend-weld.vercel.app/";
const USER_AGENT = `card-recommend-catalog-bot/1.0 (+personal project; contact: ${CONTACT})`;
const OUTPUT_DIR = join(process.cwd(), "data", "catalog");
const OUTPUT_FILE = join(OUTPUT_DIR, "cards-catalog.json");
const REQUEST_INTERVAL_MS = 300;

interface CatalogEntry extends CardLimitFields {
  sourceId: number;
  sourceUrl: string;
  name: string;
  issuer: string;
  category: string;
  annualFeeText?: string;
  annualFee?: number;
  imageUrl?: string;
  benefitSummary?: string;
  fetchedAt: string;
}

function parseArgs() {
  const args = process.argv.slice(2);
  const limitArg = args.find((a) => a.startsWith("--limit="));
  const concurrencyArg = args.find((a) => a.startsWith("--concurrency="));
  const apiCacheArg = args.find((a) => a.startsWith("--api-cache="));
  return {
    limit: limitArg ? Number(limitArg.split("=")[1]) : undefined,
    concurrency: concurrencyArg ? Number(concurrencyArg.split("=")[1]) : 4,
    apiCacheDir: apiCacheArg ? join(process.cwd(), apiCacheArg.split("=")[1]) : undefined,
    limitsOnly: args.includes("--limits-only"),
  };
}

const options = parseArgs();

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.text();
}

/** 카드 API 응답 원문. --api-cache가 있으면 저장해 두고 다시 씁니다. */
async function fetchCardApi(id: number): Promise<{ body: string; fromCache: boolean }> {
  const cacheFile = options.apiCacheDir ? join(options.apiCacheDir, `${id}.json`) : null;
  if (cacheFile && existsSync(cacheFile)) return { body: readFileSync(cacheFile, "utf-8"), fromCache: true };
  const body = await fetchText(API_URL(id));
  if (cacheFile) writeFileSync(cacheFile, body, "utf-8");
  return { body, fromCache: false };
}

/** 카드 API에서 실적·한도·단종 정보를 읽습니다. 실패하면 빈 값으로 넘어갑니다. */
async function fetchCardLimits(id: number): Promise<CardLimitFields> {
  try {
    const { body, fromCache } = await fetchCardApi(id);
    if (!fromCache) await sleep(REQUEST_INTERVAL_MS);
    const detail = JSON.parse(body) as CardApiDetail;
    return extractCardLimits(detail);
  } catch (err) {
    console.error(`[api skip] id=${id}: ${(err as Error).message}`);
    return {};
  }
}

async function fetchCardIds(): Promise<number[]> {
  const xml = await fetchText(SITEMAP_URL);
  const ids: number[] = [];
  const regex = /\/card\/detail\/(\d+)</g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    ids.push(Number(match[1]));
  }
  return ids;
}

function extractLdJsonProduct(html: string): any | null {
  const scriptMatches = html.matchAll(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
  );
  for (const m of scriptMatches) {
    try {
      const parsed = JSON.parse(m[1]);
      const graph = parsed["@graph"];
      if (Array.isArray(graph)) {
        const product = graph.find((node: any) => node["@type"] === "Product");
        if (product) return product;
      }
    } catch {
      // 다음 script 태그 시도
    }
  }
  return null;
}

function toCatalogEntry(id: number, product: any, limits: CardLimitFields): CatalogEntry {
  const rawName: string = product.name ?? "";
  const name = rawName.replace(/\s*\|\s*카드고릴라\s*$/, "").trim();
  const priceText: string | undefined = product.offers?.description;
  // 숫자 연회비가 없는 카드가 많아, 없으면 연회비 문구에서 구합니다.
  const price: number | undefined =
    typeof product.offers?.price === "number" ? product.offers.price : parseAnnualFeeText(priceText);

  return {
    sourceId: id,
    sourceUrl: DETAIL_URL(id),
    name,
    issuer: product.brand?.name ?? "",
    category: product.category ?? "",
    annualFeeText: priceText,
    annualFee: price,
    imageUrl: product.image,
    benefitSummary: product.description,
    ...limits,
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchOne(id: number): Promise<CatalogEntry | null> {
  try {
    const html = await fetchText(DETAIL_URL(id));
    const product = extractLdJsonProduct(html);
    if (!product) return null;
    await sleep(REQUEST_INTERVAL_MS);
    return toCatalogEntry(id, product, await fetchCardLimits(id));
  } catch (err) {
    console.error(`[skip] id=${id}: ${(err as Error).message}`);
    return null;
  }
}

async function runPool(ids: number[], concurrency: number): Promise<CatalogEntry[]> {
  const results: CatalogEntry[] = [];
  let cursor = 0;

  async function worker() {
    while (cursor < ids.length) {
      const id = ids[cursor++];
      const entry = await fetchOne(id);
      if (entry) results.push(entry);
      await sleep(REQUEST_INTERVAL_MS);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return results;
}

const LIMIT_FIELDS: (keyof CardLimitFields)[] = ["performanceStandard", "spendTiers", "categoryCaps", "discontinued"];

/** 기존 카탈로그의 실적·한도·단종 필드만 다시 만듭니다. */
async function refreshLimitsOnly() {
  const entries = JSON.parse(readFileSync(OUTPUT_FILE, "utf-8")) as CatalogEntry[];
  console.log(`기존 카탈로그 ${entries.length}장의 실적·한도 정보를 다시 만듭니다.`);
  const updated: CatalogEntry[] = [];
  let cursor = 0;
  async function worker() {
    while (cursor < entries.length) {
      const entry = { ...entries[cursor++] };
      for (const field of LIMIT_FIELDS) delete entry[field];
      entry.annualFee ??= parseAnnualFeeText(entry.annualFeeText);
      updated.push({ ...entry, ...(await fetchCardLimits(entry.sourceId)) });
    }
  }
  await Promise.all(Array.from({ length: options.concurrency }, () => worker()));
  updated.sort((a, b) => a.sourceId - b.sourceId);
  writeFileSync(OUTPUT_FILE, JSON.stringify(updated, null, 2) + "\n", "utf-8");
  console.log(`완료: ${updated.length}장 -> ${OUTPUT_FILE}`);
}

async function main() {
  const { limit, concurrency, apiCacheDir, limitsOnly } = options;
  if (apiCacheDir) mkdirSync(apiCacheDir, { recursive: true });
  if (limitsOnly) return refreshLimitsOnly();

  console.log("사이트맵에서 카드 ID 목록을 가져오는 중...");
  let ids = await fetchCardIds();
  console.log(`전체 ${ids.length}개 카드 ID 확인.`);

  if (limit) {
    ids = ids.slice(0, limit);
    console.log(`--limit 옵션에 따라 ${ids.length}개만 수집합니다.`);
  }

  const entries = await runPool(ids, concurrency);
  entries.sort((a, b) => a.sourceId - b.sourceId);

  mkdirSync(OUTPUT_DIR, { recursive: true });
  writeFileSync(OUTPUT_FILE, JSON.stringify(entries, null, 2) + "\n", "utf-8");

  console.log(`완료: ${entries.length}/${ids.length}건 수집 -> ${OUTPUT_FILE}`);
}

main().catch((err) => {
  console.error("카탈로그 수집 실패:", err);
  process.exit(1);
});
