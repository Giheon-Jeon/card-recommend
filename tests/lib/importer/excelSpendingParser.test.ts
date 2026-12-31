import { describe, it, expect } from "vitest";
import { deflateRawSync } from "node:zlib";
import {
  columnNameToIndex,
  extractColName,
  decodeXmlEntities,
  parseXmlSpreadsheet2003,
  parseHtmlTableXls,
  parseSharedStringsXml,
  parseSheetXml,
  detectExcelHeaderMapping,
  processExcelRows,
  parseExcelFile,
  parseExcelBufferToRows,
  MAX_DECOMPRESSED_TOTAL_BYTES,
} from "@/lib/importer/excelSpendingParser";
import { MAX_EXCEL_FILE_SIZE, validateExcelFile } from "@/lib/importer/statementFileValidation";
import type { CustomMerchantRule } from "@/lib/importer/merchantRules";

/** 테스트용 최소 PKZIP(.xlsx 컨테이너) 바이트를 수동으로 조립합니다. */
function u16(n: number): Uint8Array {
  const b = new Uint8Array(2);
  new DataView(b.buffer).setUint16(0, n, true);
  return b;
}
function u32(n: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, true);
  return b;
}
function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const result = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    result.set(c, off);
    off += c.length;
  }
  return result;
}

interface ZipEntryInput {
  name: string;
  content: string;
  method?: 0 | 8;
}

