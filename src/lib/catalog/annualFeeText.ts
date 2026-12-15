/**
 * 연회비 설명 문구("국내전용 [10,000]원 / 해외겸용 [13,000]원")에서 연회비 숫자를 구합니다.
 * 카드고릴라가 숫자 연회비를 함께 주는 카드는 모두 "문구 속 가장 낮은 금액(없음이면 0원)"과 같아서 같은 규칙을 씁니다.
 * 수집 스크립트에서도 불러오므로 경로 별칭(@/)을 쓰지 않습니다.
 */
export function parseAnnualFeeText(text: string | null | undefined): number | undefined {
  if (!text) return undefined;
  const amounts = [...text.matchAll(/(\d{1,3}(?:,\d{3})+|\d+)\s*\]?\s*원/g)].map((m) => Number(m[1].replace(/,/g, "")));
  if (/없음|면제|무료/.test(text)) amounts.push(0);
  return amounts.length > 0 ? Math.min(...amounts) : undefined;
}
