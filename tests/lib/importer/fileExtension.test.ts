import { describe, it, expect } from "vitest";
import { getFileExtension } from "@/lib/importer/fileExtension";

describe("getFileExtension", () => {
  it("점이 없는 파일명은 확장자 없음으로 취급한다", () => {
    expect(getFileExtension("receipt")).toBe("");
  });

  it("대문자 확장자는 소문자로 정규화한다", () => {
    expect(getFileExtension("receipt.JPG")).toBe(".jpg");
  });

  it("이중 확장자는 마지막 확장자만 반환한다", () => {
    expect(getFileExtension("archive.tar.gz")).toBe(".gz");
  });

  it("점으로 시작하는 숨김 파일명(점이 하나뿐인 경우)은 확장자 없음으로 취급한다", () => {
    expect(getFileExtension(".bashrc")).toBe("");
  });

  it("점으로 끝나는 파일명은 확장자 없음으로 취급한다", () => {
    expect(getFileExtension("receipt.")).toBe("");
  });

  it("일반적인 단일 확장자는 점을 포함해 그대로 반환한다", () => {
    expect(getFileExtension("spending.csv")).toBe(".csv");
  });
});
