/**
 * 전월실적 구간을 화면에 보이는 문구로 바꿉니다.
 * 수집할 때(cardLimitParser)와, 번들에서 뺀 문구를 앱에서 다시 만들 때(catalogCompaction) 같은 규칙을 씁니다.
 * vite.config.ts에서도 불러오므로 경로 별칭(@/)을 쓰지 않습니다.
 */
export interface SpendTierLike {
  minSpend: number;
}

const formatMan = (won: number) => (won % 10000 === 0 ? `${won / 10000}만원` : `${won.toLocaleString("ko-KR")}원`);

/** 구간이 없으면 "조건 없음", 첫 구간이 0원이면 "조건 없음 (… 이상 시 추가 혜택)" */
export function describeSpendTiers(tiers: SpendTierLike[]): string {
  const [first, ...rest] = tiers;
  if (!first) return "전월실적 조건 없음";
  if (first.minSpend > 0) return `전월실적 ${tiers.map((t) => formatMan(t.minSpend)).join(" / ")} 이상`;
  return rest.length > 0
    ? `전월실적 조건 없음 (${rest.map((t) => formatMan(t.minSpend)).join(" / ")} 이상 시 추가 혜택)`
    : "전월실적 조건 없음";
}
