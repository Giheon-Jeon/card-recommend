import { useRef, useState, type CSSProperties } from "react";
import type { CatalogEntry } from "@/types/catalog";
import { BENEFIT_TYPE_LABELS, formatWon, formatRate } from "@/lib/format";
import { catalogEntryToCard } from "@/lib/catalog/cardConverter";
import { categories, getCategoryLabel, formatPerformanceStandard } from "@/lib/catalog/loadCatalog";
import { useModalBehavior } from "@/hooks/useModalBehavior";
import { useCatalogEntryDetail } from "@/hooks/useCatalogEntryDetail";
import { analyzeBreakEven, estimateMonthlyBenefitFromCard } from "@/lib/benefits/benefitCalculator";
import { getExclusionsForCatalogEntry } from "@/lib/catalog/cardExclusionParser";
import { catalogFetchedAt, formatCatalogDate } from "@/lib/catalog/catalogFreshness";
import { eligibilityRestriction } from "@/lib/catalog/eligibility";
import { MerchantOnlyChip } from "@/components/MerchantOnlyChip";

interface CardDetailModalProps {
  entry: CatalogEntry | null;
  onClose: () => void;
  inMyCards?: boolean;
  onToggleMyCards?: (entry: CatalogEntry) => void;
  monthlyBenefit?: number;
  /** 클릭한 카드의 화면 위치. 주면 창이 그 자리에서 커지며 열립니다. */
  originRect?: { x: number; y: number; width: number; height: number } | null;
}

/**
 * 창이 처음 나타날 때의 위치·크기(.anim-open-from의 CSS 변수).
 * 카드 위치를 알면 거기서, 모르면 제자리에서 살짝 커집니다.
 */
function getOpeningStyle(origin: CardDetailModalProps["originRect"]): CSSProperties | undefined {
  if (!origin || typeof window === "undefined") return undefined;
  return {
    "--from-scale": Math.min(0.8, Math.max(0.3, origin.width / 512)),
    "--from-x": `${Math.round(origin.x + origin.width / 2 - window.innerWidth / 2)}px`,
    "--from-y": `${Math.round(origin.y + origin.height / 2 - window.innerHeight / 2)}px`,
  } as CSSProperties;
}

