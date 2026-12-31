import { describe, it, expect } from "vitest";
import { isExcelFile } from "@/features/simulator/importer/importerUtils";

describe("isExcelFile", () => {
  it(".xlsx/.xls 확장자는 엑셀 파일로 판별한다", () => {
    expect(isExcelFile(new File(["x"], "statement.xlsx", { type: "" }))).toBe(true);
    expect(isExcelFile(new File(["x"], "statement.xls", { type: "" }))).toBe(true);
  });

  it(".csv 확장자는 엑셀 파일이 아니다", () => {
    expect(isExcelFile(new File(["x"], "statement.csv", { type: "" }))).toBe(false);
  });

  it("대문자 확장자(.XLSX)도 엑셀 파일로 판별한다", () => {
    expect(isExcelFile(new File(["x"], "STATEMENT.XLSX", { type: "" }))).toBe(true);
  });

  it("점이 없는 파일명(예: 'xlsx')은 확장자가 아니므로 엑셀 파일이 아니다", () => {
    expect(isExcelFile(new File(["x"], "xlsx", { type: "" }))).toBe(false);
  });

  it("점으로 시작하는 숨김 파일명(예: '.xlsx', 점이 하나뿐)은 확장자 없음으로 취급해 엑셀 파일이 아니다", () => {
    // getFileExtension 공용 헬퍼 도입 전에는 lastIndexOf(".")가 0을 반환해 ".xlsx" 전체를
    // 확장자로 오인했다. 공용 헬퍼는 점이 맨 앞뿐인 경우를 확장자 없음으로 취급하므로 동작이 바뀐다.
    expect(isExcelFile(new File(["x"], ".xlsx", { type: "" }))).toBe(false);
  });

  it("이중 확장자(.csv.xlsx)는 마지막 확장자 기준으로 엑셀 파일로 판별한다", () => {
    expect(isExcelFile(new File(["x"], "statement.csv.xlsx", { type: "" }))).toBe(true);
  });
});
