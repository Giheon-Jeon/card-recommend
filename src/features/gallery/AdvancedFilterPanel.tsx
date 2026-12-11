import { Check, X } from "lucide-react";
import { categories, getCategoryLabel } from "@/lib/catalog/loadCatalog";
import { ANNUAL_FEE_CAP_OPTIONS, PERFORMANCE_OPTIONS, type AdvancedFilterCounts } from "@/lib/catalog/catalogIndex";
import { toggleCategory, type GalleryFilters } from "@/features/gallery/galleryFilters";

type FilterPatch = Partial<GalleryFilters>;

/** 체크박스·라디오를 숨기고 칩 모양으로 보여 주는 라벨 스타일 */
const optionChip = (selected: boolean, disabled = false) =>
  `inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${
    disabled
      ? "cursor-not-allowed border-line text-ink-subtle opacity-50"
      : selected
        ? "cursor-pointer border-accent bg-accent-soft text-accent-ink"
        : "cursor-pointer border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink"
  }`;

const CountBadge = ({ count }: { count: number }) => (
  <span className="num text-[12px] text-ink-subtle">{count.toLocaleString()}</span>
);

interface AdvancedFilterPanelProps {
  filters: GalleryFilters;
  counts: AdvancedFilterCounts;
  onChange: (patch: FilterPatch) => void;
}

/** 혜택 카테고리·연회비 상한·전월실적 조건 필터. 선택지마다 해당 카드 수를 함께 보여 줍니다. */
export function AdvancedFilterPanel({ filters, counts, onChange }: AdvancedFilterPanelProps) {
  return (
    <div
      id="catalog-advanced-filters"
      data-testid="catalog-advanced-filters"
      className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-4 sm:p-5"
    >
      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-2.5 text-sm font-semibold text-ink">혜택 카테고리</legend>
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="text-ink-subtle">여러 개 선택 시</span>
          <div className="flex gap-0.5 rounded-lg bg-sunken p-0.5">
            {(["any", "all"] as const).map((mode) => (
              <label
                key={mode}
                className={`flex h-7 cursor-pointer items-center rounded-md px-2.5 font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent ${
                  filters.categoryMatch === mode
                    ? "bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08)]"
                    : "text-ink-subtle hover:text-ink"
                }`}
              >
                <input
                  type="radio"
                  name="catalog-category-match"
                  className="sr-only"
                  checked={filters.categoryMatch === mode}
                  onChange={() => onChange({ categoryMatch: mode })}
                />
                {mode === "any" ? "하나라도 포함" : "모두 포함"}
              </label>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {categories.map((category) => {
            const count = counts.benefitCategories[category.id] ?? 0;
            const selected = filters.benefitCategories.includes(category.id);
            return (
              <label key={category.id} className={optionChip(selected, count === 0)}>
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={selected}
                  disabled={count === 0}
                  onChange={() => onChange({ benefitCategories: toggleCategory(filters.benefitCategories, category.id) })}
                />
                {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" strokeWidth={2.5} />}
                {category.label}
                <CountBadge count={count} />
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-2.5 text-sm font-semibold text-ink">연회비 상한</legend>
        <div className="flex flex-wrap gap-1.5">
          {ANNUAL_FEE_CAP_OPTIONS.map((option) => {
            const selected = filters.maxAnnualFee === option.value;
            return (
              <label key={option.value} className={optionChip(selected)}>
                <input
                  type="radio"
                  name="catalog-annual-fee-cap"
                  className="sr-only"
                  checked={selected}
                  onChange={() => onChange({ maxAnnualFee: option.value })}
                  // 선택된 항목을 다시 누르면 해제
                  onClick={() => selected && onChange({ maxAnnualFee: undefined })}
                />
                {option.label}
                <CountBadge count={counts.annualFee[option.value] ?? 0} />
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-2.5 text-sm font-semibold text-ink">전월실적 조건</legend>
        <div className="flex flex-wrap gap-1.5">
          {PERFORMANCE_OPTIONS.map((option) => {
            const count = counts.performance[String(option.value)] ?? 0;
            const selected = filters.performance === option.value;
            return (
              <label key={String(option.value)} className={optionChip(selected, count === 0)}>
                <input
                  type="radio"
                  name="catalog-performance"
                  className="sr-only"
                  checked={selected}
                  disabled={count === 0}
                  onChange={() => onChange({ performance: option.value })}
                  onClick={() => selected && onChange({ performance: undefined })}
                />
                {option.label}
                <CountBadge count={count} />
              </label>
            );
          })}
        </div>
        <p className="text-[13px] text-ink-subtle">
          전월실적 기준이 확인된 카드만 걸러집니다. 수집된 기준이 없어 대부분은 혜택 요약에 &quot;실적 조건 없이&quot;가
          명시된 카드입니다.
        </p>
      </fieldset>
    </div>
  );
}

const optionLabel = <T,>(options: { value: T; label: string }[], value: T) =>
  options.find((o) => o.value === value)?.label ?? "";

/** 적용 중인 고급 필터를 칩으로 보여 주고, 칩을 누르면 그 조건만 해제합니다. */
export function ActiveFilterChips({ filters, onChange }: { filters: GalleryFilters; onChange: (patch: FilterPatch) => void }) {
  const chips = [
    ...filters.benefitCategories.map((categoryId) => ({
      key: `cat-${categoryId}`,
      label: getCategoryLabel(categories, categoryId),
      patch: { benefitCategories: toggleCategory(filters.benefitCategories, categoryId) },
    })),
    ...(filters.maxAnnualFee !== undefined
      ? [{ key: "fee", label: `연회비 ${optionLabel(ANNUAL_FEE_CAP_OPTIONS, filters.maxAnnualFee)}`, patch: { maxAnnualFee: undefined } }]
      : []),
    ...(filters.performance !== undefined
      ? [{ key: "perf", label: `전월실적 ${optionLabel(PERFORMANCE_OPTIONS, filters.performance)}`, patch: { performance: undefined } }]
      : []),
  ];
  if (chips.length === 0) return null;

  return (
    <ul aria-label="적용 중인 고급 필터" className="flex flex-wrap gap-1.5">
      {chips.map((chip) => (
        <li key={chip.key}>
          <button
            type="button"
            onClick={() => onChange(chip.patch)}
            aria-label={`${chip.label} 필터 해제`}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-sunken pr-2 pl-3 text-[13px] font-medium text-ink transition-colors hover:bg-line"
          >
            {chip.label}
            <X className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}
