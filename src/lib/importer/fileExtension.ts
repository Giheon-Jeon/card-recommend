/**
 * 파일명에서 확장자를 추출하는 공용 헬퍼.
 * 점이 없는 파일명, 숨김 파일(".bashrc"처럼 점 하나뿐인 이름), 점으로 끝나는 이름은
 * 모두 확장자 없음("")으로 취급합니다. 그 외에는 마지막 점부터 끝까지를 소문자로 반환합니다.
 */
export function getFileExtension(fileName: string): string {
  const lastDotIndex = fileName.lastIndexOf(".");
  if (lastDotIndex <= 0 || lastDotIndex === fileName.length - 1) {
    return "";
  }
  return fileName.slice(lastDotIndex).toLowerCase();
}
