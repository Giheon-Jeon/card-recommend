/**
 * 누구나 발급받을 수 없는 카드(가입 대상 한정) 판별.
 * 이런 카드는 혜택이 커 보여도 대부분의 사람에게는 쓸모가 없으므로 "전체 카드 추천"과 교체 제안에서 뺍니다.
 * 이미 가진 카드는 내 카드에서 그대로 비교할 수 있습니다.
 */
const RESTRICTIONS: { pattern: RegExp; label: string }[] = [
  { pattern: /나라사랑/, label: "군 장병 전용" },
  { pattern: /국민행복/, label: "임신·출산·아동 정부 바우처 대상" },
  { pattern: /학생증/, label: "해당 학교 학생 전용" },
  { pattern: /개인사업자/, label: "개인사업자 전용" },
  { pattern: /경차\s*전용/, label: "경차 보유자 전용" },
];

/** 가입 대상이 한정된 카드면 그 대상을, 아니면 null */
export function eligibilityRestriction(entry: { name: string }): string | null {
  return RESTRICTIONS.find(({ pattern }) => pattern.test(entry.name))?.label ?? null;
}