function buildZipLocalEntries(entries: ZipEntryInput[]): { local: Uint8Array; central: Uint8Array; offsets: number[] } {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  const offsets: number[] = [];
  let offset = 0;

  for (const entry of entries) {
    const method = entry.method ?? 0;
    const rawData = encoder.encode(entry.content);
    const data = method === 8 ? new Uint8Array(deflateRawSync(Buffer.from(rawData))) : rawData;
    const nameBytes = encoder.encode(entry.name);

    const localHeader = concatBytes([
      u32(0x04034b50),
      u16(20),
      u16(0),
      u16(method),
      u16(0),
      u16(0),
      u32(0),
      u32(data.length),
      u32(rawData.length),
      u16(nameBytes.length),
      u16(0),
    ]);
    const localEntry = concatBytes([localHeader, nameBytes, data]);
    offsets.push(offset);
    localParts.push(localEntry);

    const centralHeader = concatBytes([
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(0),
      u16(method),
      u16(0),
      u16(0),
      u32(0),
      u32(data.length),
      u32(rawData.length),
      u16(nameBytes.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
    ]);
    centralParts.push(concatBytes([centralHeader, nameBytes]));

    offset += localEntry.length;
  }

  return { local: concatBytes(localParts), central: concatBytes(centralParts), offsets };
}

/** 정상 PKZIP(EOCD 포함) 바이너리를 생성합니다. */
function buildZip(entries: ZipEntryInput[]): ArrayBuffer {
  const { local, central } = buildZipLocalEntries(entries);
  const eocd = concatBytes([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(entries.length),
    u16(entries.length),
    u32(central.length),
    u32(local.length),
    u16(0),
  ]);
  const full = concatBytes([local, central, eocd]);
  return full.buffer.slice(full.byteOffset, full.byteOffset + full.byteLength) as ArrayBuffer;
}

/** EOCD/중앙 디렉터리가 없는 손상된(단순 로컬 헤더만 존재하는) PKZIP 스트림을 생성합니다. */
function buildTruncatedZip(entries: ZipEntryInput[]): ArrayBuffer {
  const { local } = buildZipLocalEntries(entries);
  return local.buffer.slice(local.byteOffset, local.byteOffset + local.byteLength) as ArrayBuffer;
}

const SAMPLE_SHARED_STRINGS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <si><t>가맹점명</t></si>
  <si><t>이용금액</t></si>
  <si><t>스타벅스 역삼점</t></si>
</sst>`;

const SAMPLE_SHEET_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="s"><v>0</v></c>
      <c r="B1" t="s"><v>1</v></c>
    </row>
    <row r="2">
      <c r="A2" t="s"><v>2</v></c>
      <c r="B2"><v>5500</v></c>
    </row>
  </sheetData>
</worksheet>`;

describe("excelSpendingParser", () => {
  describe("validateExcelFile", () => {
    it("정상 .xlsx 및 .xls 파일은 유효성 검사를 통과해야 한다", () => {
      const xlsxFile = new File(["dummy"], "statement.xlsx", {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const xlsFile = new File(["dummy"], "statement.xls", {
        type: "application/vnd.ms-excel",
      });

      expect(validateExcelFile(xlsxFile).isValid).toBe(true);
      expect(validateExcelFile(xlsFile).isValid).toBe(true);
    });

    it("10MB를 초과하는 대용량 엑셀 파일은 에러를 반환해야 한다", () => {
      const largeFile = new File(["dummy"], "big.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      Object.defineProperty(largeFile, "size", { value: MAX_EXCEL_FILE_SIZE + 1024 });

      const result = validateExcelFile(largeFile);
      expect(result.isValid).toBe(false);
      expect(result.error).toContain("10MB 이하");
    });

    it("엑셀이 아닌 파일 확장자는 거부해야 한다", () => {
      const pdfFile = new File(["dummy"], "statement.pdf", { type: "application/pdf" });
      const result = validateExcelFile(pdfFile);
      expect(result.isValid).toBe(false);
      expect(result.error).toContain("올바른 엑셀 형식");
    });

    it("점이 없는 파일명(예: 'xls')은 확장자가 아니므로 MIME이 허용되지 않으면 거부해야 한다", () => {
      const file = new File(["dummy"], "xls", { type: "application/octet-stream" });
      const result = validateExcelFile(file);
      expect(result.isValid).toBe(false);
    });

    it("대문자 확장자(.XLSX)는 소문자로 정규화되어 통과해야 한다", () => {
      const file = new File(["dummy"], "STATEMENT.XLSX", { type: "" });
      expect(validateExcelFile(file).isValid).toBe(true);
    });
  });

  describe("유틸리티 함수", () => {
    it("columnNameToIndex는 엑셀 열 문자를 0-based 인덱스로 정확히 변환해야 한다", () => {
      expect(columnNameToIndex("A")).toBe(0);
      expect(columnNameToIndex("B")).toBe(1);
      expect(columnNameToIndex("Z")).toBe(25);
      expect(columnNameToIndex("AA")).toBe(26);
      expect(columnNameToIndex("AB")).toBe(27);
    });

    it("extractColName은 셀 좌표에서 열 문자를 추출해야 한다", () => {
      expect(extractColName("A1")).toBe("A");
      expect(extractColName("BC105")).toBe("BC");
      expect(extractColName("invalid")).toBe("invalid");
    });

    it("decodeXmlEntities는 특수문자 및 엔티티를 정상 디코딩해야 한다", () => {
      expect(decodeXmlEntities("스타벅스 &amp; 커피")).toBe("스타벅스 & 커피");
      expect(decodeXmlEntities("&lt;식당&gt;")).toBe("<식당>");
      expect(decodeXmlEntities("&quot;파리바게뜨&quot;")).toBe('"파리바게뜨"');
      expect(decodeXmlEntities("GS25&#39;s")).toBe("GS25's");
      expect(decodeXmlEntities("이마트&nbsp;역삼점")).toBe("이마트 역삼점");
    });
  });

  describe("XML Spreadsheet 2003 파싱 (parseXmlSpreadsheet2003)", () => {
    it("국민카드/현대카드 스타일의 XML 스프레드시트 2003 포맷을 행 배열로 파싱해야 한다", () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="Sheet1">
    <Table>
      <Row>
        <Cell><Data ss:Type="String">고객명: 홍길동</Data></Cell>
      </Row>
      <Row>
        <Cell><Data ss:Type="String">이용일자</Data></Cell>
        <Cell><Data ss:Type="String">가맹점명</Data></Cell>
        <Cell><Data ss:Type="String">이용금액(원)</Data></Cell>
        <Cell><Data ss:Type="String">승인상태</Data></Cell>
      </Row>
      <Row>
        <Cell><Data ss:Type="String">2026-08-01</Data></Cell>
        <Cell><Data ss:Type="String">스타벅스 강남점</Data></Cell>
        <Cell><Data ss:Type="Number">5500</Data></Cell>
        <Cell><Data ss:Type="String">정상</Data></Cell>
      </Row>
      <Row>
        <Cell><Data ss:Type="String">2026-08-02</Data></Cell>
        <Cell><Data ss:Type="String">스타벅스 강남점</Data></Cell>
        <Cell><Data ss:Type="Number">5500</Data></Cell>
        <Cell><Data ss:Type="String">승인취소</Data></Cell>
      </Row>
    </Table>
  </Worksheet>
</Workbook>`;

      const rows = parseXmlSpreadsheet2003(xml);
      expect(rows.length).toBe(4);
      expect(rows[1]).toEqual(["이용일자", "가맹점명", "이용금액(원)", "승인상태"]);
      expect(rows[2]).toEqual(["2026-08-01", "스타벅스 강남점", "5500", "정상"]);

      const items = processExcelRows(rows);
      expect(items.length).toBe(2);
      expect(items[0]).toEqual({
        merchant: "스타벅스 강남점",
        amount: 5500,
        category: "cafe",
      });
      // 취소 건은 음수로 변환
      expect(items[1]).toEqual({
        merchant: "스타벅스 강남점",
        amount: -5500,
        category: "cafe",
      });
    });
  });

  describe("HTML Table 포맷 .xls 파싱 (parseHtmlTableXls)", () => {
    it("신한카드/삼성카드 등 웹 다운로드 HTML table 포맷을 행 배열로 파싱해야 한다", () => {
      const html = `
      <html>
        <body>
          <table>
            <tr><th colspan="4">신한카드 월별 이용명세서</th></tr>
            <tr>
              <th>이용일시</th>
              <th>가맹점명(사용처)</th>
              <th>승인금액</th>
              <th>가맹점업종</th>
            </tr>
            <tr>
              <td>2026.08.10 12:30</td>
              <td>배달의민족</td>
              <td>24,000</td>
              <td>일반음식</td>
            </tr>
            <tr>
              <td>2026.08.11 08:45</td>
              <td>GS25 강남역점</td>
              <td>4,500</td>
              <td>편의점</td>
            </tr>
            <tr>
              <td colspan="2">합계</td>
              <td>28,500</td>
              <td></td>
            </tr>
          </table>
        </body>
      </html>`;

      const rows = parseHtmlTableXls(html);
      expect(rows.length).toBe(5);

      const items = processExcelRows(rows);
      expect(items.length).toBe(2);
      expect(items[0]).toEqual({
        merchant: "배달의민족",
        amount: 24000,
        category: "dining",
      });
      expect(items[1]).toEqual({
        merchant: "GS25 강남역점",
        amount: 4500,
        category: "convenience",
      });
    });
  });

  describe("OpenXML Sheet 및 SharedStrings 파싱", () => {
    it("sharedStrings.xml과 sheet1.xml 구조를 행으로 결합해야 한다", () => {
      const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <si><t>가맹점명</t></si>
  <si><t>이용금액</t></si>
  <si><t>카카오T택시</t></si>
  <si><t>이마트 역삼점</t></si>
</sst>`;

      const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="s"><v>0</v></c>
      <c r="B1" t="s"><v>1</v></c>
    </row>
    <row r="2">
      <c r="A2" t="s"><v>2</v></c>
      <c r="B2"><v>12800</v></c>
    </row>
    <row r="3">
      <c r="A3" t="s"><v>3</v></c>
      <c r="B3"><v>45000</v></c>
    </row>
  </sheetData>
</worksheet>`;

      const sharedStrings = parseSharedStringsXml(sharedStringsXml);
      expect(sharedStrings).toEqual(["가맹점명", "이용금액", "카카오T택시", "이마트 역삼점"]);

      const rows = parseSheetXml(sheetXml, sharedStrings);
      expect(rows.length).toBe(3);
      expect(rows[0]).toEqual(["가맹점명", "이용금액"]);
      expect(rows[1]).toEqual(["카카오T택시", "12800"]);
      expect(rows[2]).toEqual(["이마트 역삼점", "45000"]);

      const items = processExcelRows(rows);
      expect(items.length).toBe(2);
      expect(items[0]).toEqual({ merchant: "카카오T택시", amount: 12800, category: "transport" });
      expect(items[1]).toEqual({ merchant: "이마트 역삼점", amount: 45000, category: "mart" });
    });
  });

  describe("detectExcelHeaderMapping 및 parseExcelBufferToRows", () => {
    it("detectExcelHeaderMapping은 다양한 명세서 헤더 인덱스를 정확히 감지해야 한다", () => {
      const rows = [
        ["고객명: 홍길동"],
        ["카드구분: 개인 신용"],
        ["이용일시", "가맹점명", "이용금액", "상태", "업종"],
      ];
      const mapping = detectExcelHeaderMapping(rows);
      expect(mapping).not.toBeNull();
      expect(mapping?.headerIndex).toBe(2);
      expect(mapping?.merchantCol).toBe(1);
      expect(mapping?.amountCol).toBe(2);
      expect(mapping?.statusCol).toBe(3);
      expect(mapping?.categoryCol).toBe(4);
    });

    it("parseExcelBufferToRows는 텍스트/HTML 버퍼를 2차원 행으로 역직렬화해야 한다", async () => {
      const htmlText = "<table><tr><th>가맹점명</th><th>이용금액</th></tr><tr><td>테스트마트</td><td>15000</td></tr></table>";
      const encoder = new TextEncoder();
      const buffer = encoder.encode(htmlText).buffer;
      const rows = await parseExcelBufferToRows(buffer);
      expect(rows.length).toBe(2);
      expect(rows[1]).toEqual(["테스트마트", "15000"]);
    });
  });

  describe("주요 8개 카드사 양식 헤더 자동 감지 및 변환", () => {
    it("1. 신한카드 (이용일자, 가맹점명, 이용금액(원), 승인상태)", () => {
      const rows = [
        ["조회기간 : 2026-08-01 ~ 2026-08-31", "", "", ""],
        ["이용일자", "가맹점명", "이용금액(원)", "승인상태"],
        ["2026.08.05", "쿠팡 결제", "34,900", "승인"],
      ];
      const items = processExcelRows(rows);
      expect(items).toHaveLength(1);
      expect(items[0]).toEqual({ merchant: "쿠팡 결제", amount: 34900, category: "onlineShopping" });
    });

    it("2. 현대카드 (거래일자, 이용가맹점, 청구금액, 상태)", () => {
      const rows = [
        ["거래일자", "이용가맹점", "청구금액", "상태"],
        ["2026/08/12", "CGV 영화관", "15,000", "정상"],
      ];
      const items = processExcelRows(rows);
      expect(items).toHaveLength(1);
      expect(items[0]).toEqual({ merchant: "CGV 영화관", amount: 15000, category: "culture" });
    });

    it("3. 삼성카드 (승인일시, 가맹점, 결제금액, 업종)", () => {
      const rows = [
        ["카드번호: 1234-****-****", "", "", ""],
        ["승인일시", "가맹점", "결제금액", "업종"],
        ["2026-08-15 13:00", "GS칼텍스 주유소", "50,000", "주유소"],
      ];
      const items = processExcelRows(rows);
      expect(items).toHaveLength(1);
      expect(items[0]).toEqual({ merchant: "GS칼텍스 주유소", amount: 50000, category: "gas" });
    });

    it("4. KB국민카드 (이용일시, 이용처, 이용금액, 이용구분)", () => {
      const rows = [
        ["이용일시", "이용처", "이용금액", "이용구분"],
        ["2026.08.18", "투썸플레이스", "12,000", "매출"],
      ];
      const items = processExcelRows(rows);
      expect(items).toHaveLength(1);
      expect(items[0]).toEqual({ merchant: "투썸플레이스", amount: 12000, category: "cafe" });
    });

    it("5. 롯데카드 (매출일자, 상호명, 매출금액, 처리상태)", () => {
      const rows = [
        ["매출일자", "상호명", "매출금액", "처리상태"],
        ["2026-08-20", "올리브영 명동점", "28,000", "정상매출"],
      ];
      const items = processExcelRows(rows);
      expect(items).toHaveLength(1);
      expect(items[0]).toEqual({ merchant: "올리브영 명동점", amount: 28000, category: "etc" });
    });

    it("6. 우리카드 (거래일시, 가맹점(사용처), 승인금액(원), 구분)", () => {
      const rows = [
        ["거래일시", "가맹점(사용처)", "승인금액(원)", "구분"],
        ["2026.08.22", "지하철 대중교통", "55,000", "정상"],
      ];
      const items = processExcelRows(rows);
      expect(items).toHaveLength(1);
      expect(items[0]).toEqual({ merchant: "지하철 대중교통", amount: 55000, category: "transport" });
    });

    it("7. 하나카드 (이용일자, 가맹점정보, 국내이용금액, 매입상태)", () => {
      const rows = [
        ["이용일자", "가맹점정보", "국내이용금액", "매입상태"],
        ["2026-08-23", "SKT 통신요금", "65,000", "매입완료"],
      ];
      const items = processExcelRows(rows);
      expect(items).toHaveLength(1);
      expect(items[0]).toEqual({ merchant: "SKT 통신요금", amount: 65000, category: "mobile" });
    });

    it("8. NH농협카드 (승인일자, 매입가맹점, 원금액, 취소구분)", () => {
      const rows = [
        ["승인일자", "매입가맹점", "원금액", "취소구분"],
        ["2026-08-24", "농협하나로마트", "82,000", "정상"],
      ];
      const items = processExcelRows(rows);
      expect(items).toHaveLength(1);
      expect(items[0]).toEqual({ merchant: "농협하나로마트", amount: 82000, category: "mart" });
    });
  });

  describe("커스텀 가맹점 룰 연동", () => {
    it("사용자 지정 커스텀 룰이 기본 키워드 사전보다 최우선 적용되어야 한다", () => {
      const rows = [
        ["가맹점명", "이용금액"],
        ["스타벅스 강남점", "10000"],
      ];
      const customRules: CustomMerchantRule[] = [
        {
          id: "rule-1",
          keyword: "스타벅스",
          category: "dining",
          priority: 1,
          createdAt: Date.now(),
        },
      ];

      const items = processExcelRows(rows, customRules);
      expect(items[0].category).toBe("dining"); // 원래 cafe이나 커스텀 룰에 의해 dining으로 분류
    });
  });

  describe("에러 처리", () => {
    it("헤더 행을 찾을 수 없는 경우 명확한 에러를 발생시켜야 한다", () => {
      const rows = [
        ["메모", "비고"],
        ["내용1", "내용2"],
      ];
      expect(() => processExcelRows(rows)).toThrow("컬럼 헤더를 찾을 수 없습니다");
    });

    it("빈 행 데이터인 경우 빈 배열을 반환해야 한다", () => {
      expect(processExcelRows([])).toEqual([]);
    });

    it("유효한 결제 건수가 0건인 파일은 에러를 발생시켜야 한다", async () => {
      const emptyHtml = `<html><body><table><tr><th>가맹점명</th><th>이용금액</th></tr></table></body></html>`;
      const file = new File([emptyHtml], "empty.xls", { type: "application/vnd.ms-excel" });
      await expect(parseExcelFile(file)).rejects.toThrow("유효한 결제 내역을 찾을 수 없습니다");
    });
  });

  describe("손상/미지원 바이너리(.xls/.xlsx) 처리 - 혼동되는 헤더 에러 대신 원인 안내", () => {
    it("OLE2 시그니처(진짜 구형 .xls 또는 암호 걸린 .xlsx)는 두 가능성과 해결 방법을 함께 안내하는 에러를 던진다", async () => {
      const bytes = new Uint8Array(200);
      bytes.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
      for (let i = 8; i < bytes.length; i++) bytes[i] = (i * 37) % 256;

      await expect(parseExcelBufferToRows(bytes.buffer as ArrayBuffer)).rejects.toThrow(
        "암호로 보호된 .xlsx"
      );
      await expect(parseExcelBufferToRows(bytes.buffer as ArrayBuffer)).rejects.toThrow(
        "Excel 97-2003(.xls)"
      );
      await expect(parseExcelBufferToRows(bytes.buffer as ArrayBuffer)).rejects.not.toThrow(
        "컬럼 헤더를 찾을 수 없습니다"
      );

      const file = new File([bytes], "statement.xls", { type: "application/vnd.ms-excel" });
      await expect(parseExcelFile(file)).rejects.not.toThrow("컬럼 헤더를 찾을 수 없습니다");
    });

    it("PDF 바이너리가 확장자만 .xls로 업로드되어도 혼동되는 헤더 에러 대신 손상/미지원 에러를 던진다", async () => {
      const bytes = new Uint8Array(300);
      const pdfHeader = new TextEncoder().encode("%PDF-1.4\n");
      bytes.set(pdfHeader);
      for (let i = pdfHeader.length; i < bytes.length; i++) bytes[i] = (i * 13) % 256;

      await expect(parseExcelBufferToRows(bytes.buffer as ArrayBuffer)).rejects.toThrow(
        "손상되었거나 지원하지 않는 형식"
      );
    });

    it("PNG 이미지 바이너리가 확장자만 .xlsx로 업로드되어도 혼동되는 헤더 에러 대신 손상/미지원 에러를 던진다", async () => {
      const bytes = new Uint8Array(300);
      bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      for (let i = 8; i < bytes.length; i++) bytes[i] = (i * 53) % 256;

      await expect(parseExcelBufferToRows(bytes.buffer as ArrayBuffer)).rejects.toThrow(
        "손상되었거나 지원하지 않는 형식"
      );
    });

    it("알려진 시그니처가 전혀 없는 순수 랜덤 바이너리도 손상/미지원 에러를 던진다", async () => {
      const bytes = new Uint8Array(500);
      for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 97 + 7) % 256;

      await expect(parseExcelBufferToRows(bytes.buffer as ArrayBuffer)).rejects.toThrow(
        "손상되었거나 지원하지 않는 형식"
      );
    });

    it("중간에 잘린(truncated) .xlsx(PKZIP 헤더만 있고 워크시트가 없음)는 여전히 시트를 찾지 못했다는 에러를 던진다", async () => {
      // PKZIP 로컬 헤더 시그니처만 있고 나머지 구조가 없는 경우 (parseXlsxZipBuffer 분기, 이전 작업에서 이미 수정됨)
      const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x01, 0x02]);
      await expect(parseExcelBufferToRows(bytes.buffer as ArrayBuffer)).rejects.toThrow(
        "시트 데이터를 찾을 수 없습니다"
      );
    });

    it("[회귀 고정] 정상 EUC-KR 텍스트 명세서(확장자만 .xls)는 여전히 올바르게 읽힌다", async () => {
      // "가맹점명,이용금액\n스타벅스,5000"의 EUC-KR 바이트
      const euckrBytes = new Uint8Array([
        0xb0, 0xa1, 0xb8, 0xcd, 0xc1, 0xa1, 0xb8, 0xed, 0x2c, // 가맹점명,
        0xc0, 0xcc, 0xbf, 0xeb, 0xb1, 0xdd, 0xbe, 0xd7, 0x0a, // 이용금액\n
        0xbd, 0xba, 0xc5, 0xb8, 0xb9, 0xf7, 0xbd, 0xba, 0x2c, 0x35, 0x30, 0x30, 0x30, // 스타벅스,5000
      ]);
      const rows = await parseExcelBufferToRows(euckrBytes.buffer as ArrayBuffer);
      expect(rows).toEqual([
        ["가맹점명", "이용금액"],
        ["스타벅스", "5000"],
      ]);
    });

    it("[회귀 고정] 정상 UTF-16LE 텍스트 명세서(확장자만 .xls)는 여전히 올바르게 읽힌다", async () => {
      const text = "가맹점명,이용금액\n이마트,10000";
      const buf = new ArrayBuffer(2 + text.length * 2);
      const view = new DataView(buf);
      view.setUint8(0, 0xff);
      view.setUint8(1, 0xfe);
      for (let i = 0; i < text.length; i++) {
        view.setUint16(2 + i * 2, text.charCodeAt(i), true);
      }

      const rows = await parseExcelBufferToRows(buf);
      expect(rows).toEqual([
        ["가맹점명", "이용금액"],
        ["이마트", "10000"],
      ]);
    });

    it("[회귀 고정] 정상 HTML Table .xls와 XML Spreadsheet 2003 명세서는 여전히 올바르게 읽힌다", async () => {
      const htmlBuffer = new TextEncoder().encode(
        "<table><tr><th>가맹점명</th><th>이용금액</th></tr><tr><td>이마트</td><td>9000</td></tr></table>"
      ).buffer as ArrayBuffer;
      const htmlRows = await parseExcelBufferToRows(htmlBuffer);
      expect(htmlRows).toEqual([
        ["가맹점명", "이용금액"],
        ["이마트", "9000"],
      ]);

      const xmlBuffer = new TextEncoder().encode(
        '<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet><Table>' +
          "<Row><Cell><Data>가맹점명</Data></Cell><Cell><Data>이용금액</Data></Cell></Row>" +
          "<Row><Cell><Data>이마트</Data></Cell><Cell><Data>9000</Data></Cell></Row>" +
          "</Table></Worksheet></Workbook>"
      ).buffer as ArrayBuffer;
      const xmlRows = await parseExcelBufferToRows(xmlBuffer);
      expect(xmlRows).toEqual([
        ["가맹점명", "이용금액"],
        ["이마트", "9000"],
      ]);
    });
  });

  describe("parseExcelFile 파일 파싱 통합", () => {
    it("HTML table 기반 .xls File 객체를 성공적으로 파싱해야 한다", async () => {
      const htmlContent = `
        <table>
          <tr><th>가맹점명</th><th>이용금액</th></tr>
          <tr><td>배달의민족</td><td>24,000</td></tr>
          <tr><td>스타벅스</td><td>-5,000</td></tr>
        </table>
      `;
      const file = new File([htmlContent], "card_statement.xls", {
        type: "application/vnd.ms-excel",
      });

      const items = await parseExcelFile(file);
      expect(items).toHaveLength(2);
      expect(items[0]).toEqual({ merchant: "배달의민족", amount: 24000, category: "dining" });
      expect(items[1]).toEqual({ merchant: "스타벅스", amount: -5000, category: "cafe" });
    });
  });

  describe("실제 PKZIP(.xlsx) 컨테이너 파싱", () => {
    it("비압축(method 0) sheet1.xml + sharedStrings.xml 구조의 진짜 .xlsx 바이너리를 끝까지 파싱해야 한다", async () => {
      const buffer = buildZip([
        { name: "xl/sharedStrings.xml", content: SAMPLE_SHARED_STRINGS_XML, method: 0 },
        { name: "xl/worksheets/sheet1.xml", content: SAMPLE_SHEET_XML, method: 0 },
      ]);

      const rows = await parseExcelBufferToRows(buffer);
      expect(rows).toEqual([
        ["가맹점명", "이용금액"],
        ["스타벅스 역삼점", "5500"],
      ]);

      const items = processExcelRows(rows);
      expect(items).toEqual([{ merchant: "스타벅스 역삼점", amount: 5500, category: "cafe" }]);

      const file = new File([buffer], "statement.xlsx", {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const parsed = await parseExcelFile(file);
      expect(parsed).toEqual(items);
    });

    it("deflate(method 8) 압축 엔트리를 포함한 .xlsx도 압축 해제 후 정상 파싱해야 한다", async () => {
      const buffer = buildZip([
        { name: "xl/sharedStrings.xml", content: SAMPLE_SHARED_STRINGS_XML, method: 8 },
        { name: "xl/worksheets/sheet1.xml", content: SAMPLE_SHEET_XML, method: 8 },
      ]);

      const rows = await parseExcelBufferToRows(buffer);
      expect(rows[0]).toEqual(["가맹점명", "이용금액"]);
      expect(rows[1]).toEqual(["스타벅스 역삼점", "5500"]);
    });

    it("sheet1.xml이 없고 다른 번호의 워크시트만 있는 경우 해당 시트로 폴백해야 한다", async () => {
      const buffer = buildZip([
        { name: "xl/worksheets/sheet2.xml", content: SAMPLE_SHEET_XML, method: 0 },
      ]);

      const rows = await parseExcelBufferToRows(buffer);
      // sharedStrings가 없으므로 공유 문자열 셀은 빈 문자열로 처리되고, 모든 셀이 빈 문자열인 헤더 행은 제외된다
      expect(rows).toEqual([["", "5500"]]);
    });

    it("중앙 디렉터리/EOCD가 없는 손상된 PKZIP 스트림도 로컬 헤더만으로 끝까지 순회해야 한다", async () => {
      const buffer = buildTruncatedZip([
        { name: "xl/worksheets/sheet1.xml", content: SAMPLE_SHEET_XML, method: 0 },
      ]);

      const rows = await parseExcelBufferToRows(buffer);
      expect(rows).toEqual([["", "5500"]]);
    });

    it("압축 해제 후 크기가 적당히 큰 경우(상한 이내)에는 정상적으로 끝까지 압축 해제해야 한다", async () => {
      // 1MB 수준의 패딩을 덧붙여도 상한(100MB)에 한참 못 미치면 정상 처리되어야 한다
      const paddedSheetXml = `${SAMPLE_SHEET_XML}<!--${"x".repeat(1024 * 1024)}-->`;
      const buffer = buildZip([{ name: "xl/worksheets/sheet1.xml", content: paddedSheetXml, method: 8 }]);

      const rows = await parseExcelBufferToRows(buffer);
      expect(rows).toEqual([["", "5500"]]);
    });

    it("압축 해제 후 누적 크기가 상한(100MB)을 초과하면 명확한 한국어 에러로 즉시 중단해야 한다", async () => {
      // 반복 문자는 압축률이 매우 높아 적은 메모리로도 상한을 넘는 압축 해제 결과를 재현할 수 있다
      const hugeContent = "a".repeat(MAX_DECOMPRESSED_TOTAL_BYTES + 1024 * 1024);
      const buffer = buildZip([{ name: "xl/worksheets/sheet1.xml", content: hugeContent, method: 8 }]);

      await expect(parseExcelBufferToRows(buffer)).rejects.toThrow("허용 한도");
    }, 30000);

    it("워크시트가 없는 PKZIP(.xlsx)은 '컬럼 헤더를 찾을 수 없습니다' 대신 시트 데이터를 찾지 못했다는 에러를 던져야 한다", async () => {
      // sharedStrings.xml만 있고 워크시트 xml은 전혀 없는 손상/비정상 .xlsx 컨테이너
      const buffer = buildZip([
        { name: "xl/sharedStrings.xml", content: SAMPLE_SHARED_STRINGS_XML, method: 0 },
      ]);

      await expect(parseExcelBufferToRows(buffer)).rejects.toThrow("시트 데이터를 찾을 수 없습니다");

      const file = new File([buffer], "statement.xlsx", {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      await expect(parseExcelFile(file)).rejects.toThrow("시트 데이터를 찾을 수 없습니다");
    });
  });

  describe("parseSheetXml / parseXmlSpreadsheet2003 손상·빈 셀 경계 케이스", () => {
    it("열 참조(r 속성)가 없는 셀은 등장 순서로 열 인덱스를 추정해야 한다", () => {
      const xml = `<worksheet><sheetData><row><c t="inlineStr"><is><t>가맹점명</t></is></c><c t="inlineStr"><is><t>이용금액</t></is></c></row></sheetData></worksheet>`;
      // inlineStr 타입은 <is><t> 래퍼를 쓰지만 파서는 셀 본문에서 바로 <t>를 찾으므로 함께 매칭된다
      const rows = parseSheetXml(xml, []);
      expect(rows[0]).toEqual(["가맹점명", "이용금액"]);
    });

    it("공유 문자열 인덱스가 범위를 벗어나면 빈 문자열로 처리해야 한다", () => {
      const xml = `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>99</v></c></row></sheetData></worksheet>`;
      const rows = parseSheetXml(xml, ["가맹점명"]);
      expect(rows).toEqual([]); // 빈 셀만 있는 행은 결과에서 제외됨
    });

    it("<v> 태그가 없는 손상된 일반 셀은 빈 문자열로 처리하되 다른 값이 있는 행은 유지해야 한다", () => {
      const xml = `<worksheet><sheetData><row r="1"><c r="A1"></c><c r="B1"><v>12000</v></c></row></sheetData></worksheet>`;
      const rows = parseSheetXml(xml, []);
      expect(rows).toEqual([["", "12000"]]);
    });

    it("ss:Index 속성이 없는 Cell은 순차적으로 열이 채워져야 한다", () => {
      const xml = `<Workbook><Worksheet><Table>
        <Row><Cell><Data>가맹점명</Data></Cell><Cell><Data>이용금액</Data></Cell></Row>
        <Row><Cell><Data>이마트</Data></Cell><Cell><Data>9000</Data></Cell></Row>
      </Table></Worksheet></Workbook>`;
      const rows = parseXmlSpreadsheet2003(xml);
      expect(rows).toEqual([
        ["가맹점명", "이용금액"],
        ["이마트", "9000"],
      ]);
    });

    it("<Data> 태그가 없는 빈 Cell은 빈 문자열로 처리해야 한다", () => {
      const xml = `<Workbook><Worksheet><Table>
        <Row><Cell ss:Index="1"><Data>가맹점명</Data></Cell><Cell ss:Index="2"></Cell><Cell ss:Index="3"><Data>이용금액</Data></Cell></Row>
      </Table></Worksheet></Workbook>`;
      const rows = parseXmlSpreadsheet2003(xml);
      expect(rows).toEqual([["가맹점명", "", "이용금액"]]);
    });
  });

  describe("decodeXmlEntities 숫자/16진 엔티티", () => {
    it("10진수(&#NN;) 및 16진수(&#xHH;) 엔티티를 디코딩해야 한다", () => {
      expect(decodeXmlEntities("GS25&#44;점")).toBe("GS25,점");
      expect(decodeXmlEntities("CU&#x20;편의점")).toBe("CU 편의점");
    });
  });

  describe("extractColName 경계 케이스", () => {
    it("선두에 알파벳이 없는 좌표 문자열은 빈 문자열을 반환해야 한다", () => {
      expect(extractColName("123")).toBe("");
    });
  });

  describe("processExcelRows 손상/빈 셀 및 숫자 포맷 경계 케이스", () => {
    it("상태/업종 컬럼이 없는 헤더에서도 가맹점·금액만으로 정상 처리해야 한다", () => {
      const rows = [
        ["가맹점명", "이용금액"],
        ["이마트", "30,000"],
      ];
      const items = processExcelRows(rows);
      expect(items).toEqual([{ merchant: "이마트", amount: 30000, category: "mart" }]);
    });

    it("빈 행(길이 0)과 가맹점명이 빈 행은 건너뛰어야 한다", () => {
      const rows = [
        ["가맹점명", "이용금액"],
        [],
        ["", "10000"],
        ["쿠팡", "20000"],
      ];
      const items = processExcelRows(rows);
      expect(items).toEqual([{ merchant: "쿠팡", amount: 20000, category: "onlineShopping" }]);
    });

    it("합계/소계 등 요약 행은 가맹점명 패턴으로 제외해야 한다", () => {
      const rows = [
        ["가맹점명", "이용금액"],
        ["이마트", "10000"],
        ["합계", "10000"],
        ["소계금액", "10000"],
      ];
      const items = processExcelRows(rows);
      expect(items).toHaveLength(1);
      expect(items[0].merchant).toBe("이마트");
    });

    it("금액이 0원으로 파싱되는 행(숫자 변환 불가 포함)은 결과에서 제외해야 한다", () => {
      const rows = [
        ["가맹점명", "이용금액"],
        ["이마트", "0"],
        ["쿠팡", "-"],
        ["배달의민족", "15000"],
      ];
      const items = processExcelRows(rows);
      expect(items).toEqual([{ merchant: "배달의민족", amount: 15000, category: "dining" }]);
    });

    it("따옴표로 감싸진 가맹점명은 따옴표를 제거해야 한다", () => {
      const rows = [
        ["가맹점명", "이용금액"],
        ['"스타벅스 강남점"', "5000"],
      ];
      const items = processExcelRows(rows);
      expect(items[0].merchant).toBe("스타벅스 강남점");
    });
  });
});
