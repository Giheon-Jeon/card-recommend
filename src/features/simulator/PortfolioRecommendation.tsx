import { useState, useMemo } from "react";
import { formatWon } from "@/lib/format";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { getCategoryLabel } from "@/lib/catalog/loadCatalog";
import type { Category } from "@/types/card";
import type { PortfolioResult, PortfolioRecommendation, PortfolioSize } from "@/types/portfolio";
import { useToast } from "@/contexts/useToast";
import { RecommendationShareButton } from "@/features/simulator/RecommendationShareButton";
import { formatPortfolioRecommendationSummary } from "@/lib/share/recommendationShare";
import { StackedBarChart } from "@/components/charts/StackedBarChart";
import type { ChartDataItem } from "@/components/charts/chartTypes";

interface PortfolioRecommendationProps {
  portfolioResult: PortfolioResult;
  categories: Category[];
  myCardIds?: number[];
  onAddCards?: (sourceIds: number[]) => void;
}

const CARD_PALETTE = [
  {
    hex: "#6366F1",
    bg: "bg-indigo-500",
    text: "text-accent-ink",
    badge: "bg-accent-soft text-accent-ink border-line-strong",
    bar: "bg-indigo-500",
  },
  {
    hex: "#8B5CF6",
    bg: "bg-violet-500",
    text: "text-violet-600 dark:text-violet-400",
    badge: "bg-accent-soft text-violet-700 dark:text-violet-300 border-line-strong",
    bar: "bg-violet-500",
  },
  {
    hex: "#10B981",
    bg: "bg-emerald-500",
    text: "text-gain",
    badge: "bg-accent-soft text-gain border-accent/30",
    bar: "bg-emerald-500",
  },
];

