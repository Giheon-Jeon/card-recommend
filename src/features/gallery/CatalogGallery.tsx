import { useMemo, useState, useEffect, useRef } from "react";
import { ArrowUp, Check, EyeOff, RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import type { CatalogEntry } from "@/types/catalog";
import { catalogIssuers, catalogTypes, categories, getCategoryLabel } from "@/lib/catalog/loadCatalog";
import {
  ANNUAL_FEE_CAP_OPTIONS,
  PERFORMANCE_OPTIONS,
  getAdvancedFilterCounts,
  getDefaultCatalogIndex,
  searchCatalogIndexed,
  type BenefitCategoryMatch,
  type PerformanceFilter,
} from "@/lib/catalog/catalogIndex";
import type { CategoryId } from "@/types/card";
import type { useMyCards } from "@/lib/my-cards/myCards";
import { CatalogCardTile } from "@/features/gallery/CatalogCardTile";
import { CardDetailModal } from "@/components/CardDetailModal";
import { CardComparisonDrawer } from "@/features/gallery/CardComparisonDrawer";
import { CardComparisonModal } from "@/features/gallery/CardComparisonModal";
import { useDebounce } from "@/hooks/useDebounce";
import { useCardComparison } from "@/features/gallery/useCardComparison";

const PAGE_SIZE = 20;

interface CatalogGalleryProps {
  myCards: ReturnType<typeof useMyCards>;
  /** 공유 링크로 전달된 비교 카드 ID (#146) */
  initialCompareIds?: number[];
}

export type CatalogSortOption =
  | "default"
  | "popular"
  | "benefit-desc"
  | "fee-asc"
  | "fee-desc"
  | "name-asc"
  | "newest";

export function CatalogGallery({ myCards, initialCompareIds }: CatalogGalleryProps) {
  const [query, setQuery] = useState("");
  const [issuer, setIssuer] = useState<string>("");
  const [type, setType] = useState<string>("");
  const [sortOption, setSortOption] = useState<CatalogSortOption>("default");
  const [hideInsufficient, setHideInsufficient] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [benefitCategories, setBenefitCategories] = useState<CategoryId[]>([]);
  const [categoryMatch, setCategoryMatch] = useState<BenefitCategoryMatch>("any");
  const [maxAnnualFee, setMaxAnnualFee] = useState<number | undefined>(undefined);
  const [performance, setPerformance] = useState<PerformanceFilter | undefined>(undefined);
  const advancedCounts = useMemo(() => getAdvancedFilterCounts(), []);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<CatalogEntry | null>(null);
  const [initialCompareCards] = useState(() =>
    (initialCompareIds ?? [])
      .map((id) => getDefaultCatalogIndex().cardMap.get(id))
      .filter((entry): entry is CatalogEntry => Boolean(entry)),
  );
  const comparison = useCardComparison(initialCompareCards);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleToggleCompare = () => {
      if (comparison.isModalOpen) {
        comparison.closeModal();
      } else {
        comparison.openModal();
      }
    };

    window.addEventListener("card-tracker:toggle-compare", handleToggleCompare);
    return () => {
      window.removeEventListener("card-tracker:toggle-compare", handleToggleCompare);
    };
  }, [comparison]);

  const debouncedQuery = useDebounce(query, 300);

  const filtered = useMemo(() => {
    return searchCatalogIndexed({
      query: debouncedQuery,
      issuer: issuer || undefined,
      type: type || undefined,
      hideInsufficient,
      benefitCategories,
      benefitCategoryMatch: categoryMatch,
      maxAnnualFee,
      performance,
    });
  }, [debouncedQuery, issuer, type, hideInsufficient, benefitCategories, categoryMatch, maxAnnualFee, performance]);

  const sorted = useMemo(() => {
    if (sortOption === "default") return filtered;
    const items = [...filtered];
    switch (sortOption) {
      case "popular":
        return items.sort((a, b) => {
          const scoreA =
            (a.benefitSummary ? 10 : 0) +
            (a.annualFee !== undefined ? 5 : 0) +
            (a.imageUrl ? 5 : 0);
          const scoreB =
            (b.benefitSummary ? 10 : 0) +
            (b.annualFee !== undefined ? 5 : 0) +
            (b.imageUrl ? 5 : 0);
          if (scoreA !== scoreB) return scoreB - scoreA;
          return a.sourceId - b.sourceId;
        });
      case "benefit-desc":
        return items.sort((a, b) => {
          const countA = a.benefitSummary ? a.benefitSummary.split(/[,+]/).length : 0;
          const countB = b.benefitSummary ? b.benefitSummary.split(/[,+]/).length : 0;
          if (countA !== countB) return countB - countA;
          return (b.benefitSummary?.length ?? 0) - (a.benefitSummary?.length ?? 0);
        });
      case "fee-asc":
        return items.sort((a, b) => {
          const feeA = a.annualFee ?? Number.MAX_SAFE_INTEGER;
          const feeB = b.annualFee ?? Number.MAX_SAFE_INTEGER;
          if (feeA !== feeB) return feeA - feeB;
          return a.sourceId - b.sourceId;
        });
      case "fee-desc":
        return items.sort((a, b) => {
          const feeA = a.annualFee ?? -1;
          const feeB = b.annualFee ?? -1;
          if (feeA !== feeB) return feeB - feeA;
          return a.sourceId - b.sourceId;
        });
      case "name-asc":
        return items.sort((a, b) => a.name.localeCompare(b.name, "ko"));
      case "newest":
        return items.sort((a, b) => b.sourceId - a.sourceId);
      default:
        return items;
    }
  }, [filtered, sortOption]);

  const visible = sorted.slice(0, visibleCount);
  const hasMore = visibleCount < sorted.length;

  const resetPaging = () => setVisibleCount(PAGE_SIZE);

  useEffect(() => {
    if (!hasMore || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((v) => Math.min(v + PAGE_SIZE, sorted.length));
        }
      },
      { rootMargin: "300px" },
    );

    const currentSentinel = sentinelRef.current;
    if (currentSentinel) {
      observer.observe(currentSentinel);
    }

    return () => {
      observer.disconnect();
    };
  }, [hasMore, sorted.length]);

  const advancedActiveCount =
    benefitCategories.length + (maxAnnualFee !== undefined ? 1 : 0) + (performance !== undefined ? 1 : 0);
  const hasActiveFilter = Boolean(query || issuer || type || hideInsufficient || advancedActiveCount > 0);
  const resetFilters = () => {
    setQuery("");
    setIssuer("");
    setType("");
    setHideInsufficient(false);
    setBenefitCategories([]);
    setCategoryMatch("any");
    setMaxAnnualFee(undefined);
    setPerformance(undefined);
    resetPaging();
  };

  const toggleBenefitCategory = (categoryId: CategoryId) => {
    setBenefitCategories((prev) =>
      prev.includes(categoryId) ? prev.filter((c) => c !== categoryId) : [...prev, categoryId],
    );
    resetPaging();
  };

  const feeLabel = (value: number) => ANNUAL_FEE_CAP_OPTIONS.find((o) => o.value === value)?.label ?? "";
  const performanceLabel = (value: PerformanceFilter) =>
    PERFORMANCE_OPTIONS.find((o) => o.value === value)?.label ?? "";

  /** 적용 중인 고급 필터 칩 (개별 해제용) */
  const activeChips: { key: string; label: string; onRemove: () => void }[] = [
    ...benefitCategories.map((categoryId) => ({
      key: `cat-${categoryId}`,
      label: getCategoryLabel(categories, categoryId),
      onRemove: () => toggleBenefitCategory(categoryId),
    })),
    ...(maxAnnualFee !== undefined
      ? [{ key: "fee", label: `연회비 ${feeLabel(maxAnnualFee)}`, onRemove: () => { setMaxAnnualFee(undefined); resetPaging(); } }]
      : []),
    ...(performance !== undefined
      ? [{ key: "perf", label: `전월실적 ${performanceLabel(performance)}`, onRemove: () => { setPerformance(undefined); resetPaging(); } }]
      : []),
  ];

  const optionChip = (selected: boolean, disabled = false) =>
    `inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${
      disabled
        ? "cursor-not-allowed border-line text-ink-subtle opacity-50"
        : selected
          ? "cursor-pointer border-accent bg-accent-soft text-accent-ink"
          : "cursor-pointer border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink"
    }`;

  const selectClass =
    "h-10 shrink-0 rounded-lg border border-line bg-surface pl-3 pr-8 text-sm text-ink outline-none transition-colors hover:border-line-strong focus:border-accent";

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-2.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink-subtle"
            aria-hidden="true"
          />
          <input
            id="catalog-search-input"
            ref={searchInputRef}
            data-testid="catalog-search-input"
            aria-keyshortcuts="/"
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              resetPaging();
            }}
            placeholder="카드 이름 또는 카드사로 검색"
            className="h-12 w-full rounded-xl border border-line bg-surface pl-11 pr-11 text-[15px] text-ink outline-none transition-colors placeholder:text-ink-subtle hover:border-line-strong focus:border-accent"
          />
          {query && (
            <button
              type="button"
              aria-label="검색어 초기화"
              onClick={() => {
                setQuery("");
                resetPaging();
              }}
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-ink-subtle hover:bg-sunken hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="-mx-4 flex items-center gap-2 relative overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          <select
            aria-label="카드사"
            value={issuer}
            onChange={(e) => {
              setIssuer(e.target.value);
              resetPaging();
            }}
            className={selectClass}
          >
            <option value="">전체 카드사</option>
            {catalogIssuers.map((i) => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </select>

          <select
            aria-label="카드 종류"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              resetPaging();
            }}
            className={selectClass}
          >
            <option value="">전체 종류</option>
            {catalogTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            aria-label="정렬 기준"
            value={sortOption}
            onChange={(e) => {
              setSortOption(e.target.value as CatalogSortOption);
              resetPaging();
            }}
            className={selectClass}
          >
            <option value="default">기본순</option>
            <option value="popular">인기순</option>
            <option value="benefit-desc">혜택 많은 순</option>
            <option value="fee-asc">연회비 낮은순</option>
            <option value="fee-desc">연회비 높은순</option>
            <option value="name-asc">카드명 가나다순</option>
            <option value="newest">최신 등록순</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setHideInsufficient((v) => !v);
              resetPaging();
            }}
            aria-pressed={hideInsufficient}
            className={`flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors ${
              hideInsufficient
                ? "border-accent bg-accent-soft text-accent-ink"
                : "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink"
            }`}
          >
            {hideInsufficient ? (
              <Check className="h-4 w-4" aria-hidden="true" strokeWidth={2.5} />
            ) : (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            )}
            정보 부족 카드 제외
          </button>

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            aria-expanded={showAdvanced}
            aria-controls="catalog-advanced-filters"
            className={`flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors ${
              showAdvanced || advancedActiveCount > 0
                ? "border-accent text-accent-ink"
                : "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink"
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            고급 필터
            {advancedActiveCount > 0 && (
              <span className="num rounded-full bg-accent px-1.5 text-[11px] font-bold leading-5 text-on-accent">
                {advancedActiveCount}
              </span>
            )}
          </button>
        </div>

        {showAdvanced && (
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
                        categoryMatch === mode ? "bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-ink-subtle hover:text-ink"
                      }`}
                    >
                      <input
                        type="radio"
                        name="catalog-category-match"
                        className="sr-only"
                        checked={categoryMatch === mode}
                        onChange={() => {
                          setCategoryMatch(mode);
                          resetPaging();
                        }}
                      />
                      {mode === "any" ? "하나라도 포함" : "모두 포함"}
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((category) => {
                  const count = advancedCounts.benefitCategories[category.id] ?? 0;
                  const selected = benefitCategories.includes(category.id);
                  return (
                    <label key={category.id} className={optionChip(selected, count === 0)}>
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={selected}
                        disabled={count === 0}
                        onChange={() => toggleBenefitCategory(category.id)}
                      />
                      {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" strokeWidth={2.5} />}
                      {category.label}
                      <span className="num text-[12px] text-ink-subtle">{count.toLocaleString()}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="flex flex-col gap-2.5">
              <legend className="mb-2.5 text-sm font-semibold text-ink">연회비 상한</legend>
              <div className="flex flex-wrap gap-1.5">
                {ANNUAL_FEE_CAP_OPTIONS.map((option) => {
                  const selected = maxAnnualFee === option.value;
                  return (
                    <label key={option.value} className={optionChip(selected)}>
                      <input
                        type="radio"
                        name="catalog-annual-fee-cap"
                        className="sr-only"
                        checked={selected}
                        onChange={() => {
                          setMaxAnnualFee(option.value);
                          resetPaging();
                        }}
                        onClick={() => {
                          // 선택된 항목을 다시 누르면 해제
                          if (selected) {
                            setMaxAnnualFee(undefined);
                            resetPaging();
                          }
                        }}
                      />
                      {option.label}
                      <span className="num text-[12px] text-ink-subtle">
                        {(advancedCounts.annualFee[option.value] ?? 0).toLocaleString()}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="flex flex-col gap-2.5">
              <legend className="mb-2.5 text-sm font-semibold text-ink">전월실적 조건</legend>
              <div className="flex flex-wrap gap-1.5">
                {PERFORMANCE_OPTIONS.map((option) => {
                  const count = advancedCounts.performance[String(option.value)] ?? 0;
                  const selected = performance === option.value;
                  return (
                    <label key={String(option.value)} className={optionChip(selected, count === 0)}>
                      <input
                        type="radio"
                        name="catalog-performance"
                        className="sr-only"
                        checked={selected}
                        disabled={count === 0}
                        onChange={() => {
                          setPerformance(option.value);
                          resetPaging();
                        }}
                        onClick={() => {
                          if (selected) {
                            setPerformance(undefined);
                            resetPaging();
                          }
                        }}
                      />
                      {option.label}
                      <span className="num text-[12px] text-ink-subtle">{count.toLocaleString()}</span>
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
        )}

        {activeChips.length > 0 && (
          <ul aria-label="적용 중인 고급 필터" className="flex flex-wrap gap-1.5">
            {activeChips.map((chip) => (
              <li key={chip.key}>
                <button
                  type="button"
                  onClick={chip.onRemove}
                  aria-label={`${chip.label} 필터 해제`}
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-sunken pr-2 pl-3 text-[13px] font-medium text-ink transition-colors hover:bg-line"
                >
                  {chip.label}
                  <X className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-ink-subtle" aria-live="polite" data-testid="catalog-result-count">
          총 <span className="num font-semibold text-ink">{filtered.length.toLocaleString()}</span>개 카드
          {hideInsufficient && <span className="ml-1">(연회비·혜택 정보가 없는 카드 제외)</span>}
        </p>
        {hasActiveFilter && (
          <button
            type="button"
            onClick={resetFilters}
            className="flex items-center gap-1 text-[13px] font-medium text-ink-subtle hover:text-ink"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            필터 전체 초기화
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line-strong py-16 text-center">
          <p className="text-[15px] font-semibold text-ink">조건에 맞는 카드가 없습니다.</p>
          <p className="text-sm text-ink-subtle">검색어나 필터를 조정해 보세요.</p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-1 rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-sunken"
          >
            필터 초기화
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
            {visible.map((entry) => (
              <CatalogCardTile
                key={entry.sourceId}
                entry={entry}
                onSelect={setSelected}
                inMyCards={myCards.has(entry.sourceId)}
                onToggleMyCards={(e) => myCards.toggle(e.sourceId)}
                isCompared={comparison.isSelected(entry.sourceId)}
                onToggleCompare={comparison.toggleCard}
              />
            ))}
          </div>

          {hasMore && (
            <div className="flex flex-col items-center gap-3 pt-2">
              <div ref={sentinelRef} className="h-4 w-full" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setVisibleCount((v) => Math.min(v + PAGE_SIZE, filtered.length))}
                className="mx-auto rounded-lg border border-line-strong bg-surface px-6 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-sunken"
              >
                더 보기 (<span className="num">{(filtered.length - visibleCount).toLocaleString()}</span>개 남음)
              </button>
            </div>
          )}
        </>
      )}

      <CardDetailModal
        entry={selected}
        onClose={() => setSelected(null)}
        inMyCards={selected ? myCards.has(selected.sourceId) : false}
        onToggleMyCards={(e) => myCards.toggle(e.sourceId)}
      />

      <CardComparisonDrawer
        selectedCards={comparison.selectedCards}
        onRemoveCard={comparison.removeCard}
        onClear={comparison.clear}
        onOpenModal={comparison.openModal}
      />

      <CardComparisonModal
        isOpen={comparison.isModalOpen}
        cards={comparison.selectedCards}
        onClose={comparison.closeModal}
        inMyCards={(id) => myCards.has(id)}
        onToggleMyCards={(e) => myCards.toggle(e.sourceId)}
        onRemoveCard={comparison.removeCard}
      />

      {visibleCount > PAGE_SIZE && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="맨 위로 이동"
          className={`fixed right-4 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-line-strong bg-surface text-ink shadow-[0_4px_14px_rgb(0_0_0/0.12)] transition-colors hover:bg-sunken sm:right-6 ${
            comparison.count > 0
              ? "bottom-[calc(var(--tabbar-h)+8.5rem)] sm:bottom-28"
              : "bottom-[calc(var(--tabbar-h)+1rem)] sm:bottom-6"
          }`}
        >
          <ArrowUp className="h-5 w-5" aria-hidden="true" />
        </button>
      )}
    </section>
  );
}
