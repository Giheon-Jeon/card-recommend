import { Store } from "lucide-react";
import type { Category, MerchantSpending, SpendingProfile } from "@/types/card";
import { formatWon } from "@/lib/format";
import { brandsOfCategory } from "@/lib/catalog/merchantBrands";
import { DEFAULT_MERCHANT_SHARE } from "@/lib/benefits/benefitCalculator";

interface MerchantSpendingPanelProps {
  categories: Category[];
  spending: SpendingProfile;
  merchantSpending: MerchantSpending;
  onChange: (merchantId: string, amount: number | undefined) => void;
}

const SHARE_PERCENT = Math.round(DEFAULT_MERCHANT_SHARE * 100);

/**
 * 브랜드별 지출 입력 (선택).
 * "스타벅스 50%"처럼 특정 브랜드에서만 주는 혜택을 그 브랜드에서 쓴 돈에만 계산하기 위해 씁니다.
 */
export function MerchantSpendingPanel({ categories, spending, merchantSpending, onChange }: MerchantSpendingPanelProps) {
  const groups = categories
    .map((category) => ({ category, spend: spending[category.id] ?? 0, brands: brandsOfCategory(category.id) }))
    .filter((group) => group.spend > 0 && group.brands.length > 0);
  const enteredCount = Object.keys(merchantSpending).length;

  return (
    <details data-testid="merchant-spending-panel" className="group rounded-xl border border-line bg-surface">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 sm:px-6">
        <span className="flex min-w-0 items-center gap-2">
          <Store className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden="true" />
          <span className="text-[15px] font-semibold text-ink">브랜드별 지출</span>
          <span className="text-[13px] text-ink-subtle">선택</span>
        </span>
        <span className="shrink-0 text-[13px] text-ink-subtle">
          {enteredCount > 0 ? `${enteredCount}개 입력함` : "입력 안 함"}
        </span>
      </summary>

      <div className="flex flex-col gap-5 border-t border-line px-5 py-4 sm:px-6">
        <p className="text-[13px] leading-relaxed text-ink-muted">
          &quot;스타벅스 50% 할인&quot;처럼 특정 브랜드에서만 주는 혜택은 그 브랜드에서 쓴 돈에만 계산해요. 비워 둔 브랜드는
          카테고리 지출의 {SHARE_PERCENT}%를 쓴다고 보고 계산해요.
        </p>

        {groups.length === 0 ? (
          <p className="text-[13px] text-ink-subtle">위에서 카테고리 지출을 먼저 입력하면 브랜드를 고를 수 있어요.</p>
        ) : (
          groups.map(({ category, spend, brands }) => {
            const entered = brands.reduce((sum, brand) => sum + (merchantSpending[brand.id] ?? 0), 0);
            return (
              <fieldset key={category.id} className="flex flex-col gap-2">
                <legend className="mb-1 flex w-full items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-ink">{category.label}</span>
                  <span className="num text-[12px] text-ink-subtle">월 {formatWon(spend)}</span>
                </legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {brands.map((brand) => {
                    const value = merchantSpending[brand.id];
                    return (
                      <label
                        key={brand.id}
                        className="flex h-9 min-w-0 items-center gap-1.5 rounded-md border border-line bg-surface px-2 focus-within:border-accent"
                      >
                        <span className="shrink-0 text-[12px] font-medium text-ink-muted">{brand.id}</span>
                        <input
                          type="number"
                          min={0}
                          step={1000}
                          inputMode="numeric"
                          value={value ?? ""}
                          placeholder="비워 둠"
                          aria-label={`${brand.id} 월 지출 금액`}
                          onChange={(e) =>
                            onChange(brand.id, e.target.value === "" ? undefined : Math.max(0, Number(e.target.value) || 0))
                          }
                          className="num w-full min-w-0 bg-transparent text-right text-[13px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-ink-subtle"
                        />
                      </label>
                    );
                  })}
                </div>
                {entered > spend && (
                  <output className="block text-[12px] text-cost">
                    입력한 브랜드 지출({formatWon(entered)})이 {category.label} 지출보다 많아요. {category.label} 지출까지만
                    계산해요.
                  </output>
                )}
              </fieldset>
            );
          })
        )}
      </div>
    </details>
  );
}
