import { DEFAULT_MERCHANT_SHARE } from "@/lib/benefits/benefitCalculator";

interface MerchantOnlyChipProps {
  merchants: string[];
  /** 브랜드 지출을 입력하지 않아 추정 비율로 계산했는지 */
  assumed?: boolean;
}

/** "스타벅스 한정"처럼 특정 브랜드에서만 주는 혜택임을 알리는 표시 */
export function MerchantOnlyChip({ merchants, assumed = false }: MerchantOnlyChipProps) {
  const names = merchants.join("·");
  return (
    <span
      data-testid="merchant-only-chip"
      title={
        assumed
          ? `${names} 지출을 입력하지 않아, 이 카테고리 지출의 ${Math.round(DEFAULT_MERCHANT_SHARE * 100)}%를 ${names}에서 쓴다고 보고 계산했어요.`
          : `${names}에서 쓴 금액에만 적용되는 혜택이에요.`
      }
      className="inline-flex shrink-0 items-center rounded bg-mark-soft px-1.5 py-0.5 text-[10px] font-semibold leading-none text-mark-ink"
    >
      {names} 한정{assumed ? " · 지출 추정" : ""}
    </span>
  );
}