export function PortfolioRecommendationView({
  portfolioResult,
  categories,
  myCardIds = [],
  onAddCards,
}: PortfolioRecommendationProps) {
  const toast = useToast();
  const { pair, trio } = portfolioResult;

  // 기본적으로 2장 조합(pair)을 먼저 보여주되, pair가 없고 trio만 있으면 3장 선택
  const [selectedSize, setSelectedSize] = useState<PortfolioSize>(() => (pair ? 2 : 3));
  const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);

  const activePortfolio: PortfolioRecommendation | null =
    selectedSize === 2 ? pair : trio;

  // 카탈로그 ID(catalog-123)에서 숫자 sourceId 추출
  const cardSourceIds = useMemo(() => {
    if (!activePortfolio) return [];
    return activePortfolio.cards
      .map((c) => {
        // catalog-<숫자> 형식만 카탈로그 카드로 인정 (직접 등록한 custom-* 카드의 숫자를 오인하지 않도록)
        const match = /^catalog-(\d+)$/.exec(c.id);
        return match ? parseInt(match[1], 10) : null;
      })
      .filter((id): id is number => id !== null && !Number.isNaN(id));
  }, [activePortfolio]);

  const unaddedSourceIds = useMemo(() => {
    const mySet = new Set(myCardIds);
    return cardSourceIds.filter((id) => !mySet.has(id));
  }, [cardSourceIds, myCardIds]);

  const stackedBarData: ChartDataItem[] = useMemo(() => {
    if (!activePortfolio) return [];
    return activePortfolio.cardAllocations.map((ca, idx) => {
      const palette = CARD_PALETTE[idx % CARD_PALETTE.length];
      const categoryNames = ca.assignedCategories
        .map((catId) => getCategoryLabel(categories, catId))
        .join(", ");

      return {
        id: ca.card.id,
        label: ca.card.name,
        value: ca.monthlyBenefit,
        color: palette.hex,
        sublabel: `${ca.card.issuer} · 담당: ${categoryNames || "기본 혜택"}`,
      };
    });
  }, [activePortfolio, categories]);

  const handleAddAll = () => {
    if (unaddedSourceIds.length === 0) {
      toast.info("추천 조합의 모든 카드가 이미 '내 카드'에 담겨 있습니다.");
      return;
    }

    if (onAddCards) {
      onAddCards(unaddedSourceIds);
      toast.success(`${unaddedSourceIds.length}장의 추천 카드가 '내 카드'에 추가되었습니다.`);
    }
  };

  if (!pair && !trio) {
    return null;
  }

  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-line/80 bg-surface p-6 shadow-sm transition-colors">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-ink">
              최적 다중 카드 포트폴리오 조합
            </h3>
            <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent-ink">
              AI 포트폴리오
            </span>
          </div>
          <p className="mt-1 text-xs text-ink-subtle">
            목적별(교통, 카페, 쇼핑 등)로 카드를 나누어 결제했을 때 월 순혜택을 극대화하는 최적 조합입니다.
          </p>
        </div>

        {/* 조합 크기 선택 탭 (2장 vs 3장) & 공유 버튼 */}
        <div className="no-print flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <div
            role="tablist"
            aria-label="포트폴리오 조합 장수 선택"
            className="inline-flex rounded-xl bg-sunken p-1"
          >
            {pair && (
              <button
                id="portfolio-tab-2"
                type="button"
                role="tab"
                aria-controls="portfolio-tabpanel"
                aria-selected={selectedSize === 2}
                onClick={() => setSelectedSize(2)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                  selectedSize === 2
                    ? "bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-white"
                    : "text-ink-subtle hover:text-ink-muted"
                }`}
              >
                2장 조합
              </button>
            )}
            {trio && (
              <button
                id="portfolio-tab-3"
                type="button"
                role="tab"
                aria-controls="portfolio-tabpanel"
                aria-selected={selectedSize === 3}
                onClick={() => setSelectedSize(3)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                  selectedSize === 3
                    ? "bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-white"
                    : "text-ink-subtle hover:text-ink-muted"
                }`}
              >
                3장 조합
              </button>
            )}
          </div>

          {activePortfolio && (
            <RecommendationShareButton
              onGenerateText={(opts) =>
                formatPortfolioRecommendationSummary(activePortfolio, categories, opts)
              }
              title={`AI 최적 ${activePortfolio.combinationSize}장 카드 포트폴리오 추천 결과`}
              label="조합 복사"
              testId="portfolio-share-btn"
            />
          )}
        </div>
      </div>

      {activePortfolio ? (
        <div
          id="portfolio-tabpanel"
          role="tabpanel"
          aria-labelledby={selectedSize === 2 ? "portfolio-tab-2" : "portfolio-tab-3"}
          className="flex flex-col gap-5"
        >

          {/* 포트폴리오 핵심 지표 배너 */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 rounded-xl border border-line bg-sunken p-5 text-ink">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="rounded bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink-subtle">
                  {activePortfolio.combinationSize}장 포트폴리오 월 순혜택
                </span>
                {activePortfolio.benefitIncreaseVsSingle > 0 && (
                  <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-bold text-accent-ink">
                    +단일 1위 대비 {formatWon(activePortfolio.benefitIncreaseVsSingle)} 추가 이득
                  </span>
                )}
              </div>
              <p className="num text-2xl sm:text-3xl font-bold tracking-tight">
                <AnimatedNumber value={activePortfolio.netMonthlyBenefit} format={formatWon} />
                <span className="text-sm font-normal text-ink-subtle ml-1.5">/ 월</span>
              </p>
              <p className="text-xs text-slate-300">
                월간 총 혜택 {formatWon(activePortfolio.totalMonthlyBenefit)} - 합산 연회비 월 환산{" "}
                {formatWon(Math.round(activePortfolio.totalAnnualFee / 12))}
              </p>
            </div>

            {/* 일괄 담기 버튼 */}
            {onAddCards && (
              <button
                type="button"
                onClick={handleAddAll}
                disabled={unaddedSourceIds.length === 0}
                className={`no-print inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition shadow-sm ${
                  unaddedSourceIds.length > 0
                    ? "bg-indigo-600 text-white hover:bg-indigo-500 active:scale-95"
                    : "bg-surface/10 text-ink-subtle cursor-not-allowed"
                }`}
              >
                {unaddedSourceIds.length > 0 ? (
                  <>
                    <span>💳</span>
                    <span>조합 카드 {unaddedSourceIds.length}장 '내 카드'에 일괄 추가</span>
                  </>
                ) : (
                  <>
                    <span>✓</span>
                    <span>조합 카드 모두 '내 카드'에 담김</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* 카드별 월간 혜택 기여도 순수 SVG 누적 바 차트 */}
          <StackedBarChart
            data={stackedBarData}
            title="카드별 월간 혜택 기여도"
            activeId={hoveredCardId}
            onHoverItem={setHoveredCardId}
          />

          {/* 카테고리별 담당 카드 결제 배분 가이드표 */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-ink-subtle">
              카테고리별 추천 결제 카드 배분표
            </h4>
            <div className="relative overflow-x-auto rounded-xl border border-line/80">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-sunken text-ink-muted">
                  <tr className="border-b border-line">
                    <th scope="col" className="px-3.5 py-2.5 font-semibold">소비 카테고리</th>
                    <th scope="col" className="px-3.5 py-2.5 font-semibold text-right">월 지출액</th>
                    <th scope="col" className="px-3.5 py-2.5 font-semibold">추천 결제 카드</th>
                    <th scope="col" className="px-3.5 py-2.5 font-semibold text-center">적용 혜택률</th>
                    <th scope="col" className="px-3.5 py-2.5 font-semibold text-right">월 예상 혜택</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {activePortfolio.categoryAssignments.map((assignment) => {
                    const cardIndex = activePortfolio.cards.findIndex(
                      (c) => c.id === assignment.assignedCard.id,
                    );
                    const palette = CARD_PALETTE[cardIndex >= 0 ? cardIndex % CARD_PALETTE.length : 0];
                    const isCardHovered = hoveredCardId === assignment.assignedCard.id;

                    return (
                      <tr
                        key={assignment.category}
                        onMouseEnter={() => setHoveredCardId(assignment.assignedCard.id)}
                        onMouseLeave={() => setHoveredCardId(null)}
                        className={`transition-colors ${
                          isCardHovered
                            ? "bg-accent-soft/70"
                            : "hover:bg-sunken/60"
                        }`}
                      >
                        <td className="px-3.5 py-2.5 font-medium text-ink">
                          {getCategoryLabel(categories, assignment.category)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-ink-muted font-mono">
                          {formatWon(assignment.spend)}
                        </td>
                        <td className="px-3.5 py-2.5" aria-label={`추천 카드: ${assignment.assignedCard.issuer} ${assignment.assignedCard.name}`}>
                          <span
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${palette.badge}`}
                          >
                            <span>{assignment.assignedCard.issuer}</span>
                            <span>·</span>
                            <span className="truncate max-w-[120px] sm:max-w-[180px]">
                              {assignment.assignedCard.name}
                            </span>
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 text-center text-ink-muted font-semibold font-mono">
                          {(assignment.rate * 100).toFixed(1)}%
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-bold text-gain font-mono">
                          +{formatWon(assignment.benefitAmount)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (

        <div className="rounded-xl border border-dashed border-line bg-sunken p-6 text-center text-xs text-ink-subtle">
          선택한 {selectedSize}장 조합에 유효한 포트폴리오를 구성할 수 없습니다. 지출액을 조정해 보세요.
        </div>
      )}
    </div>
  );
}
