/** 글자 내용을 파일로 내려받게 합니다. 서버 없이 브라우저에서 만든 내용을 그대로 저장합니다. */
export function downloadTextFile(fileName: string, content: string, mimeType: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // 일부 브라우저는 click 직후 즉시 revoke하면 다운로드가 취소되므로 다음 태스크로 미룹니다.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Date → "YYYY-MM-DD" (로컬 시간 기준). 파일 이름에 붙이는 날짜로 씁니다. */
export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
