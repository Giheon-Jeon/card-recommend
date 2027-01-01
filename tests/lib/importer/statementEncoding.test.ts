import { describe, it, expect } from "vitest";
import { decodeCsvBuffer, parseCsvFile } from "@/lib/importer/csvSpendingParser";
import { parseExcelBufferToRows, parseExcelFile } from "@/lib/importer/excelSpendingParser";

/**
 * 명세서 인코딩 감지 회귀 테스트
 * - CSV(parseCsvFile)와 엑셀(parseExcelFile) 경로가 같은 decodeCsvBuffer를 쓰므로 함께 확인합니다.
 */

type Bytes = Uint8Array<ArrayBuffer>;

const BOM = "\uFEFF";

function encodeUtf8(text: string): Bytes {
  return new Uint8Array(new TextEncoder().encode(text));
}

function encodeUtf16(text: string, littleEndian: boolean): Bytes {
  const bytes = new Uint8Array(text.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < text.length; i++) {
    view.setUint16(i * 2, text.charCodeAt(i), littleEndian);
  }
  return bytes;
}

/** 표준 API에는 EUC-KR 인코더가 없으므로 디코더를 전수 조회해 역방향 표를 만든다 */
const eucKrTable = (() => {
  const decoder = new TextDecoder("euc-kr");
  const table = new Map<string, [number, number]>();
  for (let lead = 0x81; lead <= 0xfe; lead++) {
    for (let trail = 0x41; trail <= 0xfe; trail++) {
      const char = decoder.decode(new Uint8Array([lead, trail]));
      if (char.length === 1 && char !== "\uFFFD" && !table.has(char)) {
        table.set(char, [lead, trail]);
      }
    }
  }
  return table;
})();

function encodeEucKr(text: string): Bytes {
  return new Uint8Array(
    [...text].flatMap((char) => {
      if (char.charCodeAt(0) < 0x80) return [char.charCodeAt(0)];
      const pair = eucKrTable.get(char);
      if (!pair) throw new Error(`EUC-KR로 표현할 수 없는 문자: ${char}`);
      return pair;
    })
  );
}

function concatBytes(...parts: (Uint8Array | number[])[]): Bytes {
  return new Uint8Array(parts.flatMap((part) => [...part]));
}

const csvFile = (bytes: Bytes) => new File([bytes], "statement.csv", { type: "text/csv" });
const xlsFile = (bytes: Bytes) =>
  new File([bytes], "statement.xls", { type: "application/vnd.ms-excel" });

const HANGUL_STATEMENT =
  "이용일자,가맹점명,이용금액,승인구분\r\n2026-09-01,스타벅스 강남점,4500,승인\r\n2026-09-02,이마트,35000,취소\r\n";
const HANGUL_ITEMS = [
  { merchant: "스타벅스 강남점", amount: 4500, category: "cafe" },
  { merchant: "이마트", amount: -35000, category: "mart" },
];

// 헤더만 한글이고 나머지 내역은 모두 ASCII인 명세서 (해외 이용 내역 등)
const ASCII_HEAVY_STATEMENT = `이용일자,가맹점명,이용금액\n${Array.from(
  { length: 50 },
  (_, i) => `2026-09-01,OVERSEAS SHOP ${i},${1000 + i}`
).join("\n")}`;

