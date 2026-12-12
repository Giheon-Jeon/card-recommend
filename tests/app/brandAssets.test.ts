import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (file: string) => fs.readFileSync(path.join(root, file));

/** PNG 헤더(IHDR)에서 가로·세로 크기를 읽습니다. */
function pngSize(file: string): { width: number; height: number } {
  const buf = read(file);
  expect(buf.subarray(1, 4).toString("ascii")).toBe("PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

const indexHtml = read("index.html").toString("utf-8");
const meta = (attr: "property" | "name", key: string) =>
  new RegExp(`<meta ${attr}="${key.replace(/[:.]/g, "\\$&")}" content="([^"]+)"`).exec(indexHtml)?.[1];

describe("로고·앱 아이콘", () => {
  const manifest = JSON.parse(read("public/manifest.webmanifest").toString("utf-8")) as {
    icons: { src: string; sizes: string; type: string; purpose?: string }[];
  };

  it("매니페스트의 PNG 아이콘이 실제 파일로 있고 표기한 크기와 같다", () => {
    const pngIcons = manifest.icons.filter((icon) => icon.type === "image/png");
    expect(pngIcons.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    for (const icon of pngIcons) {
      const [width, height] = icon.sizes.split("x").map(Number);
      expect(pngSize(`public${icon.src}`)).toEqual({ width, height });
    }
  });

  it("maskable 아이콘은 PNG로 제공한다", () => {
    const maskable = manifest.icons.find((icon) => icon.purpose === "maskable");
    expect(maskable?.type).toBe("image/png");
  });

  it("iOS 홈 화면 아이콘은 SVG가 아닌 180×180 PNG를 쓴다", () => {
    const href = /<link rel="apple-touch-icon" href="([^"]+)"/.exec(indexHtml)?.[1];
    expect(href).toMatch(/\.png$/);
    expect(pngSize(`public${href}`)).toEqual({ width: 180, height: 180 });
  });
});

describe("링크 공유 미리보기 (Open Graph)", () => {
  it("제목·설명·이미지 메타 태그가 있고 이미지는 절대 주소다", () => {
    expect(meta("property", "og:title")).toContain("카드 혜택 트래커");
    expect(meta("property", "og:description")).toBeTruthy();
    expect(meta("property", "og:image")).toMatch(/^https:\/\//);
    expect(meta("name", "twitter:card")).toBe("summary_large_image");
  });

  it("og:image가 가리키는 파일이 있고 크기 표기(1200×630)와 같다", () => {
    const imagePath = new URL(meta("property", "og:image")!).pathname;
    expect(pngSize(`public${imagePath}`)).toEqual({
      width: Number(meta("property", "og:image:width")),
      height: Number(meta("property", "og:image:height")),
    });
  });

  it("og:url과 og:image는 같은 사이트 주소를 쓴다", () => {
    expect(new URL(meta("property", "og:image")!).origin).toBe(new URL(meta("property", "og:url")!).origin);
  });
});
