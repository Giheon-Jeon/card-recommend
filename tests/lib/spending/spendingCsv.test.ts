import { describe, expect, it } from "vitest";
import type { MonthlySnapshot } from "@/lib/spending/spendingHistory";
import { buildSpendingHistoryCsv, toCsv } from "@/lib/spending/spendingCsv";

const BOM = "\uFEFF";
/** 첫 줄(BOM 제외)의 첫 칸에 쓰인 글자 */
const cell = (value: string | number) => toCsv([[value]]).slice(BOM.length, -2);

describe("toCsv", () => {
  it("UTF-8 BOM으로 시작하고 줄마다 CRLF로 끝난다", async () => {
    const csv = toCsv([["월", "지출"], ["2026-12", 1000]]);
    expect(csv).toBe(`${BOM}월,지출\r\n2026-12,1000\r\n`);
    const bytes = new Uint8Array(await new Blob([csv]).arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it("쉼표, 따옴표, 줄바꿈이 있는 글자는 따옴표로 감싼다", () => {
    expect(cell("Dear, Shopper")).toBe('"Dear, Shopper"');
    expect(cell('카드 "A"')).toBe('"카드 ""A"""');
    expect(cell("첫 줄\n둘째 줄")).toBe('"첫 줄\n둘째 줄"');
    expect(cell("평범한 카드")).toBe("평범한 카드");
  });

  it.each([
    ["=1+1", "'=1+1"],
    ["+82", "'+82"],
    ["-카드", "'-카드"],
    ["@SUM(A1)", "'@SUM(A1)"],
    ["\t=1", "'\t=1"],
    ["\r=1", "\"'\r=1\""],
    ["＝1+1", "'＝1+1"],
    ['=HYPERLINK("http://a","b")', '"\'=HYPERLINK(""http://a"",""b"")"'],
  ])("수식으로 읽힐 글자 %j 앞에 작은따옴표를 붙인다", (input, expected) => {
    expect(cell(input)).toBe(expected);
  });

  it("음수 금액은 숫자 그대로 둔다", () => {
    expect(cell(-12000)).toBe("-12000");
    expect(cell(0)).toBe("0");
  });
});

describe("buildSpendingHistoryCsv", () => {
  const categories = [
    { id: "cafe", label: "카페/디저트" },
    { id: "mart", label: "대형마트/슈퍼" },
  ];
  const history: MonthlySnapshot[] = [
    {
      month: "2026-11",
      spending: { cafe: 50000, mart: 120000 },
      totalSpend: 170000,
      cards: [
        { id: "a", name: "=위험한, 카드", monthlyBenefit: 3000, netMonthlyBenefit: -2000 },
        { id: "b", name: "2위 카드", monthlyBenefit: 1000, netMonthlyBenefit: -3000 },
      ],
      savedAt: new Date(2026, 11, 1, 0, 30).toISOString(),
    },
    { month: "2026-12", spending: { mart: 90000 }, totalSpend: 90000, cards: [], savedAt: "" },
  ];

  it("저장된 월, 총 지출, 카테고리별 지출, 1위 카드, 기록한 날만 한 달에 한 줄로 쓴다", () => {
    expect(buildSpendingHistoryCsv(history, categories)).toBe(
      [
        `${BOM}월,총 지출(원),카페/디저트(원),대형마트/슈퍼(원),1위 카드,1위 카드 월 혜택(원),1위 카드 월 순혜택(원),기록한 날`,
        "2026-11,170000,50000,120000,\"'=위험한, 카드\",3000,-2000,2026-12-01",
        "2026-12,90000,0,90000,,,,",
        "",
      ].join("\r\n"),
    );
  });

  it("기록이 없으면 제목 줄만 쓴다", () => {
    expect(buildSpendingHistoryCsv([], categories).split("\r\n")).toHaveLength(2);
  });
});