describe("명세서 인코딩 감지", () => {
  describe("지원 인코딩은 CSV와 엑셀 경로에서 같은 결과로 읽힌다", () => {
    const encodings: { name: string; encode: (text: string) => Bytes }[] = [
      { name: "UTF-8", encode: encodeUtf8 },
      { name: "UTF-8 BOM", encode: (text) => encodeUtf8(BOM + text) },
      { name: "EUC-KR", encode: encodeEucKr },
      { name: "UTF-16LE BOM", encode: (text) => encodeUtf16(BOM + text, true) },
      { name: "UTF-16BE BOM", encode: (text) => encodeUtf16(BOM + text, false) },
      { name: "UTF-16LE (BOM 없음)", encode: (text) => encodeUtf16(text, true) },
      { name: "UTF-16BE (BOM 없음)", encode: (text) => encodeUtf16(text, false) },
    ];

    it.each(encodings)("$name: 한글 위주 명세서", async ({ encode }) => {
      const bytes = encode(HANGUL_STATEMENT);
      expect(decodeCsvBuffer(bytes.buffer)).toBe(HANGUL_STATEMENT);
      expect(await parseCsvFile(csvFile(bytes), [])).toEqual(HANGUL_ITEMS);
      expect(await parseExcelFile(xlsFile(bytes), [])).toEqual(HANGUL_ITEMS);
    });

    it.each(encodings)("$name: 한글이 헤더에만 있는 명세서", async ({ encode }) => {
      const bytes = encode(ASCII_HEAVY_STATEMENT);
      expect(decodeCsvBuffer(bytes.buffer)).toBe(ASCII_HEAVY_STATEMENT);

      const csvItems = await parseCsvFile(csvFile(bytes), []);
      expect(csvItems).toHaveLength(50);
      expect(csvItems[49]).toMatchObject({ merchant: "OVERSEAS SHOP 49", amount: 1049 });
      expect(await parseExcelFile(xlsFile(bytes), [])).toEqual(csvItems);
    });

    it.each(encodings)("$name: 한글이 전혀 없는 텍스트", ({ encode }) => {
      const text = "date,merchant,amount\n2026-09-01,OVERSEAS SHOP,4500\n";
      expect(decodeCsvBuffer(encode(text).buffer)).toBe(text);
    });

    it.each(encodings)("$name: 헤더와 내역 한 줄뿐인 가장 짧은 명세서", async ({ encode }) => {
      const bytes = encode("상호,금액\nA,1");
      const items = [{ merchant: "A", amount: 1, category: "etc" }];
      expect(await parseCsvFile(csvFile(bytes), [])).toEqual(items);
      expect(await parseExcelFile(xlsFile(bytes), [])).toEqual(items);
    });
  });

  describe.each([
    { name: "UTF-16LE", littleEndian: true },
    { name: "UTF-16BE", littleEndian: false },
  ])("BOM 없는 $name", ({ littleEndian }) => {
    it("HTML Table과 XML Spreadsheet 2003 형식의 .xls도 읽는다", async () => {
      const html =
        "<table><tr><th>가맹점명</th><th>이용금액</th></tr><tr><td>이마트</td><td>9000</td></tr></table>";
      const xml =
        '<?xml version="1.0" encoding="UTF-16"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet><Table>' +
        "<Row><Cell><Data>가맹점명</Data></Cell><Cell><Data>이용금액</Data></Cell></Row>" +
        "<Row><Cell><Data>이마트</Data></Cell><Cell><Data>9000</Data></Cell></Row></Table></Worksheet></Workbook>";
      const rows = [
        ["가맹점명", "이용금액"],
        ["이마트", "9000"],
      ];
      expect(await parseExcelBufferToRows(encodeUtf16(html, littleEndian).buffer)).toEqual(rows);
      expect(await parseExcelBufferToRows(encodeUtf16(xml, littleEndian).buffer)).toEqual(rows);
    });

    it("하위 바이트가 0x00인 한글(가·관·대)과 기호·한자·이모지가 섞여도 읽는다", () => {
      const text =
        "가맹점명,이용금액\n가가가관관대대,▲1000\n㈜가나상사,￦2000\n中華樓,3000\n커피☕🍰,4000\n";
      expect(decodeCsvBuffer(encodeUtf16(text, littleEndian).buffer)).toBe(text);
    });

    it("홀수 바이트로 잘린 파일은 UTF-16으로 추정하지 않고 에러로 안내한다", async () => {
      const bytes = encodeUtf16(HANGUL_STATEMENT, littleEndian).slice(0, -1);
      await expect(parseCsvFile(csvFile(bytes), [])).rejects.toThrow("컬럼 헤더를 찾을 수 없습니다");
      await expect(parseExcelFile(xlsFile(bytes), [])).rejects.toThrow("손상되었거나 지원하지 않는 형식");
    });
  });

  describe("UTF-16으로 오인하지 않고 기존 경로를 유지한다", () => {
    it.each([
      { name: "UTF-8", label: "utf-8", encode: encodeUtf8 },
      { name: "EUC-KR", label: "euc-kr", encode: encodeEucKr },
    ])("$name 명세서에 NUL이 섞이거나 채워져 있어도 UTF-16으로 읽지 않는다", ({ label, encode }) => {
      const decoder = new TextDecoder(label);
      for (const text of [HANGUL_STATEMENT, ASCII_HEAVY_STATEMENT, "가맹점명,이용금액\n이마트,10000"]) {
        for (let padding = 0; padding <= 5; padding++) {
          const trailing = concatBytes(encode(text), new Array<number>(padding).fill(0));
          expect(decodeCsvBuffer(trailing.buffer)).toBe(decoder.decode(trailing));

          // 고정 길이 필드를 NUL로 채워 내보낸 경우
          const padded = encode(text.replaceAll(",", `${"\0".repeat(padding)},`));
          expect(decodeCsvBuffer(padded.buffer)).toBe(decoder.decode(padded));
        }
      }
    });

    it("명세서가 될 수 없을 만큼 짧은 파일은 기존처럼 UTF-8로 읽는다", () => {
      expect(decodeCsvBuffer(new Uint8Array([0x41]).buffer)).toBe("A");
      expect(decodeCsvBuffer(new Uint8Array([0x41, 0x00]).buffer)).toBe("A\0");
      expect(decodeCsvBuffer(encodeUtf8("A,1").buffer)).toBe("A,1");
    });

    it.each([
      { name: "UTF-8", encode: encodeUtf8 },
      { name: "EUC-KR", encode: encodeEucKr },
    ])("홀수 바이트의 $name 파일을 그대로 읽는다", ({ encode }) => {
      const base = "가맹점명,이용금액\n이마트,1000";
      const text = encode(base).length % 2 === 1 ? base : `${base}0`;
      expect(encode(text).length % 2).toBe(1);
      expect(decodeCsvBuffer(encode(text).buffer)).toBe(text);
    });

    it("빈 파일은 빈 문자열로 읽고 내역이 없다고 안내한다", async () => {
      const empty = new Uint8Array(0);
      expect(decodeCsvBuffer(empty.buffer)).toBe("");
      await expect(parseCsvFile(csvFile(empty), [])).rejects.toThrow("유효한 결제 내역을 찾을 수 없습니다");
      await expect(parseExcelFile(xlsFile(empty), [])).rejects.toThrow("유효한 결제 내역을 찾을 수 없습니다");
    });
  });

  describe("바이너리는 계속 손상/미지원으로 안내한다", () => {
    /** 시드가 고정된 의사 난수 바이트 (LCG) */
    const pseudoRandomBytes = (length: number, seed: number) => {
      let state = seed;
      return Array.from({ length }, () => {
        state = (Math.imul(state, 1103515245) + 12345) >>> 0;
        return (state >>> 16) & 0xff;
      });
    };

    const binaries: { name: string; bytes: Bytes }[] = [
      {
        name: "PDF",
        bytes: concatBytes(
          encodeUtf8("%PDF-1.7\n%"),
          [0xe2, 0xe3, 0xcf, 0xd3],
          encodeUtf8("\n1 0 obj\n<</Filter/FlateDecode/Length 600>>\nstream\n"),
          pseudoRandomBytes(600, 1),
          encodeUtf8("\nendstream\nendobj\n")
        ),
      },
      {
        name: "PNG",
        bytes: concatBytes(
          [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d],
          encodeUtf8("IHDR"),
          [0, 0, 1, 0, 0, 0, 1, 0, 8, 6, 0, 0, 0],
          pseudoRandomBytes(600, 2)
        ),
      },
      { name: "전부 0x00", bytes: new Uint8Array(512) },
      {
        name: "작은 값의 16비트 정수 배열(LE)",
        bytes: new Uint8Array(Array.from({ length: 1024 }, (_, i) => (i % 2 === 0 ? (i / 2) % 128 : 0))),
      },
      {
        name: "작은 값의 16비트 정수 배열(BE)",
        bytes: new Uint8Array(Array.from({ length: 1024 }, (_, i) => (i % 2 === 1 ? ((i - 1) / 2) % 128 : 0))),
      },
    ];

    it.each(binaries)("$name", async ({ bytes }) => {
      await expect(parseExcelFile(xlsFile(bytes), [])).rejects.toThrow("손상되었거나 지원하지 않는 형식");
      await expect(parseCsvFile(csvFile(bytes), [])).rejects.toThrow("컬럼 헤더를 찾을 수 없습니다");
    });

    it("임의 바이너리 200종", async () => {
      for (let seed = 1; seed <= 200; seed++) {
        const bytes = new Uint8Array(pseudoRandomBytes(64 + seed * 2, seed * 7919));
        await expect(parseExcelFile(xlsFile(bytes), [])).rejects.toThrow("손상되었거나 지원하지 않는 형식");
      }
    });

    it("OLE2는 안에 UTF-16 문자열이 있어도 암호/구형 .xls 안내를 유지한다", async () => {
      const bytes = concatBytes(
        [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1],
        encodeUtf16(HANGUL_STATEMENT, true)
      );
      await expect(parseExcelFile(xlsFile(bytes), [])).rejects.toThrow("암호로 보호된 .xlsx");
    });
  });

  describe("탭으로 구분된 텍스트는 잘못된 금액을 만들지 않고 헤더 에러로 안내한다", () => {
    // 쉼표가 없어 한 줄이 한 칸이 되므로, 막지 않으면 날짜의 연도(2026)가 금액으로 들어간다
    const text = "이용일자\t가맹점명\t이용금액\n2026-09-01\t스타벅스\t4500";

    it.each([
      { name: "UTF-8", bytes: encodeUtf8(text) },
      { name: "UTF-16LE BOM", bytes: encodeUtf16(BOM + text, true) },
      { name: "UTF-16LE (BOM 없음)", bytes: encodeUtf16(text, true) },
      { name: "UTF-16BE (BOM 없음)", bytes: encodeUtf16(text, false) },
    ])("$name", async ({ bytes }) => {
      await expect(parseCsvFile(csvFile(bytes), [])).rejects.toThrow("컬럼 헤더를 찾을 수 없습니다");
      await expect(parseExcelFile(xlsFile(bytes), [])).rejects.toThrow("컬럼 헤더를 찾을 수 없습니다");
    });
  });
});
