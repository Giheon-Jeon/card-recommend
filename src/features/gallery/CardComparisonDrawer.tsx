import { useState } from "react";
import { X } from "lucide-react";
import * as m from "motion/react-m";
import { AnimatePresence } from "motion/react";
import type { CatalogEntry } from "@/types/catalog";
import { MAX_COMPARE_COUNT } from "@/features/gallery/useCardComparison";

interface CardComparisonDrawerProps {
  selectedCards: CatalogEntry[];
  onRemoveCard: (sourceId: number) => void;
  onClear: () => void;
  onOpenModal: () => void;
}

function MiniCardThumbnail({
  card,
  onRemove,
}: {
  card: CatalogEntry;
  onRemove: (sourceId: number) => void;
}) {
  const [imgError, setImgError] = useState(false);
  const showImage = card.imageUrl && !imgError;

  return (
    <m.div
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.85 }}
      transition={{ type: "spring", stiffness: 500, damping: 32 }}
      className="flex shrink-0 items-center gap-2 rounded-lg border border-line bg-surface py-1.5 pl-1.5 pr-1"
    >
      <div className="flex h-8 w-12 shrink-0 items-center justify-center rounded bg-sunken p-0.5">
        {showImage ? (
          <img
            src={card.imageUrl}
            alt=""
            onError={() => setImgError(true)}
            className="h-full w-auto object-contain"
          />
        ) : (
          <span className="text-[10px] font-semibold text-ink-subtle">카드</span>
        )}
      </div>
      <p className="max-w-[110px] truncate text-[13px] font-semibold text-ink sm:max-w-[150px]" title={card.name}>
        {card.name}
      </p>
      <button
        type="button"
        onClick={() => onRemove(card.sourceId)}
        aria-label={`${card.name} 비교함에서 제거`}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-subtle transition-colors hover:bg-sunken hover:text-ink"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </m.div>
  );
}

/** 비교함: 카드를 담으면 화면 아래에서 올라오고, 모두 비우면 내려갑니다. */
export function CardComparisonDrawer(props: CardComparisonDrawerProps) {
  return (
    <AnimatePresence>
      {props.selectedCards.length > 0 && <DrawerPanel key="compare-drawer" {...props} />}
    </AnimatePresence>
  );
}

function DrawerPanel({ selectedCards, onRemoveCard, onClear, onOpenModal }: CardComparisonDrawerProps) {
  const emptySlotsCount = Math.max(0, MAX_COMPARE_COUNT - selectedCards.length);
  const canCompare = selectedCards.length >= 2;

  return (
    <m.aside
      initial={{ y: "110%" }}
      animate={{ y: 0 }}
      exit={{ y: "110%" }}
      transition={{ type: "spring", stiffness: 420, damping: 38 }}
      aria-label="카드 비교 서랍"
      aria-live="polite"
      className="fixed inset-x-0 bottom-[var(--tabbar-h)] z-40 border-t border-line bg-paper/95 px-4 py-3 shadow-[0_-6px_20px_rgb(0_0_0/0.08)] backdrop-blur-md sm:px-6"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex items-center justify-between gap-3 sm:w-44 sm:shrink-0 sm:flex-col sm:items-start sm:gap-0.5">
          <p className="text-sm font-bold text-ink">
            카드 비교함 <span className="num text-ink-subtle">({selectedCards.length}/{MAX_COMPARE_COUNT})</span>
          </p>
          <p className="text-xs text-ink-subtle">
            {canCompare ? "카드를 비교할 준비가 되었습니다." : "비교하려면 1장 이상 더 담아주세요."}
          </p>
        </div>

        <div className="flex flex-1 items-center gap-2 relative overflow-x-auto">
          <AnimatePresence initial={false}>
            {selectedCards.map((card) => (
              <MiniCardThumbnail key={card.sourceId} card={card} onRemove={onRemoveCard} />
            ))}
          </AnimatePresence>
          {Array.from({ length: emptySlotsCount }).map((_, idx) => (
            <div
              key={`empty-slot-${idx}`}
              aria-hidden="true"
              className="hidden h-11 w-36 shrink-0 items-center justify-center rounded-lg border border-dashed border-line-strong text-xs text-ink-subtle sm:flex"
            >
              빈 자리
            </div>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onClear}
            className="h-10 rounded-lg px-3 text-sm font-medium text-ink-subtle transition-colors hover:bg-sunken hover:text-ink"
          >
            전체 비우기
          </button>
          <button
            type="button"
            disabled={!canCompare}
            onClick={onOpenModal}
            className="h-10 flex-1 rounded-lg bg-accent px-5 text-sm font-bold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-sunken disabled:text-ink-subtle sm:flex-none"
          >
            비교하기 ({selectedCards.length}종)
          </button>
        </div>
      </div>
    </m.aside>
  );
}