export function CardDetailModal({
  entry,
  onClose,
  inMyCards = false,
  onToggleMyCards = () => {},
  monthlyBenefit,
  originRect = null,
}: CardDetailModalProps) {
  const [prevEntry, setPrevEntry] = useState(entry);
  const [imgError, setImgError] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useModalBehavior(dialogRef, entry !== null, onClose);

  if (entry !== prevEntry) {
    setPrevEntry(entry);
    setImgError(false);
  }

  // 연회비 상세 문구(annualFeeText)만 지연 로드되는 상세 청크에서 비동기로 옵니다.
  // 혜택 금액 계산(parsedCard)에는 쓰지 않는 순수 표시용 텍스트라, 늦게 도착해도
  // 이미 보여준 금액이 바뀌는 일은 없습니다.
  const { detail: entryDetail, loading: detailLoading } = useCatalogEntryDetail(entry?.sourceId ?? null);

  const parsedCard = entry ? catalogEntryToCard(entry) : null;
  const benefits = parsedCard?.tiers[0]?.benefits ?? [];
  const exclusionResult = entry ? getExclusionsForCatalogEntry(entry) : null;

  const effectiveMonthlyBenefit =
    monthlyBenefit ?? (parsedCard ? estimateMonthlyBenefitFromCard(parsedCard) : 0);
  const bepAnalysis = entry
    ? analyzeBreakEven(effectiveMonthlyBenefit, entry.annualFee || 0)
    : null;

  if (!entry) return null;
  const showImage = entry.imageUrl && !imgError;

  return (
    <dialog
      ref={dialogRef}
      open
      aria-modal="true"
      aria-labelledby="card-modal-title"
      className="fixed inset-0 z-50 m-0 flex h-full w-full max-h-none max-w-none items-center justify-center border-none bg-transparent p-4 animate-[fadeIn_0.15s_ease-out]"
    >
      <button
        type="button"
        aria-label="대화상자 닫기"
        aria-hidden="true"
        tabIndex={-1}
        onClick={onClose}
        className="fixed inset-0 h-full w-full bg-slate-900/50 backdrop-blur-sm -z-10 cursor-default border-none"
      />
      <div
        style={getOpeningStyle(originRect)}
        className="anim-open-from relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-surface dark:border dark:border-slate-800 shadow-2xl"
      >
        <div className="relative flex items-center justify-center bg-sunken px-6 py-8">
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-surface/80 text-ink-subtle shadow-sm transition hover:bg-white dark:hover:bg-slate-700 hover:text-ink"
          >
            ✕
          </button>
          {showImage ? (
            <img
              src={entry.imageUrl}
              alt={entry.name}
              onError={() => setImgError(true)}
              className="max-h-40 w-auto object-contain drop-shadow-lg"
            />
          ) : (
            <div className="flex h-32 w-52 items-center justify-center rounded-xl bg-surface text-sm font-medium text-ink-subtle">
              이미지 없음
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4 p-6">
          <div>
            <p className="text-sm font-medium text-accent-ink">{entry.issuer || "카드사 미상"}</p>
            <h2 id="card-modal-title" className="mt-1 text-xl font-bold text-ink">{entry.name}</h2>
            {entry.discontinued && (
              <p className="mt-2 rounded-lg bg-sunken px-3 py-2 text-[13px] text-ink-muted" data-testid="discontinued-notice">
                단종된 카드라 새로 발급받을 수 없어요. 이미 가지고 있다면 내 카드에 담아 계속 비교할 수 있습니다.
              </p>
            )}
            {eligibilityRestriction(entry) && (
              <p className="mt-2 rounded-lg bg-sunken px-3 py-2 text-[13px] text-ink-muted" data-testid="eligibility-notice">
                {eligibilityRestriction(entry)} 카드라 "전체 카드 추천"에서는 빼고 계산해요. 대상이라면 내 카드에 담아 비교할 수 있습니다.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-xl bg-sunken p-4 text-sm">
            <div>
              <p className="text-xs text-ink-subtle">카드 종류</p>
              <p className="mt-0.5 font-medium text-ink">{entry.category || "정보 없음"}</p>
            </div>
            <div>
              <p className="text-xs text-ink-subtle">연회비</p>
              <p className="mt-0.5 font-medium text-ink">
                {entry.annualFee !== undefined ? formatWon(entry.annualFee) : "정보 없음"}
              </p>
            </div>
            <div>
              <p className="text-xs text-ink-subtle">실적 기준</p>
              <p className="mt-0.5 font-medium text-ink">{formatPerformanceStandard(entry)}</p>
            </div>
            <div>
              <p className="text-xs text-ink-subtle">출처 링크</p>
              <p className="mt-0.5 font-medium text-accent-ink">
                <a href={entry.sourceUrl} target="_blank" rel="noreferrer" className="hover:underline">
                  카드고릴라 제공 ↗
                </a>
              </p>
              {catalogFetchedAt && (
                <p className="mt-0.5 text-[11px] text-ink-subtle">{formatCatalogDate(catalogFetchedAt)} 기준</p>
              )}
            </div>
            {detailLoading ? (
              <div className="col-span-2" data-testid="annual-fee-text-loading">
                <p className="text-xs text-ink-subtle">연회비 상세</p>
                <p className="mt-0.5 text-ink-subtle">불러오는 중…</p>
              </div>
            ) : (
              entryDetail?.annualFeeText && (
                <div className="col-span-2">
                  <p className="text-xs text-ink-subtle">연회비 상세</p>
                  <p className="mt-0.5 font-medium text-ink">{entryDetail.annualFeeText}</p>
                </div>
              )
            )}
          </div>

          {bepAnalysis && (
            <section
              aria-label="연간 순혜택 및 연회비 회수 분기점 지표"
              className="flex flex-col gap-2.5 rounded-xl border border-line bg-surface p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-indigo-900 dark:text-indigo-300 flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full bg-indigo-500"></span>
                  실질 가치 & 손익분기점 분석
                </span>
                <span className="text-[11px] text-ink-subtle">
                  월 예상 혜택: {formatWon(bepAnalysis.monthlyBenefit)} 기준
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {/* 1. 연간 순혜택 */}
                <div className="flex flex-col rounded-lg bg-surface/90 p-2.5 shadow-xs border border-line">
                  <span className="text-[11px] font-medium text-ink-subtle">연간 예상 순혜택</span>
                  <span
                    className={`mt-1 text-base font-extrabold ${
                      bepAnalysis.annualNetBenefit >= 0
                        ? "text-gain"
                        : "text-cost"
                    }`}
                  >
                    {formatWon(bepAnalysis.annualNetBenefit)}
                  </span>
                  <span className="mt-0.5 text-[10px] text-ink-subtle">
                    {bepAnalysis.annualFee > 0
                      ? `연 혜택 ${formatWon(bepAnalysis.annualBenefit)} - 연회비 ${formatWon(bepAnalysis.annualFee)}`
                      : "연회비 없음 (100% 순혜택)"}
                  </span>
                </div>

                {/* 2. 연회비 회수 시점 */}
                <div className="flex flex-col rounded-lg bg-surface/90 p-2.5 shadow-xs border border-line">
                  <span className="text-[11px] font-medium text-ink-subtle">연회비 회수 시점</span>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-bold ${
                        bepAnalysis.isImmediate
                          ? "bg-emerald-100 text-gain dark:bg-emerald-950/80"
                          : bepAnalysis.breakEvenMonths !== null && bepAnalysis.breakEvenMonths < 1
                          ? "bg-accent-soft text-accent-ink"
                          : bepAnalysis.isRecoverable
                          ? "bg-sky-100 text-sky-700 dark:bg-sky-950/80 dark:text-sky-300"
                          : "bg-rose-100 text-cost dark:bg-rose-950/80"
                      }`}
                    >
                      {bepAnalysis.breakEvenText}
                    </span>
                  </div>
                  <span className="mt-0.5 text-[10px] text-ink-subtle">
                    {bepAnalysis.isImmediate
                      ? "첫 달부터 순수 혜택"
                      : bepAnalysis.isRecoverable
                      ? "이후 연간 순수익 구간"
                      : "혜택이 연회비에 미달"}
                  </span>
                </div>
              </div>
            </section>
          )}

          {exclusionResult && exclusionResult.allExclusions.length > 0 && (
            <section
              aria-label="실적 및 혜택 제외 항목 안내"
              data-testid="card-exclusions-section"
              className="flex flex-col gap-2 rounded-xl border border-amber-200/80 bg-mark-soft/50 p-3.5 dark:border-amber-900/40"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="flex h-2 w-2 rounded-full bg-amber-500" />
                  <span className="text-xs font-bold text-amber-900 dark:text-amber-300">
                    실적 산정 및 혜택 제외 주의 항목
                  </span>
                </div>
                <span className="text-[10px] text-mark-ink/80">
                  {exclusionResult.detectedExclusions.length > 0
                    ? "카드 상품 명시 조건"
                    : "표준 약관 공통 기준"}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {exclusionResult.allExclusions.map((item) => {
                  const isDetected = exclusionResult.detectedExclusions.some((d) => d.id === item.id);
                  return (
                    <span
                      key={item.id}
                      data-testid={`exclusion-badge-${item.id}`}
                      title={item.description}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                        item.warningLevel === "high"
                          ? isDetected
                            ? "border border-rose-300/80 bg-rose-100 text-rose-800 dark:border-rose-800/80 dark:bg-rose-950/70 dark:text-rose-200"
                            : "border border-amber-300/80 bg-amber-100 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-200"
                          : "border border-line bg-surface text-ink-muted"
                      }`}
                    >
                      {item.shortLabel}
                      {item.warningLevel === "high" && <span className="text-[10px]">⚠️</span>}
                    </span>
                  );
                })}
              </div>

              <p className="text-[11px] leading-relaxed text-mark-ink/90">
                ※ 세금, 공과금, 아파트관리비, 상품권(상테크) 등은 전월 실적 합산 및 혜택 제공에서 제외되므로 소비 입력 시 유의하세요.
              </p>
            </section>
          )}

          {entry.benefitSummary && (
            <div>
              <p className="mb-1 text-xs font-semibold text-ink-subtle">혜택 요약</p>
              <p className="text-sm leading-relaxed text-ink-muted">{entry.benefitSummary}</p>
            </div>
          )}

          {benefits.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-ink-subtle">실적 구간별 혜택표</p>
                <span className="text-[11px] font-medium text-ink-subtle">
                  전월실적: {formatPerformanceStandard(entry)}
                </span>
              </div>
              <div className="relative overflow-x-auto rounded-xl border border-line">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-line bg-sunken font-semibold text-ink-subtle">
                    <tr>
                      <th className="px-3 py-2">혜택 항목</th>
                      <th className="px-3 py-2">구분</th>
                      <th className="px-3 py-2">할인·적립률</th>
                      <th className="px-3 py-2 text-right">월 한도</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line bg-surface text-ink-muted">
                    {benefits.map((b, idx) => (
                      <tr key={idx} className="hover:bg-sunken/50">
                        <td className="px-3 py-2 font-medium text-ink">
                          <span className="inline-flex flex-wrap items-center gap-1">
                            {getCategoryLabel(categories, b.category)}
                            {b.merchants?.length ? <MerchantOnlyChip merchants={b.merchants} /> : null}
                          </span>
                          {b.description && (
                            <span className="block max-w-[170px] truncate text-[11px] font-normal text-ink-subtle">
                              {b.description}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <span className="inline-flex rounded bg-sunken px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
                            {BENEFIT_TYPE_LABELS[b.type]}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-semibold text-accent-ink">
                          {formatRate(b.rate)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {b.capPerMonth ? formatWon(b.capPerMonth) : "무제한"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => onToggleMyCards(entry)}
              className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-semibold transition cursor-pointer ${
                inMyCards
                  ? "bg-cost-soft text-cost hover:bg-rose-100 dark:hover:bg-rose-900/50"
                  : "bg-indigo-600 text-white hover:bg-indigo-700"
              }`}
            >
              {inMyCards ? "내 카드에서 제거" : "내 카드에 추가"}
            </button>
            <a
              href={entry.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-line px-4 py-2.5 text-sm font-semibold text-ink-muted transition hover:border-indigo-300 dark:hover:border-indigo-500 hover:text-accent-ink"
            >
              상세보기 ↗
            </a>
          </div>
        </div>
      </div>
    </dialog>
  );
}
