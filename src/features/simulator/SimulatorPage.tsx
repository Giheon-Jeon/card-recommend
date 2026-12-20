import { useDeferredValue, useMemo, useState } from "react";
import { rankCards, bestCardPerCategory } from "@/lib/benefits/recommender";
import { recommendPortfolios } from "@/lib/benefits/portfolioRecommender";
import { catalogCards, categories, categoryIds } from "@/lib/catalog/loadCatalog";
import { getRecommendableCatalogCards } from "@/lib/catalog/recommendableCards";
import { useCustomCards } from "@/lib/my-cards/customCards";
import { catalogEntryToCard } from "@/lib/catalog/cardConverter";
import type { useMyCards } from "@/lib/my-cards/myCards";
import type { CardType } from "@/types/card";
import { getInitialSpending, useSpendingProfile } from "@/lib/spending/spendingProfile";
import { useMerchantSpending } from "@/lib/spending/merchantSpending";
import type { ParsedSpendingItem } from "@/types/importer";
import { SpendingSimulator } from "@/features/simulator/SpendingSimulator";
import { MerchantSpendingPanel } from "@/features/simulator/MerchantSpendingPanel";
import { CardList } from "@/features/simulator/CardList";
import { RecommendationResult } from "@/features/simulator/RecommendationResult";
import { SpendingImporter } from "@/features/simulator/importer/SpendingImporter";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ResultSummary } from "@/features/simulator/ResultSummary";
import { CardSwitchComparison } from "@/features/simulator/CardSwitchComparison";
import { SpendingHistoryPanel } from "@/features/simulator/SpendingHistoryPanel";
import { buildSimulationShareUrl, type ShareFormatOptions } from "@/lib/share/recommendationShare";
import { takeSpendingBackup } from "@/lib/share/shareLink";
import { useToast } from "@/contexts/useToast";

const ALL_CARD_TYPES: CardType[] = ["credit", "check"];
/** 카드 비교 테이블에 표시할 "전체 카드" 모드의 최대 행 수 (전체 카탈로그를 다 그리면 느려지므로 상위 N개만 표시) */
const ALL_CARDS_DISPLAY_LIMIT = 30;
type SimulatorScope = "myCards" | "all";

export interface SharedSpendingNotice {
  /** 지출을 어디서 불러왔는지: 공유 링크(기본) 또는 질문형 추천 답변 */
  source?: "share" | "quiz";
  /** 실제 금액이 아닌 비율(월 100만원 기준) 지출인지 */
  ratioOnly: boolean;
  /** 공유 지출로 바꾸기 전의 내 지출 백업이 있는지 */
  hasBackup: boolean;
}

interface SimulatorPageProps {
  myCards: ReturnType<typeof useMyCards>;
  onGoToGallery: () => void;
  /** 공유 링크로 지출을 불러온 경우 안내 (#146) */
  sharedSpending?: SharedSpendingNotice | null;
}

/**
 * 혜택 시뮬레이터 탭 전체를 담당합니다.
 * "내 카드 중 추천"은 즐겨찾기(내 카드)만, "전체 카드 중 추천"은 카탈로그의 전체 카드를
 * 대상으로 지출 프로필 기준 최적 카드를 계산해 보여줍니다.
 */
