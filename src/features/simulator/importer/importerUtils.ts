import type { ChangeEvent } from "react";
import { getFileExtension } from "@/lib/importer/fileExtension";

/** 예외에서 사용자에게 보여 줄 메시지를 꺼냅니다. 메시지가 없으면 fallback을 씁니다. */
export function toErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/** 확장자로 엑셀(.xlsx/.xls) 파일인지 판별합니다. 아니면 CSV로 처리합니다. */
export function isExcelFile(file: File): boolean {
  const ext = getFileExtension(file.name);
  return ext === ".xlsx" || ext === ".xls";
}

/** 바이트 크기를 "12.3 KB" 형식으로 표시합니다. */
export function formatFileSize(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/** 파일 input의 선택을 비워 같은 파일을 다시 고를 수 있게 합니다. */
export function takeSelectedFiles(e: ChangeEvent<HTMLInputElement>): File[] {
  const files = e.target.files ? Array.from(e.target.files) : [];
  e.target.value = "";
  return files;
}
