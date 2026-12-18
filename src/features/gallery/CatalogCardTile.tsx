import { memo, useState } from "react";
import { Check, GitCompareArrows, Plus } from "lucide-react";
import type { CatalogEntry } from "@/types/catalog";
import { formatWon } from "@/lib/format";
import { splitBenefitSummary } from "@/lib/catalog/loadCatalog";
import { revealOnScroll } from "@/features/gallery/revealOnScroll";
import { eligibilityRestriction } from "@/lib/catalog/eligibility";

/** 상세 창이 카드 자리에서 커지며 열리도록 넘겨주는 카드의 화면 위치 */
export interface TileOrigin {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CatalogCardTileProps {
  entry: CatalogEntry;
  onSelect: (entry: CatalogEntry, origin?: TileOrigin) => void;
  inMyCards: boolean;
  onToggleMyCards: (entry: CatalogEntry) => void;
  isCompared?: boolean;
  onToggleCompare?: (entry: CatalogEntry) => void;
}

const VISIBLE_BENEFITS = 3;
export const CatalogCardTile = memo(function CatalogCardTile({
  entry,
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
  const restriction = eligibilityRestriction(entry);
  // 담기 상태가 바뀔 때만 아이콘이 튀어나오게 합니다. (처음 그릴 때는 그대로)
  const [prevInMyCards, setPrevInMyCards] = useState(inMyCards);
  const [toggleCount, setToggleCount] = useState(0);
  if (prevInMyCards !== inMyCards) {
    setPrevInMyCards(inMyCards);
    setToggleCount((n) => n + 1);
  }

  return (
    <article
      // 처음 화면에 들어올 때 한 번 아래에서 떠오릅니다. 같은 줄은 왼쪽부터 차례로(CSS의 nth-child).
      ref={revealOnScroll}
      style={{ contentVisibility: "auto", containIntrinsicSize: "320px" }}
      className={`reveal-on-scroll flex flex-col overflow-hidden rounded-xl border bg-surface transition-[border-color,box-shadow] duration-200 hover:shadow-[0_10px_28px_-12px_rgb(0_0_0/0.25)] ${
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
        {/* data-tilt: 갤러리의 기울기 감시 장치(useTiltDelegation)가 이 영역을 찾아 CSS 변수를 씁니다 */}
        <div
          data-tilt
          className="flex aspect-[1.586/1] w-28 shrink-0 items-center justify-center rounded-lg bg-sunken p-2 sm:w-full sm:rounded-none sm:p-6"
        >
          {showImage ? (
            <span className="tilt-card relative inline-flex h-full max-h-32 items-center">
              <img
                src={entry.imageUrl}
                alt=""
                loading="lazy"
                onError={() => setImgError(true)}
                className="h-full max-h-32 w-auto object-contain drop-shadow-[0_6px_10px_rgb(0_0_0/0.18)]"
              />
              {/* 광택: 마우스 위치를 따라 움직이는 빛 */}
              <span
                aria-hidden="true"
                className="tilt-glare pointer-events-none absolute inset-0 rounded-[7%] mix-blend-soft-light"
              />
            </span>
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
              {entry.discontinued && (
                <span className="shrink-0 rounded bg-sunken px-1 text-[11px] leading-4 font-semibold text-ink-muted">
                  단종
                </span>
              )}
              {restriction && (
                <span
                  className="shrink-0 rounded bg-sunken px-1 text-[11px] leading-4 font-semibold text-ink-muted"
                  title={restriction}
                >
                  대상 한정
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
            <button
              type="button"
              aria-pressed={isCompared}
              aria-label={isCompared ? `${entry.name} 비교함에서 제외` : `${entry.name} 비교함에 담기`}
              title={isCompared ? "비교함에서 빼기" : "비교함에 담기"}
              onClick={() => onToggleCompare(entry)}
              className={`flex h-8 items-center gap-1 rounded-md px-2 text-[13px] font-medium transition-[color,background-color,transform] active:scale-[0.92] ${
                isCompared ? "bg-mark-soft text-mark-ink" : "text-ink-subtle hover:bg-sunken hover:text-ink"
              }`}
            >
              <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
              <span>{isCompared ? "비교 중" : "비교"}</span>
            </button>
          )}

          <button
            type="button"
            aria-pressed={inMyCards}
            aria-label={inMyCards ? `${entry.name} 내 카드에서 제거` : `${entry.name} 내 카드에 추가`}
            title={inMyCards ? "내 카드에서 빼기" : "내 카드에 담기"}
            onClick={() => onToggleMyCards(entry)}
            className={`flex h-8 items-center gap-1 rounded-md px-2 text-[13px] font-semibold transition-[color,background-color,transform] active:scale-[0.92] ${
              inMyCards
                ? "bg-accent-soft text-accent-ink"
                : "text-ink-subtle hover:bg-sunken hover:text-ink"
            }`}
          >
            {/* 담을 때 체크 표시가 회전하며 톡 튀어나옵니다 */}
            <span
              key={toggleCount}
              aria-hidden="true"
              className={`flex h-4 w-4 items-center justify-center ${
                toggleCount === 0 ? "" : inMyCards ? "anim-icon-pop" : "anim-icon-pop-reverse"
              }`}
            >
              {inMyCards ? <Check className="h-4 w-4" strokeWidth={2.5} /> : <Plus className="h-4 w-4" />}
            </span>
            <span>{inMyCards ? "담음" : "담기"}</span>
          </button>
        </div>
      </div>
    </article>
  );
});
