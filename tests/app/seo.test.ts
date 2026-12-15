import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf-8");
const indexHtml = read("index.html");
const siteUrl = /<meta property="og:url" content="([^"]+)"/.exec(indexHtml)![1];

describe("검색 엔진 노출", () => {
  it("robots.txt는 수집을 허용하고 사이트맵 위치를 알려준다", () => {
    const robots = read("public/robots.txt");
    expect(robots).toMatch(/User-agent: \*/);
    expect(robots).not.toMatch(/Disallow: \/\s*$/m);
    expect(robots).toContain(`Sitemap: ${siteUrl}sitemap.xml`);
  });

  it("사이트맵에 사이트 주소와 날짜 형식의 lastmod가 있다", () => {
    const sitemap = read("public/sitemap.xml");
    expect(sitemap).toContain(`<loc>${siteUrl}</loc>`);
    expect(sitemap).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
  });

  it("대표 주소(canonical)가 공유 미리보기 주소와 같다", () => {
    expect(indexHtml).toContain(`<link rel="canonical" href="${siteUrl}" />`);
  });

  it("구조화 데이터가 올바른 JSON이고 사이트 정보를 담는다", () => {
    const json = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(indexHtml)?.[1];
    const data = JSON.parse(json!);
    expect(data["@type"]).toBe("WebApplication");
    expect(data.url).toBe(siteUrl);
    expect(data.name).toBe("카드 혜택 트래커");
  });
});
