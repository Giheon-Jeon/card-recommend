import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUp, Check, ChevronRight, EyeOff, RotateCcw, Search, SlidersHorizontal, Sparkles, X } from "lucide-react";
import type { SpendingProfile } from "@/types/card";
import type { CatalogEntry } from "@/types/catalog";
import type { MyCards } from "@/lib/my-cards/myCards";
import { catalogIssuers, catalogTypes } from "@/lib/catalog/loadCatalog";
import { getAdvancedFilterCounts, getDefaultCatalogIndex, searchCatalogIndexed } from "@/lib/catalog/catalogIndex";
import { CATALOG_SORT_OPTIONS, sortCatalog, type CatalogSortOption } from "@/lib/catalog/catalogSort";
import { useDebounce } from "@/hooks/useDebounce";
import { useIncrementalList } from "@/hooks/useIncrementalList";
import { CardDetailModal } from "@/components/CardDetailModal";
import { CatalogCardTile, type TileOrigin } from "@/features/gallery/CatalogCardTile";
import { CardComparisonDrawer } from "@/features/gallery/CardComparisonDrawer";
import { CardComparisonModal } from "@/features/gallery/CardComparisonModal";
import { AdvancedFilterPanel, ActiveFilterChips } from "@/features/gallery/AdvancedFilterPanel";
import { useCardComparison } from "@/features/gallery/useCardComparison";
import { useTiltDelegation } from "@/features/gallery/useTiltDelegation";
import { CatalogFreshnessNote } from "@/features/gallery/CatalogFreshnessNote";
import { countAdvancedFilters, INITIAL_GALLERY_FILTERS, type GalleryFilters } from "@/features/gallery/galleryFilters";

const PAGE_SIZE = 20;

const SELECT_CLASS =
  "h-10 shrink-0 rounded-lg border border-line bg-surface pl-3 pr-8 text-sm text-ink outline-none transition-colors hover:border-line-strong focus:border-accent";

interface CatalogGalleryProps {
  myCards: MyCards;
  /** 공유 링크로 전달된 비교 카드 ID (#146) */
  initialCompareIds?: number[];
  /** 질문형 추천 결과의 예상 지출로 시뮬레이터 열기 */
  onOpenSimulatorWithSpending?: (spending: SpendingProfile) => void;
}

// 질문형 추천 창은 누를 때만 내려받아 첫 화면 용량을 늘리지 않습니다.
const loadQuickRecommend = () => import("@/features/quick-recommend/QuickRecommendModal");
const QuickRecommendModal = lazy(() => loadQuickRecommend().then((m) => ({ default: m.QuickRecommendModal })));

