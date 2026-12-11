/**
 * 카드 명세서 파일(CSV·엑셀)을 고를 때 바로 하는 크기·형식 검사.
 * 무거운 파서(csvSpendingParser·excelSpendingParser)는 분석을 시작할 때 불러오므로,
 * 파일 선택 직후 필요한 검사만 이 작은 모듈로 분리했습니다.
 */

/**
 * 업로드 허용 최대 CSV 파일 크기 (5MB) 및 지원 파일 형식 정의
 */
export const MAX_CSV_FILE_SIZE = 5 * 1024 * 1024; // 5MB

export interface CsvValidationResult {
  isValid: boolean;
  error?: string;
}

/**
 * 업로드된 CSV 파일의 기본 크기 및 확장자 유효성 검증
 */
export function validateCsvFile(file: File): CsvValidationResult {
  if (file.size > MAX_CSV_FILE_SIZE) {
    return {
      isValid: false,
      error: "CSV 파일 크기는 최대 5MB 이하만 업로드 가능합니다.",
    };
  }

  const fileName = file.name.toLowerCase();
  const fileExt = fileName.substring(fileName.lastIndexOf("."));
  const isCsvExt = fileExt === ".csv" || fileExt === ".txt";
  const isCsvMime = !file.type || file.type.includes("csv") || file.type.includes("text") || file.type === "application/vnd.ms-excel";

  if (!isCsvExt && !isCsvMime) {
    return {
      isValid: false,
      error: "올바른 CSV 형식의 파일(.csv)을 선택해 주세요.",
    };
  }

  return { isValid: true };
}

export const MAX_EXCEL_FILE_SIZE = 10 * 1024 * 1024; // 10MB

export interface ExcelValidationResult {
  isValid: boolean;
  error?: string;
}

/**
 * 업로드된 엑셀 파일의 기본 크기 및 확장자 유효성 검증
 */
export function validateExcelFile(file: File): ExcelValidationResult {
  if (file.size > MAX_EXCEL_FILE_SIZE) {
    return {
      isValid: false,
      error: "엑셀 파일 크기는 최대 10MB 이하만 업로드 가능합니다.",
    };
  }

  const fileName = file.name.toLowerCase();
  const fileExt = fileName.substring(fileName.lastIndexOf("."));
  const isExcelExt = fileExt === ".xlsx" || fileExt === ".xls";
  const isExcelMime =
    !file.type ||
    file.type.includes("sheet") ||
    file.type.includes("excel") ||
    file.type === "application/vnd.ms-excel" ||
    file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  if (!isExcelExt && !isExcelMime) {
    return {
      isValid: false,
      error: "올바른 엑셀 형식의 파일(.xlsx, .xls)을 선택해 주세요.",
    };
  }

  return { isValid: true };
}
