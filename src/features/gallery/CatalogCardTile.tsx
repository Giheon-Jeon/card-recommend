import { memo, useState, type PointerEvent } from "react";
import { Check, GitCompareArrows, Plus } from "lucide-react";
import * as m from "motion/react-m";
import { AnimatePresence, useMotionTemplate, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import type { CatalogEntry } from "@/types/catalog";
import { formatWon } from "@/lib/format";
import { splitBenefitSummary } from "@/lib/catalog/loadCatalog";

/** 상세 창이 카드 자리에서 커지며 열리도록 넘겨주는 카드의 화면 위치 */
export interface TileOrigin {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CatalogCardTileProps {
  entry: CatalogEntry;
  /** 목록에서의 순서. 같은 줄의 카드가 차례로 나타나도록 지연 시간에 씁니다. */
  index?: number;
  onSelect: (entry: CatalogEntry, origin?: TileOrigin) => void;
  inMyCards: boolean;
  onToggleMyCards: (entry: CatalogEntry) => void;
  isCompared?: boolean;
  onToggleCompare?: (entry: CatalogEntry) => void;
}

const VISIBLE_BENEFITS = 3;
/** 마우스를 따라 기울어지는 최대 각도(도) */
const MAX_TILT = 9;
const TILT_SPRING = { stiffness: 260, damping: 22, mass: 0.6 };

/**
 * 카드 이미지가 마우스 위치를 따라 살짝 기울고, 빛이 비친 듯한 광택이 따라다닙니다.
 * 터치·펜 입력과 "동작 줄이기" 설정에서는 움직이지 않습니다.
 */
function useCardTilt() {
  const reduceMotion = useReducedMotion();
  const rotateX = useSpring(0, TILT_SPRING);
  const rotateY = useSpring(0, TILT_SPRING);
  const glareX = useMotionValue(50);
  const glareY = useMotionValue(50);
  const glareOpacity = useSpring(0, { stiffness: 200, damping: 30 });
  const glare = useMotionTemplate`radial-gradient(circle at ${glareX}% ${glareY}%, rgb(255 255 255 / 0.45), transparent 60%)`;

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (reduceMotion || event.pointerType !== "mouse") return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    rotateY.set((px - 0.5) * 2 * MAX_TILT);
    rotateX.set(-(py - 0.5) * 2 * MAX_TILT);
    glareX.set(px * 100);
    glareY.set(py * 100);
    glareOpacity.set(1);
  };

  const onPointerLeave = () => {
    rotateX.set(0);
    rotateY.set(0);
    glareOpacity.set(0);
  };

  return { rotateX, rotateY, glare, glareOpacity, onPointerMove, onPointerLeave };
}

export const CatalogCardTile = memo(function CatalogCardTile({
  entry,
  index = 0,
  onSelect,
  inMyCards,
  onToggleMyCards,
  isCompared = false,
  onToggleCompare,
}: CatalogCardTileProps) {
  const [imgError, setImgError] = useState(false);
  const showImage = entry.imageUrl && !imgError;
  const benefits = splitBenefitSummary(entry.benefitSummary);
  const hiddenCount = Math.max(0, benefits.length - VISIBLE_BENEFITS);
  const tilt = useCardTilt();

  return (
    <m.article
      style={{ contentVisibility: "auto", containIntrinsicSize: "320px" }}
      // 스크롤해 화면에 들어올 때 아래에서 떠오르듯 나타납니다. 같은 줄은 왼쪽부터 차례로.
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.4, delay: (index % 4) * 0.06 }}
      className={`flex flex-col overflow-hidden rounded-xl border bg-surface transition-[border-color,box-shadow] duration-200 hover:shadow-[0_10px_28px_-12px_rgb(0_0_0/0.25)] ${
        isCompared ? "border-mark ring-1 ring-mark" : "border-line hover:border-line-strong"
      }`}
    >
      <button
        type="button"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          onSelect(entry, { x: rect.x, y: rect.y, width: rect.width, height: rect.height });
        }}
        className="group flex flex-1 flex-row gap-4 p-3 text-left sm:flex-col sm:gap-0 sm:p-0"
        aria-label={`${entry.name} 상세 정보 보기`}
      >
        {/* 카드 이미지 트레이: 화면의 색은 실제 카드 이미지가 담당 */}
        <div
          onPointerMove={tilt.onPointerMove}
          onPointerLeave={tilt.onPointerLeave}
          className="flex aspect-[1.586/1] w-28 shrink-0 items-center justify-center rounded-lg bg-sunken p-2 sm:w-full sm:rounded-none sm:p-6"
        >
          {showImage ? (
            <m.span
              style={{ rotateX: tilt.rotateX, rotateY: tilt.rotateY, transformPerspective: 700 }}
              className="relative inline-flex h-full max-h-32 items-center"
            >
              <img
                src={entry.imageUrl}
                alt=""
                loading="lazy"
                onError={() => setImgError(true)}
                className="h-full max-h-32 w-auto object-contain drop-shadow-[0_6px_10px_rgb(0_0_0/0.18)] transition-[filter] duration-300 group-hover:drop-shadow-[0_14px_18px_rgb(0_0_0/0.22)]"
              />
              {/* 광택: 마우스 위치를 따라 움직이는 빛 */}
              <m.span
                aria-hidden="true"
                style={{ background: tilt.glare, opacity: tilt.glareOpacity }}
                className="pointer-events-none absolute inset-0 rounded-[7%] mix-blend-soft-light"
              />
            </m.span>
          ) : (
            <span className="text-xs font-medium text-ink-subtle">이미지 없음</span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:px-4 sm:pt-4">
          <div>
            <p className="flex items-center gap-1.5 text-[13px] text-ink-subtle">
              <span className="truncate">{entry.issuer || "카드사 미상"}</span>
              {entry.category && (
                <span className="shrink-0 rounded border border-line px-1 text-[11px] leading-4 font-medium">
                  {entry.category}
                </span>
              )}
            </p>
            <h3 className="mt-0.5 line-clamp-2 text-[15px] font-semibold leading-snug text-ink">
              {entry.name}
            </h3>
          </div>

          {benefits.length > 0 ? (
            <ul className="flex flex-col gap-0.5 text-[13px] leading-snug text-ink-muted">
              {benefits.slice(0, VISIBLE_BENEFITS).map((benefit, idx) => (
                <li key={idx} className="truncate">
                  {benefit}
                </li>
              ))}
              {hiddenCount > 0 && <li className="text-ink-subtle">외 {hiddenCount}개 혜택</li>}
            </ul>
          ) : (
            <p className="text-[13px] text-ink-subtle">등록된 혜택 요약이 없습니다.</p>
          )}
        </div>
      </button>

      <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2 sm:mx-4 sm:mt-3 sm:px-0">
        <p className="text-[13px] text-ink-subtle">
          연회비{" "}
          <span className="num font-semibold text-ink">
            {entry.annualFee !== undefined ? formatWon(entry.annualFee) : "정보 없음"}
          </span>
        </p>

        <div className="flex items-center gap-1">
          {onToggleCompare && (
            <m.button
              type="button"
              whileTap={{ scale: 0.92 }}
              aria-pressed={isCompared}
              aria-label={isCompared ? `${entry.name} 비교함에서 제외` : `${entry.name} 비교함에 담기`}
              title={isCompared ? "비교함에서 빼기" : "비교함에 담기"}
              onClick={() => onToggleCompare(entry)}
              className={`flex h-8 items-center gap-1 rounded-md px-2 text-[13px] font-medium transition-colors ${
                isCompared ? "bg-mark-soft text-mark-ink" : "text-ink-subtle hover:bg-sunken hover:text-ink"
              }`}
            >
              <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
              <span>{isCompared ? "비교 중" : "비교"}</span>
            </m.button>
          )}

          <m.button
            type="button"
            whileTap={{ scale: 0.92 }}
            aria-pressed={inMyCards}
            aria-label={inMyCards ? `${entry.name} 내 카드에서 제거` : `${entry.name} 내 카드에 추가`}
            title={inMyCards ? "내 카드에서 빼기" : "내 카드에 담기"}
            onClick={() => onToggleMyCards(entry)}
            className={`flex h-8 items-center gap-1 rounded-md px-2 text-[13px] font-semibold transition-colors ${
              inMyCards
                ? "bg-accent-soft text-accent-ink"
                : "text-ink-subtle hover:bg-sunken hover:text-ink"
            }`}
          >
            {/* 담을 때 체크 표시가 회전하며 톡 튀어나옵니다 */}
            <span className="relative flex h-4 w-4 items-center justify-center" aria-hidden="true">
              <AnimatePresence initial={false} mode="popLayout">
                <m.span
                  key={inMyCards ? "check" : "plus"}
                  initial={{ scale: 0, rotate: inMyCards ? -90 : 90 }}
                  animate={{ scale: 1, rotate: 0 }}
                  exit={{ scale: 0, opacity: 0 }}
                  transition={{ type: "spring", stiffness: 600, damping: 22 }}
                  className="flex"
                >
                  {inMyCards ? <Check className="h-4 w-4" strokeWidth={2.5} /> : <Plus className="h-4 w-4" />}
                </m.span>
              </AnimatePresence>
            </span>
            <span>{inMyCards ? "담음" : "담기"}</span>
          </m.button>
        </div>
      </div>
    </m.article>
  );
});