export function SimulatorPage({ myCards, onGoToGallery, sharedSpending }: SimulatorPageProps) {
  const { spending, updateCategory, resetSpending, applyImportedItems, applyPreset, setSpending } =
    useSpendingProfile(categories);
  const {
    merchantSpending,
    setMerchantAmount,
    applyImportedItems: applyImportedMerchants,
    resetMerchantSpending,
  } = useMerchantSpending();
  const [sharedNotice, setSharedNotice] = useState(sharedSpending ?? null);

  const handleImport = (items: ParsedSpendingItem[], mode: "merge" | "overwrite") => {
    applyImportedItems(items, mode);
    applyImportedMerchants(items, mode);
  };
  const handleReset = () => {
    resetSpending();
    resetMerchantSpending();
  };
  const toast = useToast();

  const restoreMySpending = () => {
    const backup = takeSpendingBackup(categories);
    if (backup) {
      setSpending(backup);
      toast.success("공유 링크를 열기 전의 내 지출로 되돌렸습니다.");
    }
    setSharedNotice(null);
  };
  const [cardTypes, setCardTypes] = useState<CardType[]>(ALL_CARD_TYPES);
  // 질문형 추천은 전체 카드에서 골랐으므로 같은 기준(전체 카드 중 추천)으로 이어서 보여줍니다.
  const [scope, setScope] = useState<SimulatorScope>(sharedSpending?.source === "quiz" ? "all" : "myCards");

  const toggleCardType = (type: CardType) => {
    setCardTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type],
    );
  };

  // 직접 등록한 카드(#142)는 내 카드·전체 카드 추천 모두에 포함
  const { cards: customCards } = useCustomCards(categoryIds);

  const myCardObjects = useMemo(() => {
    const idSet = new Set(myCards.ids);
    return [...catalogCards.filter((c) => idSet.has(c.sourceId)).map(catalogEntryToCard), ...customCards];
  }, [myCards.ids, customCards]);

  // 정보가 충분하고 구체적인 카테고리 혜택이 파싱된 카드만 "전체 카드 추천" 대상으로 삼습니다.
  const allCardObjects = getRecommendableCatalogCards();
  const allCardObjectsWithCustom = useMemo(() => [...allCardObjects, ...customCards], [allCardObjects, customCards]);

  const scopedCardObjects = scope === "all" ? allCardObjectsWithCustom : myCardObjects;

  const filteredCards = useMemo(
    () => scopedCardObjects.filter((card) => cardTypes.includes(card.cardType)),
    [scopedCardObjects, cardTypes],
  );

  const ranked = useMemo(
    () => rankCards(filteredCards, spending, { merchantSpending }),
    [filteredCards, spending, merchantSpending],
  );
  const categoryWinners = useMemo(
    () => bestCardPerCategory(filteredCards, spending, categories.map((c) => c.id), merchantSpending),
    [filteredCards, spending, merchantSpending],
  );
  // 2~3장 조합 탐색은 계산이 많아, 슬라이더를 움직이는 동안에는 직전 결과를 보여 주고 손을 떼면 갱신합니다.
  const deferredSpending = useDeferredValue(spending);
  const deferredMerchantSpending = useDeferredValue(merchantSpending);
  const portfolioResult = useMemo(
    () => recommendPortfolios(filteredCards, deferredSpending, { merchantSpending: deferredMerchantSpending }),
    [filteredCards, deferredSpending, deferredMerchantSpending],
  );
  const rankedForDisplay = useMemo(
    () => (scope === "all" ? ranked.slice(0, ALL_CARDS_DISPLAY_LIMIT) : ranked),
    [ranked, scope],
  );

  // 카드 교체 비교(#145): 기준 = 내 카드(순혜택 높은 순), 후보 = 현재 추천 순위
  const switchBaseCards = useMemo(
    () => rankCards(myCardObjects, spending, { merchantSpending }).map((evaluation) => evaluation.card),
    [myCardObjects, spending, merchantSpending],
  );
  const switchCandidateCards = useMemo(() => {
    const seen = new Set<string>();
    return [...rankedForDisplay.map((evaluation) => evaluation.card), ...switchBaseCards].filter((card) => {
      if (seen.has(card.id)) return false;
      seen.add(card.id);
      return true;
    });
  }, [rankedForDisplay, switchBaseCards]);

  const handleAddPortfolioCards = (sourceIds: number[]) => {
    myCards.importIds(sourceIds, "merge");
  };

  const showEmptyState = scope === "myCards" && myCards.ids.length === 0 && customCards.length === 0;
  const monthlySpend = Object.values(spending).reduce((sum, v) => sum + (v || 0), 0);

  const scopeButton = (value: SimulatorScope, label: string) => (
    <button
      type="button"
      aria-pressed={scope === value}
      onClick={() => setScope(value)}
      className={`h-9 flex-1 rounded-md px-4 text-sm font-semibold transition-colors sm:flex-none ${
        scope === value ? "bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-ink-subtle hover:text-ink"
      }`}
    >
      {label}
    </button>
  );

  return (
    // 모바일 하단 결과 요약 바(약 4rem)가 마지막 내용을 가리지 않도록 여백 확보
    <div className="flex flex-col gap-6 pb-16 lg:pb-0">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-0.5 rounded-lg bg-sunken p-0.5">
          {scopeButton("myCards", "내 카드 중 추천")}
          {scopeButton("all", "전체 카드 중 추천")}
        </div>
        {!showEmptyState && (
          <p className="no-print text-[13px] text-ink-subtle">
            {scope === "myCards" ? (
              <>
                내가 담은 <strong className="font-semibold text-ink">{myCards.ids.length}개 카드</strong>
                {customCards.length > 0 && (
                  <>
                    와 직접 등록한 <strong className="font-semibold text-ink">{customCards.length}개 카드</strong>
                  </>
                )}
                를 비교합니다.
              </>
            ) : (
              <>
                전체 <strong className="font-semibold text-ink">{allCardObjects.length.toLocaleString()}개 카드</strong>를
                비교하고, 순혜택 상위 {ALL_CARDS_DISPLAY_LIMIT}개를 표로 보여줍니다.
              </>
            )}
          </p>
        )}
      </div>

      {showEmptyState ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line-strong px-6 py-16 text-center">
          <h3 className="text-[15px] font-semibold text-ink">시뮬레이션할 카드가 없습니다</h3>
          <p className="max-w-sm text-sm leading-relaxed text-ink-subtle">
            카드 갤러리에서 비교하고 싶은 카드를 먼저 담거나, &quot;전체 카드 중 추천&quot;을 선택해 보세요.
          </p>
          <button
            type="button"
            onClick={onGoToGallery}
            className="mt-2 h-10 rounded-lg bg-accent px-5 text-sm font-bold text-on-accent transition-colors hover:bg-accent-hover"
          >
            카드 갤러리로 이동하기
          </button>
        </div>
      ) : (
        <>
          {sharedNotice && (
            <output
              data-testid="shared-spending-notice"
              className="no-print flex flex-col gap-2 rounded-lg border border-line bg-accent-soft px-4 py-3 text-sm text-ink sm:flex-row sm:items-center sm:justify-between"
            >
              <p>
                {sharedNotice.source === "quiz"
                  ? "질문 답변으로 만든 예상 지출을 불러왔습니다. 실제 지출에 맞게 고쳐 보세요."
                  : sharedNotice.ratioOnly
                    ? "공유 링크의 지출 비율(월 100만원 기준)을 불러왔습니다. 실제 금액이 아닙니다."
                    : "공유 링크의 지출을 불러왔습니다."}
              </p>
              <div className="flex shrink-0 items-center gap-1">
                {sharedNotice.hasBackup && (
                  <button
                    type="button"
                    onClick={restoreMySpending}
                    className="h-8 rounded-md px-2.5 text-[13px] font-semibold text-accent-ink hover:bg-surface"
                  >
                    내 지출로 되돌리기
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSharedNotice(null)}
                  className="h-8 rounded-md px-2.5 text-[13px] font-medium text-ink-subtle hover:bg-surface hover:text-ink"
                >
                  닫기
                </button>
              </div>
            </output>
          )}

          {/* 입력(왼쪽)과 결과 요약(오른쪽)을 나란히: 금액을 바꾸면 결과가 바로 옆에서 바뀜 */}
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="flex min-w-0 flex-col gap-6">
              <SpendingSimulator
                categories={categories}
                spending={spending}
                onChange={updateCategory}
                onReset={handleReset}
                onApplyPreset={applyPreset}
              />
              <div className="no-print">
                <MerchantSpendingPanel
                  categories={categories}
                  spending={spending}
                  merchantSpending={merchantSpending}
                  onChange={setMerchantAmount}
                />
              </div>
              <div className="no-print">
                <ErrorBoundary
                  fallbackTitle="지출 내역 가져오기 오류"
                  fallbackMessage="지출 내역 가져오기 컴포넌트를 불러오는 중 오류가 발생했습니다. 다시 시도해 주세요."
                >
                  <SpendingImporter categories={categories} onImport={handleImport} />
                </ErrorBoundary>
              </div>
            </div>
            <ResultSummary ranked={ranked} monthlySpend={monthlySpend} detailsId="recommendation-details" />
          </div>

          <div id="recommendation-details" className="scroll-mt-24">
            <RecommendationResult
              ranked={ranked}
              categoryWinners={categoryWinners}
              categories={categories}
              portfolioResult={portfolioResult}
              myCardIds={myCards.ids}
              onAddCards={handleAddPortfolioCards}
              monthlySpend={monthlySpend}
              onGenerateShareLink={(options: ShareFormatOptions) => buildSimulationShareUrl(spending, options)}
            />
          </div>
          {monthlySpend > 0 && switchBaseCards.length > 0 && switchCandidateCards.length > 1 && (
            <div className="no-print">
              <CardSwitchComparison
                baseCards={switchBaseCards}
                candidateCards={switchCandidateCards}
                spending={spending}
                merchantSpending={merchantSpending}
                categories={categories}
              />
            </div>
          )}
          <div className="no-print">
            <SpendingHistoryPanel
              spending={spending}
              ranked={ranked}
              onLoadSpending={(profile) => setSpending({ ...getInitialSpending(categories), ...profile })}
            />
          </div>
          <div className="no-print">
            <CardList
              evaluations={rankedForDisplay}
              cardTypes={cardTypes}
              categories={categories}
              onToggleCardType={toggleCardType}
            />
          </div>
        </>
      )}
    </div>
  );
}
