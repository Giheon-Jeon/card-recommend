import { describe, it, expect } from "vitest";
import { parseExcelBufferToRows } from "@/lib/importer/excelSpendingParser";

/**
 * [특성화 테스트] parseExcelBufferToRows (src/lib/importer/excelSpendingParser.ts:455-526)
 *
 * 목적: 리팩터링 보고서(1-B) 기준 "4가지 포맷(PKZIP/.xlsx, XML Spreadsheet 2003, HTML Table, CSV 폴백)
 * 분기"를 담당하는 함수. tests/lib/importer/excelSpendingParser.test.ts가 각 포맷의 정상 케이스를
 * 이미 폭넓게 다루므로, 여기서는 포맷 판별이 모호하거나 실패하는 "폴백으로 흘러가는" 경계만 추가한다.
 */

function textToBuffer(text: string): ArrayBuffer {
  return new TextEncoder().encode(text).buffer as ArrayBuffer;
}

describe("parseExcelBufferToRows 특성화 테스트 (포맷 판별 경계 케이스)", () => {
  it("완전히 빈 PKZIP(EOCD만 있는 22바이트, PK\\x05\\x06 시그니처)은 시트를 찾지 못했음을 알리는 에러를 던진다", () => {
    // PK 0x05 0x06은 "스팬 아카이브 없음/EOCD" 시그니처로, 코드의 PKZIP 판별 조건
    // (bytes[2]===0x03||0x05) && (bytes[3]===0x04||0x06)에 걸려 ZIP 경로로 들어간다.
    // 로컬 헤더(PK\x03\x04)가 없는 22바이트뿐이라 EOCD 순회 루프에서 엔트리를 하나도 못 찾고,
    // parseZipEntries가 빈 Map을 반환해 sheetContent를 못 찾는다.
    // [의도적 변경] 과거에는 이 경우 함수 하단의 CSV 폴백으로 떨어져 원본 바이너리를 그대로
    // 디코딩한 한 칸짜리 "행"을 반환했고, 이는 processExcelRows에서 "컬럼 헤더를 찾을 수
    // 없습니다"라는 오해 소지가 있는 에러로 이어졌다. PKZIP 시그니처가 있는데 시트를 찾지 못하면
    // 손상/미지원 파일임이 명확하므로, 이제는 그 사실을 알리는 에러를 즉시 던진다.
    const buf = new Uint8Array(22);
    new DataView(buf.buffer).setUint32(0, 0x06054b50, true);
    return expect(parseExcelBufferToRows(buf.buffer as ArrayBuffer)).rejects.toThrow(
      "시트 데이터를 찾을 수 없습니다"
    );
  });

  it("XML 선언(<?xml) 없이 <Workbook>으로 시작하는 XML Spreadsheet 2003은 trimmed.startsWith 분기를 타지 않고도 포맷으로 인식된다", async () => {
    const text =
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet><Table>' +
      "<Row><Cell><Data>가맹점명</Data></Cell><Cell><Data>이용금액</Data></Cell></Row>" +
      "<Row><Cell><Data>이마트</Data></Cell><Cell><Data>9000</Data></Cell></Row>" +
      "</Table></Worksheet></Workbook>";
    const rows = await parseExcelBufferToRows(textToBuffer(text));
    expect(rows).toEqual([
      ["가맹점명", "이용금액"],
      ["이마트", "9000"],
    ]);
  });

  it("<Workbook> 마커가 있지만 <Row>가 전혀 없어 0행이 파싱되면, XML 경로를 포기하고 CSV 폴백으로 전체 텍스트가 한 줄 처리된다", async () => {
    const text = '<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"></Workbook>';
    const rows = await parseExcelBufferToRows(textToBuffer(text));
    // XML2003 파서가 빈 배열(rows.length===0)을 반환해 `if (rows.length > 0) return rows;`를 건너뛰고,
    // HTML 분기도 매칭되지 않아 최종 CSV 폴백까지 내려가 원문 전체가 쉼표 없는 한 칸짜리 행이 된다.
    // 사용자에게는 빈 배열이 아니라 의미 없는 한 줄이 반환되는 점은 의도된 동작인지 확인 필요
    // (excelSpendingParser.ts:504-511).
    // CSV 폴백 파서가 큰따옴표를 제거하므로 원문의 큰따옴표는 사라진다.
    expect(rows).toEqual([[text.replace(/"/g, "")]]);
  });

  it("<table>/<tr> 마커가 있지만 실제 <tr> 행이 전혀 없으면, HTML 경로를 포기하고 CSV 폴백으로 전체 텍스트가 한 줄 처리된다", async () => {
    const text = "<html><body>no table rows here</body></html>";
    const rows = await parseExcelBufferToRows(textToBuffer(text));
    // html 마커(<html>)는 있지만 <tr>이 없어 parseHtmlTableXls가 빈 배열을 반환 → CSV 폴백으로 전체 텍스트가
    // 한 줄 처리된다 (excelSpendingParser.ts:514-521). 의도된 동작인지 확인 필요.
    expect(rows).toEqual([[text]]);
  });

  it("어떤 포맷 마커도 없는 순수 텍스트/CSV는 곧바로 CSV 폴백(parseCsvRows)으로 처리된다", async () => {
    const text = "가맹점명,이용금액\n이마트,10000";
    const rows = await parseExcelBufferToRows(textToBuffer(text));
    expect(rows).toEqual([
      ["가맹점명", "이용금액"],
      ["이마트", "10000"],
    ]);
  });

  it("빈 버퍼(0바이트)를 넣으면 PKZIP도 XML도 HTML도 아니므로 CSV 폴백 결과(빈 행)를 반환한다", async () => {
    const rows = await parseExcelBufferToRows(new ArrayBuffer(0));
    expect(rows).toEqual([]);
  });
});
