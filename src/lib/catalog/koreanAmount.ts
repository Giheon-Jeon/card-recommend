/**
 * 한국어 금액 표기 읽기. 카탈로그를 수집할 때(cardLimitParser)와 앱에서 혜택 문구를 읽을 때(cardConverter) 같이 씁니다.
 */

/** 금액 표기: "1만 5천", "1.5만", "5천", "1,500", "30" (뒤의 원·점은 따로 처리) */
export const AMOUNT = String.raw`(?:\d+(?:\.\d+)?\s*만(?:\s*\d+\s*천)?|\d+\s*천|\d{1,3}(?:,\d{3})+|\d+)`;

/** "1만 5천원", "5천원", "1,500원", "1.5만원" 같은 한국어 금액을 숫자로 바꿉니다. */
export function parseKoreanAmount(text: string): number | null {
  const t = text.replace(/\s+/g, "").replace(/(원|점|포인트|P)$/, "");
  const man = /^(\d+(?:\.\d+)?)만(?:(\d+)천)?$/.exec(t);
  if (man) return Math.round(parseFloat(man[1]) * 10000 + (man[2] ? Number(man[2]) * 1000 : 0));
  const cheon = /^(\d+)천$/.exec(t);
  if (cheon) return Number(cheon[1]) * 1000;
  if (/^\d{1,3}(,\d{3})+$|^\d+$/.test(t)) return Number(t.replace(/,/g, ""));
  return null;
}

/**
 * "2~4천원", "3천~5천원", "1~2만원"처럼 범위로 적은 금액의 평균. 앞 숫자에 단위가 없으면 뒤 숫자의 단위(천·만)를 따릅니다.
 */
export function averageKoreanAmount(from: string, to?: string): number | null {
  const high = to === undefined ? null : parseKoreanAmount(to);
  const unit = to?.replace(/\s+/g, "").match(/(만|천)$/)?.[1];
  const low = parseKoreanAmount(/^\s*\d+(?:\.\d+)?\s*$/.test(from) && unit ? `${from.trim()}${unit}` : from);
  if (low === null) return null;
  return high === null ? low : (low + high) / 2;
}