/** 카드 갤러리: 전체 카탈로그 검색·필터·정렬, 카드 상세와 최대 3장 비교 */
export function CatalogGallery({ myCards, initialCompareIds, onOpenSimulatorWithSpending }: CatalogGalleryProps) {
  const [filters, setFilters] = useState<GalleryFilters>(INITIAL_GALLERY_FILTERS);
  const [isQuickRecommendOpen, setIsQuickRecommendOpen] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [selected, setSelected] = useState<CatalogEntry | null>(null);
  const [selectedOrigin, setSelectedOrigin] = useState<TileOrigin | null>(null);
  const handleSelect = useCallback((entry: CatalogEntry, origin?: TileOrigin) => {
    setSelectedOrigin(origin ?? null);
    setSelected(entry);
  }, []);
  const advancedCounts = useMemo(() => getAdvancedFilterCounts(), []);
  const [initialCompareCards] = useState(() =>
    (initialCompareIds ?? [])
      .map((id) => getDefaultCatalogIndex().cardMap.get(id))
      .filter((entry): entry is CatalogEntry => Boolean(entry)),
  );
  const comparison = useCardComparison(initialCompareCards);
  const tilt = useTiltDelegation();
  // 카드 타일은 memo로 감싸져 있으므로, 검색어 입력마다 모든 타일이 다시 그려지지 않도록 핸들러를 고정합니다.
  const { toggle: toggleMyCardId } = myCards;
  const toggleMyCard = useCallback((entry: CatalogEntry) => toggleMyCardId(entry.sourceId), [toggleMyCardId]);

  // 단축키(App)에서 보내는 비교 창 열기/닫기 요청
  useEffect(() => {
    const handleToggleCompare = () => (comparison.isModalOpen ? comparison.closeModal() : comparison.openModal());
    window.addEventListener("card-tracker:toggle-compare", handleToggleCompare);
    return () => window.removeEventListener("card-tracker:toggle-compare", handleToggleCompare);
  }, [comparison]);

  const debouncedQuery = useDebounce(filters.query, 300);
  const { issuer, type, hideInsufficient, showDiscontinued, benefitCategories, categoryMatch, maxAnnualFee, performance } = filters;
  const filtered = useMemo(
    () =>
      searchCatalogIndexed({
        query: debouncedQuery,
        issuer: issuer || undefined,
        type: type || undefined,
        hideInsufficient,
        hideDiscontinued: !showDiscontinued,
        benefitCategories,
        benefitCategoryMatch: categoryMatch,
        maxAnnualFee,
        performance,
      }),
    [debouncedQuery, issuer, type, hideInsufficient, showDiscontinued, benefitCategories, categoryMatch, maxAnnualFee, performance],
  );
  const sorted = useMemo(() => sortCatalog(filtered, filters.sort), [filtered, filters.sort]);

  const { visibleCount, hasMore, showMore, reset: resetPaging, sentinelRef } = useIncrementalList(sorted.length, PAGE_SIZE);
  const visible = sorted.slice(0, visibleCount);

  /** 조건이 바뀌면 목록을 처음 묶음부터 다시 보여 줍니다. */
  const updateFilters = (patch: Partial<GalleryFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    resetPaging();
  };
  // 정렬은 초기화하지 않습니다.
  const resetFilters = () => updateFilters({ ...INITIAL_GALLERY_FILTERS, sort: filters.sort });

  const advancedActiveCount = countAdvancedFilters(filters);
  const hasActiveFilter = Boolean(
    filters.query || issuer || type || hideInsufficient || showDiscontinued || advancedActiveCount > 0,
  );

  return (
    <section className="flex flex-col gap-4">
      <button
        type="button"
        data-testid="open-quick-recommend"
        onClick={() => setIsQuickRecommendOpen(true)}
        // 누르기 직전(마우스를 올리거나 포커스할 때) 미리 받아 두면 창이 바로 열립니다.
        onPointerEnter={() => void loadQuickRecommend()}
        onFocus={() => void loadQuickRecommend()}
        className="group flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-left transition-colors hover:border-accent"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-ink">
          <Sparkles className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="text-[15px] font-bold text-ink">질문으로 카드 추천받기</span>
          <span className="text-[13px] text-ink-subtle">어떤 카드가 맞을지 모르겠다면, 질문 4개에 답하고 추천 3장을 받아 보세요</span>
        </span>
        <ChevronRight
          className="ml-auto h-5 w-5 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </button>

      <div className="flex flex-col gap-2.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink-subtle"
            aria-hidden="true"
          />
          <input
            id="catalog-search-input"
            data-testid="catalog-search-input"
            aria-keyshortcuts="/"
            type="text"
            value={filters.query}
            onChange={(e) => updateFilters({ query: e.target.value })}
            placeholder="카드 이름 또는 카드사로 검색"
            className="h-12 w-full rounded-xl border border-line bg-surface pl-11 pr-11 text-[15px] text-ink outline-none transition-colors placeholder:text-ink-subtle hover:border-line-strong focus:border-accent"
          />
          {filters.query && (
            <button
              type="button"
              aria-label="검색어 초기화"
              onClick={() => updateFilters({ query: "" })}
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
            onChange={(e) => updateFilters({ issuer: e.target.value })}
            className={SELECT_CLASS}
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
            onChange={(e) => updateFilters({ type: e.target.value })}
            className={SELECT_CLASS}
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
            value={filters.sort}
            onChange={(e) => updateFilters({ sort: e.target.value as CatalogSortOption })}
            className={SELECT_CLASS}
          >
            {CATALOG_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => updateFilters({ hideInsufficient: !hideInsufficient })}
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
            onClick={() => updateFilters({ showDiscontinued: !showDiscontinued })}
            aria-pressed={showDiscontinued}
            className={`flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors ${
              showDiscontinued
                ? "border-accent bg-accent-soft text-accent-ink"
                : "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink"
            }`}
          >
            {showDiscontinued && <Check className="h-4 w-4" aria-hidden="true" strokeWidth={2.5} />}
            단종 카드 포함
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

        {showAdvanced && <AdvancedFilterPanel filters={filters} counts={advancedCounts} onChange={updateFilters} />}

        <ActiveFilterChips filters={filters} onChange={updateFilters} />
      </div>

      <div className="flex items-baseline justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <p className="text-sm text-ink-subtle" aria-live="polite" data-testid="catalog-result-count">
            총 <span className="num font-semibold text-ink">{filtered.length.toLocaleString()}</span>개 카드
            {hideInsufficient && <span className="ml-1">(연회비·혜택 정보가 없는 카드 제외)</span>}
            {!showDiscontinued && <span className="ml-1">· 단종 카드 제외</span>}
          </p>
          <CatalogFreshnessNote />
        </div>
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
          {/* 카드 이미지 기울기는 카드마다가 아니라 목록 전체에서 한 번만 감시합니다 */}
          <div
            onPointerMove={tilt.onPointerMove}
            onPointerLeave={tilt.onPointerLeave}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4"
          >
            {visible.map((entry) => (
              <CatalogCardTile
                key={entry.sourceId}
                entry={entry}
                onSelect={handleSelect}
                inMyCards={myCards.has(entry.sourceId)}
                onToggleMyCards={toggleMyCard}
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
                onClick={showMore}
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
        originRect={selectedOrigin}
        onClose={() => setSelected(null)}
        inMyCards={selected ? myCards.has(selected.sourceId) : false}
        onToggleMyCards={toggleMyCard}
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
        onToggleMyCards={toggleMyCard}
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
      {isQuickRecommendOpen && (
        <Suspense fallback={null}>
          <QuickRecommendModal
            myCards={myCards}
            onClose={() => setIsQuickRecommendOpen(false)}
            onOpenSimulator={(spending) => {
              setIsQuickRecommendOpen(false);
              onOpenSimulatorWithSpending?.(spending);
            }}
          />
        </Suspense>
      )}
    </section>
  );
}
