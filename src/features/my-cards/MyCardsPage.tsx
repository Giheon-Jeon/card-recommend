import { useMemo, useState, useRef, useEffect, useCallback } from "react";
import { ChevronDown, Download, Pencil, Plus, RefreshCw, Trash2, Upload, WalletCards } from "lucide-react";
import type { CatalogEntry } from "@/types/catalog";
import {
  useMyCards,
  downloadMyCardsBackup,
  parseAndValidateMyCardsBackup,
  sanitizeCardMeta,
  normalizeIssuedMonth,
  type MyCardMeta,
} from "@/lib/my-cards/myCards";
import { catalogCards, categories, categoryIds, getCategoryLabel } from "@/lib/catalog/loadCatalog";
import { useCustomCards, type CustomCard } from "@/lib/my-cards/customCards";
import { CustomCardModal } from "@/features/my-cards/CustomCardModal";
import { formatWon } from "@/lib/format";
import { CardDetailModal } from "@/components/CardDetailModal";
import { PerformanceProgressTracker } from "@/features/my-cards/PerformanceProgressTracker";
import { getCardPerformanceTiers, calculatePerformanceProgress } from "@/lib/benefits/performanceTracker";
import {
  evaluateCardRenewalDecision,
  type CardRenewalEvaluation,
} from "@/lib/my-cards/annualFeeTracker";
import { readStoredSpending } from "@/lib/spending/spendingProfile";
import { useToast } from "@/contexts/useToast";

interface MyCardsPageProps {
  myCards: ReturnType<typeof useMyCards> | {
    ids: number[];
    add: (id: number) => void;
    remove: (id: number) => void;
    toggle: (id: number) => void;
    has: (id: number) => boolean;
    importIds: (ids: number[], mode?: "merge" | "overwrite", items?: unknown[]) => number;
    clear: () => void;
    items?: ReturnType<typeof useMyCards>["items"];
    getCardMeta?: ReturnType<typeof useMyCards>["getCardMeta"];
    updateCardMeta?: ReturnType<typeof useMyCards>["updateCardMeta"];
  };
  /** D-Day 산출 기준 일자 (테스트 및 시뮬레이션용) */
  currentDate?: Date | string | number;
}

export function MyCardsPage({ myCards, currentDate }: MyCardsPageProps) {
  const [selected, setSelected] = useState<CatalogEntry | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importMode, setImportMode] = useState<"merge" | "overwrite">("merge");
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const customCards = useCustomCards(categoryIds);
  const [customModal, setCustomModal] = useState<{ open: boolean; editing: CustomCard | null }>({
    open: false,
    editing: null,
  });

  const handleSubmitCustomCard = (input: unknown) => {
    const editing = customModal.editing;
    const result = editing ? customCards.updateCard(editing.id, input) : customCards.addCard(input);
    if (result.ok) {
      toast.success(
        editing
          ? `'${result.card.name}' 카드를 수정했습니다.`
          : `'${result.card.name}' 카드를 등록했습니다. 혜택 시뮬레이터에 바로 반영됩니다.`,
      );
    }
    return result;
  };

  const handleDeleteCustomCard = (card: CustomCard) => {
    if (window.confirm(`직접 등록한 '${card.name}' 카드를 삭제할까요? 입력한 혜택 정보도 함께 지워집니다.`)) {
      customCards.removeCard(card.id);
      toast.info(`'${card.name}' 카드를 삭제했습니다.`);
    }
  };

  // 테스트용 부분 모킹 객체가 전달된 경우에도 동작하도록 로컬 메타 상태 폴백 지원
  const [fallbackMetaMap, setFallbackMetaMap] = useState<Record<number, MyCardMeta>>({});

  const getMeta = useCallback(
    (sourceId: number): MyCardMeta => {
      if (typeof myCards.getCardMeta === "function") {
        return myCards.getCardMeta(sourceId);
      }
      return fallbackMetaMap[sourceId] ?? {};
    },
    [myCards, fallbackMetaMap],
  );

  const handleUpdateMeta = useCallback(
    (sourceId: number, patch: Partial<MyCardMeta>) => {
      if (typeof myCards.updateCardMeta === "function") {
        myCards.updateCardMeta(sourceId, patch);
        return;
      }
      setFallbackMetaMap((prev) => {
        const current = prev[sourceId] ?? {};
        const merged: Partial<MyCardMeta> = { ...current, ...patch };
        if (
          patch.issuedMonth !== undefined &&
          !("annualFeeMonth" in patch) &&
          current.annualFeeMonth === undefined
        ) {
          const normalizedIssued = normalizeIssuedMonth(patch.issuedMonth);
          if (normalizedIssued) {
            const monthPart = parseInt(normalizedIssued.split("-")[1], 10);
            if (monthPart >= 1 && monthPart <= 12) {
              merged.annualFeeMonth = monthPart;
            }
          }
        }
        return {
          ...prev,
          [sourceId]: sanitizeCardMeta(merged),
        };
      });
    },
    [myCards],
  );

  useEffect(() => {
    if (!isImportModalOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setIsImportModalOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isImportModalOpen]);

  const [globalSpend, setGlobalSpend] = useState<number>(500000);
  const [cardSpends, setCardSpends] = useState<Record<number, number>>({});
  const [editingCardSpendId, setEditingCardSpendId] = useState<number | null>(null);

  const handleLoadSimulatorSpend = () => {
    const stored = readStoredSpending(categories);
    const total = Object.values(stored).reduce((sum, val) => sum + val, 0);
    if (total > 0) {
      setGlobalSpend(total);
      toast.success(`시뮬레이터 지출 총액 ${formatWon(total)}을 불러왔습니다.`);
    } else {
      toast.info("시뮬레이터에 등록된 지출 내역이 없습니다. (0원)");
    }
  };

  const entries = useMemo(() => {
    const idSet = new Set(myCards.ids);
    return catalogCards.filter((c) => idSet.has(c.sourceId));
  }, [myCards.ids]);

  const totalAnnualFee = entries.reduce((sum, c) => sum + (c.annualFee ?? 0), 0);
  const knownFeeCount = entries.filter((c) => c.annualFee !== undefined).length;

  const cardPerformanceMap = useMemo(() => {
    const map = new Map<
      number,
      {
        tiers: number[];
        spend: number;
        progress: ReturnType<typeof calculatePerformanceProgress>;
        renewal: CardRenewalEvaluation;
        meta: MyCardMeta;
      }
    >();

    for (const entry of entries) {
      const tiers = getCardPerformanceTiers(entry);
      const spend = cardSpends[entry.sourceId] ?? globalSpend;
      const progress = calculatePerformanceProgress(spend, tiers);
      const meta = getMeta(entry.sourceId);
      const renewal = evaluateCardRenewalDecision({
        entry,
        monthlySpend: spend,
        meta,
        currentDate,
      });
      map.set(entry.sourceId, { tiers, spend, progress, renewal, meta });
    }
    return map;
  }, [entries, cardSpends, globalSpend, getMeta, currentDate]);

  const performanceOverview = useMemo(() => {
    let metCount = 0;
    let maxCount = 0;
    let unmetCount = 0;
    let noneCount = 0;
    let keepCount = 0;
    let reviewCount = 0;
    let urgentAnnualFeeCount = 0;

    for (const { progress, renewal } of cardPerformanceMap.values()) {
      if (progress.status === "max") {
        maxCount++;
        metCount++;
      } else if (progress.status === "met") {
        metCount++;
      } else if (progress.status === "unmet") {
        unmetCount++;
      } else {
        noneCount++;
      }

      if (renewal.decision === "keep") {
        keepCount++;
      } else {
        reviewCount++;
      }

      if (renewal.annualFeeDday?.isUrgent) {
        urgentAnnualFeeCount++;
      }
    }

    return {
      total: entries.length,
      metCount,
      maxCount,
      unmetCount,
      noneCount,
      keepCount,
      reviewCount,
      urgentAnnualFeeCount,
    };
  }, [cardPerformanceMap, entries.length]);

  const issuerStats = useMemo(() => {
    const map = new Map<string, { count: number; totalFee: number }>();
    for (const entry of entries) {
      const issuer = entry.issuer || "기타";
      const current = map.get(issuer) ?? { count: 0, totalFee: 0 };
      current.count += 1;
      current.totalFee += entry.annualFee ?? 0;
      map.set(issuer, current);
    }
    return Array.from(map.entries())
      .map(([issuer, stat]) => ({
        issuer,
        count: stat.count,
        totalFee: stat.totalFee,
      }))
      .sort((a, b) => b.count - a.count || b.totalFee - a.totalFee);
  }, [entries]);

  const handleClearAll = () => {
    if (myCards.ids.length === 0) return;
    if (window.confirm("담아둔 모든 카드를 삭제하시겠습니까?")) {
      myCards.clear();
      toast.info("담아둔 모든 카드를 삭제했습니다.");
    }
  };

  const handleBackupDownload = () => {
    if (myCards.ids.length === 0 && customCards.cards.length === 0) {
      toast.error("백업할 카드가 없습니다.");
      return;
    }
    const hasMeta =
      Array.isArray(myCards.items) &&
      myCards.items.some(
        (item) =>
          item.issuedMonth !== undefined ||
          item.annualFeeMonth !== undefined ||
          item.expiryDate !== undefined,
      );

    if (customCards.cards.length > 0) {
      downloadMyCardsBackup(myCards.ids, hasMeta ? myCards.items : undefined, customCards.cards);
    } else if (hasMeta) {
      downloadMyCardsBackup(myCards.ids, myCards.items);
    } else {
      downloadMyCardsBackup(myCards.ids);
    }
    toast.success("내 카드 목록 백업 파일이 다운로드되었습니다.");
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const result = parseAndValidateMyCardsBackup(text);
      if (!result.success) {
        toast.error(result.error);
      } else {
        const added = result.items
          ? myCards.importIds(result.cardIds, importMode, result.items)
          : myCards.importIds(result.cardIds, importMode);
        // 커스텀 카드는 백업에 포함된 경우에만 반영 (구버전 백업으로 덮어써도 직접 등록한 카드는 유지)
        const customCount = result.customCards ? customCards.importCards(result.customCards, importMode) : 0;
        const customNote = customCount > 0 ? ` 직접 등록한 카드 ${customCount}장도 함께 불러왔습니다.` : "";
        if (importMode === "overwrite") {
          toast.success(`기존 카드를 대체하여 총 ${result.count}장을 불러왔습니다.${customNote}`);
        } else {
          toast.success(`카드 ${result.count}장을 성공적으로 불러왔습니다. (신규 추가: ${added}장)${customNote}`);
        }
        setIsImportModalOpen(false);
      }
    } catch {
      toast.error("파일을 읽는 도중 오류가 발생했습니다.");
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const portfolioTotals = useMemo(() => {
    let annualBenefit = 0;
    let annualNet = 0;
    for (const { renewal } of cardPerformanceMap.values()) {
      annualBenefit += renewal.annualBenefit;
      annualNet += renewal.annualNetBenefit;
    }
    return { annualBenefit, annualNet };
  }, [cardPerformanceMap]);

  const ghostButton =
    "flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-ink-muted transition-colors hover:bg-sunken hover:text-ink";
  const fieldClass =
    "h-9 w-full rounded-md border border-line bg-surface px-2 text-[13px] text-ink outline-none transition-colors focus:border-accent";

  return (
    <section className="flex flex-col gap-5">
      <input
        type="file"
        ref={fileInputRef}
        accept=".json,application/json"
        className="hidden"
        aria-label="내 카드 백업 JSON 파일 업로드"
        data-testid="my-cards-file-input"
        onChange={handleFileUpload}
      />

      {entries.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line-strong px-6 py-20 text-center">
          <WalletCards className="h-8 w-8 text-ink-subtle" aria-hidden="true" />
          <p className="text-[15px] font-semibold text-ink">아직 담아둔 카드가 없습니다.</p>
          <p className="max-w-sm text-sm text-ink-subtle">
            카드 갤러리에서 쓰고 있거나 관심 있는 카드를 담아 보세요. 백업해 둔 파일이 있다면 바로 불러올 수 있습니다.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-2 flex h-10 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-sunken"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            백업 파일 불러오기 (JSON)
          </button>
        </div>
      ) : (
        <>
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[22px] font-bold tracking-tight text-ink">내 카드</h2>
              <p className="mt-0.5 text-sm text-ink-subtle">
                보유 중이거나 관심 있는 카드 {entries.length}장을 담아뒀어요.
              </p>
            </div>
            <div className="-mr-2 flex flex-wrap items-center gap-0.5">
              <button
                type="button"
                onClick={handleBackupDownload}
                className={ghostButton}
                title="내 카드 목록을 JSON 파일로 백업"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                백업 다운로드
              </button>
              <button
                type="button"
                onClick={() => setIsImportModalOpen(true)}
                className={ghostButton}
                title="JSON 파일에서 내 카드 목록 불러오기"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                불러오기
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                className={`${ghostButton} hover:text-cost`}
                title="담아둔 모든 카드 비우기"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                전체 비우기
              </button>
            </div>
          </header>

          {/* 요약: 카드 위계 대신 한 줄의 숫자로 */}
          <dl className="grid grid-cols-2 gap-y-4 rounded-xl border border-line bg-surface px-5 py-4 sm:grid-cols-4 sm:divide-x sm:divide-line sm:px-0">
            <div className="sm:px-5">
              <dt className="text-[13px] text-ink-subtle">
                연회비 합계{knownFeeCount < entries.length ? " (정보 있는 카드만)" : ""}
              </dt>
              <dd className="num mt-1 text-xl font-bold text-ink">{formatWon(totalAnnualFee)}</dd>
            </div>
            <div className="sm:px-5">
              <dt className="text-[13px] text-ink-subtle">연간 예상 혜택</dt>
              <dd className="num mt-1 text-xl font-bold text-ink">{formatWon(portfolioTotals.annualBenefit)}</dd>
            </div>
            <div className="sm:px-5">
              <dt className="text-[13px] text-ink-subtle">연간 순혜택</dt>
              <dd
                className={`num mt-1 text-xl font-bold ${
                  portfolioTotals.annualNet > 0 ? "text-gain" : portfolioTotals.annualNet < 0 ? "text-cost" : "text-ink"
                }`}
              >
                {portfolioTotals.annualNet > 0 ? "+" : ""}
                {formatWon(portfolioTotals.annualNet)}
              </dd>
            </div>
            <div className="sm:px-5">
              <dt className="text-[13px] text-ink-subtle">전월 실적</dt>
              <dd className="mt-1 flex flex-wrap items-center gap-1.5">
                <span data-testid="overview-met-count" className="text-[15px] font-bold text-ink">
                  총 {entries.length}장 중 {performanceOverview.metCount}장 달성
                </span>
              </dd>
            </div>
          </dl>

          {/* 기준 지출액 설정 */}
          <div
            data-testid="performance-tracker-control-bar"
            className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
              {performanceOverview.maxCount > 0 && (
                <span className="rounded bg-accent-soft px-1.5 py-0.5 font-semibold text-accent-ink">
                  최고 혜택 {performanceOverview.maxCount}장
                </span>
              )}
              {performanceOverview.unmetCount > 0 && (
                <span className="rounded bg-mark-soft px-1.5 py-0.5 font-semibold text-mark-ink">
                  미달성 {performanceOverview.unmetCount}장
                </span>
              )}
              {performanceOverview.urgentAnnualFeeCount > 0 && (
                <span
                  data-testid="overview-urgent-fee-count"
                  className="rounded bg-cost-soft px-1.5 py-0.5 font-semibold text-cost"
                >
                  연회비 청구 임박 {performanceOverview.urgentAnnualFeeCount}장
                </span>
              )}
              <span className="text-ink-subtle">
                월 지출액을 기준으로 실적 달성과 연회비 손익을 계산합니다.
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="global-monthly-spend"
                className="flex h-10 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-[13px] focus-within:border-accent sm:flex-none"
              >
                <span className="shrink-0 text-ink-subtle">월 지출액</span>
                <input
                  id="global-monthly-spend"
                  type="number"
                  step="10000"
                  min="0"
                  value={globalSpend}
                  onChange={(e) => setGlobalSpend(Math.max(0, parseInt(e.target.value, 10) || 0))}
                  className="num w-full min-w-0 bg-transparent text-right text-[15px] font-semibold text-ink outline-none sm:w-24"
                  aria-label="이번 달 월 지출액 입력"
                />
                <span className="text-ink-subtle">원</span>
              </label>
              <button
                type="button"
                onClick={handleLoadSimulatorSpend}
                className="flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold text-accent-ink transition-colors hover:bg-accent-soft"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                시뮬레이터 지출 가져오기
              </button>
            </div>
          </div>

          {/* 카드 목록: 요약 줄 + 펼치기 */}
          <ul className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface">
            {entries.map((entry) => {
              const perf = cardPerformanceMap.get(entry.sourceId);
              const spend = perf?.spend ?? globalSpend;
              const tiers = perf?.tiers ?? [];
              const meta = perf?.meta ?? {};
              const renewal = perf?.renewal;
              const progress = perf?.progress;
              const isEditing = editingCardSpendId === entry.sourceId;
              const percent = Math.round(progress?.progressPercent ?? 0);

              return (
                <li key={entry.sourceId} className="border-b border-line last:border-b-0">
                  <details className="group/row">
                    <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 transition-colors hover:bg-sunken/60 sm:gap-4 [&::-webkit-details-marker]:hidden">
                      <div className="flex h-10 w-16 shrink-0 items-center justify-center rounded-md bg-sunken p-1">
                        {entry.imageUrl ? (
                          <img src={entry.imageUrl} alt="" loading="lazy" className="h-full w-auto object-contain" />
                        ) : (
                          <WalletCards className="h-4 w-4 text-ink-subtle" aria-hidden="true" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 text-[13px] text-ink-subtle">
                          <span className="truncate">{entry.issuer || "카드사 미상"}</span>
                          {renewal?.annualFeeDday && (
                            <span
                              data-testid={
                                renewal.annualFeeDday.isUrgent ? "annual-fee-urgent-badge" : "annual-fee-dday-badge"
                              }
                              className={`shrink-0 rounded px-1 text-[11px] font-semibold leading-5 ${
                                renewal.annualFeeDday.isUrgent ? "bg-cost-soft text-cost" : "bg-sunken text-ink-muted"
                              }`}
                            >
                              {renewal.annualFeeDday.dDayLabel}
                            </span>
                          )}
                        </p>
                        <h3 className="truncate text-[15px] font-semibold text-ink">{entry.name}</h3>
                      </div>

                      <div className="hidden w-36 shrink-0 flex-col gap-1 md:flex" aria-hidden="true">
                        <div className="flex justify-between text-[12px] text-ink-subtle">
                          <span>실적</span>
                          <span className="num">{percent}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-sunken">
                          <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, percent)}%` }} />
                        </div>
                      </div>

                      {renewal && (
                        <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                          <span
                            className={`num text-[15px] font-bold ${
                              renewal.annualNetBenefit > 0
                                ? "text-gain"
                                : renewal.annualNetBenefit < 0
                                  ? "text-cost"
                                  : "text-ink"
                            }`}
                          >
                            {renewal.annualNetBenefit > 0 ? "+" : ""}
                            {formatWon(renewal.annualNetBenefit)}
                          </span>
                          <span className="text-[12px] text-ink-subtle">연간 순혜택</span>
                        </div>
                      )}

                      <ChevronDown
                        className="h-4 w-4 shrink-0 text-ink-subtle transition-transform group-open/row:rotate-180"
                        aria-hidden="true"
                      />
                    </summary>

                    <div className="grid grid-cols-1 gap-4 border-t border-line bg-paper/60 p-4 md:grid-cols-2">
                      <div className="flex flex-col gap-4">
                        {/* 갱신/해지 의사결정 */}
                        {renewal && (
                          <div data-testid="renewal-decision-widget" className="flex flex-col gap-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[13px] font-semibold text-ink">갱신/해지 의사결정 가이드</span>
                              <span
                                data-testid="renewal-decision-badge"
                                className={`rounded px-1.5 py-0.5 text-[12px] font-bold ${
                                  renewal.decision === "keep" ? "bg-accent-soft text-accent-ink" : "bg-mark-soft text-mark-ink"
                                }`}
                              >
                                {renewal.decisionLabel}
                              </span>
                            </div>
                            <dl className="grid grid-cols-3 gap-2 text-[13px]">
                              <div>
                                <dt className="text-ink-subtle">연간 예상 혜택</dt>
                                <dd className="num font-semibold text-ink">{formatWon(renewal.annualBenefit)}</dd>
                              </div>
                              <div>
                                <dt className="text-ink-subtle">연회비</dt>
                                <dd className="num font-semibold text-ink">{formatWon(renewal.annualFee)}</dd>
                              </div>
                              <div>
                                <dt className="text-ink-subtle">연간 순혜택</dt>
                                <dd
                                  data-testid="renewal-net-benefit"
                                  className={`num font-bold ${
                                    renewal.annualNetBenefit > 0
                                      ? "text-gain"
                                      : renewal.annualNetBenefit < 0
                                        ? "text-cost"
                                        : "text-ink-muted"
                                  }`}
                                >
                                  {renewal.annualNetBenefit > 0 ? "+" : ""}
                                  {formatWon(renewal.annualNetBenefit)}
                                </dd>
                              </div>
                            </dl>
                            <p data-testid="renewal-decision-reason" className="text-[13px] leading-relaxed text-ink-muted">
                              {renewal.reasonText}
                            </p>
                          </div>
                        )}

                        {/* 발급월 / 연회비 청구월 / 유효기간 */}
                        <div data-testid={`card-lifecycle-section-${entry.sourceId}`} className="flex flex-col gap-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-semibold text-ink">발급·청구월 및 유효기간</span>
                            {renewal?.expiryDday && (
                              <span
                                data-testid="card-expiry-badge"
                                className={`rounded px-1.5 py-0.5 text-[12px] font-semibold ${
                                  renewal.expiryDday.isExpired
                                    ? "bg-cost-soft text-cost"
                                    : renewal.expiryDday.isExpiringSoon
                                      ? "bg-mark-soft text-mark-ink"
                                      : "bg-sunken text-ink-muted"
                                }`}
                              >
                                {renewal.expiryDday.dDayLabel}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <label className="flex flex-col gap-1">
                              <span className="text-[12px] text-ink-subtle">발급월</span>
                              <input
                                type="month"
                                aria-label={`${entry.name} 발급월`}
                                data-testid={`issued-month-input-${entry.sourceId}`}
                                value={meta.issuedMonth ?? ""}
                                onChange={(e) =>
                                  handleUpdateMeta(entry.sourceId, {
                                    issuedMonth: e.target.value || undefined,
                                  })
                                }
                                className={fieldClass}
                              />
                            </label>
                            <label className="flex flex-col gap-1">
                              <span className="text-[12px] text-ink-subtle">청구월</span>
                              <select
                                aria-label={`${entry.name} 연회비 청구월`}
                                data-testid={`annual-fee-month-select-${entry.sourceId}`}
                                value={meta.annualFeeMonth ?? ""}
                                onChange={(e) =>
                                  handleUpdateMeta(entry.sourceId, {
                                    annualFeeMonth: e.target.value ? parseInt(e.target.value, 10) : undefined,
                                  })
                                }
                                className={fieldClass}
                              >
                                <option value="">미설정</option>
                                {Array.from({ length: 12 }, (_, idx) => idx + 1).map((month) => (
                                  <option key={month} value={month}>
                                    {month}월
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="flex flex-col gap-1">
                              <span className="text-[12px] text-ink-subtle">유효기간</span>
                              <input
                                type="text"
                                placeholder="MM/YY"
                                maxLength={7}
                                aria-label={`${entry.name} 유효기간`}
                                data-testid={`expiry-date-input-${entry.sourceId}`}
                                defaultValue={meta.expiryDate ?? ""}
                                key={`${entry.sourceId}-${meta.expiryDate ?? ""}`}
                                onBlur={(e) =>
                                  handleUpdateMeta(entry.sourceId, {
                                    expiryDate: e.target.value.trim() || undefined,
                                  })
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    handleUpdateMeta(entry.sourceId, {
                                      expiryDate: (e.target as HTMLInputElement).value.trim() || undefined,
                                    });
                                  }
                                }}
                                className={fieldClass}
                              />
                            </label>
                          </div>
                          {renewal?.annualFeeDday?.isUrgent && renewal.annualFeeDday.alertMessage && (
                            <p
                              data-testid="annual-fee-urgent-alert"
                              className="rounded-md bg-cost-soft px-3 py-2 text-[13px] font-medium text-cost"
                            >
                              {renewal.annualFeeDday.alertMessage}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* 실적 트래커 및 카드별 사용액 */}
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between text-[13px]">
                          <span className="text-ink-subtle">실적 산정 사용액</span>
                          {isEditing ? (
                            <span className="flex items-center gap-1">
                              <input
                                type="number"
                                step="10000"
                                min="0"
                                defaultValue={spend}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    const val = Math.max(0, parseInt((e.target as HTMLInputElement).value, 10) || 0);
                                    setCardSpends((prev) => ({ ...prev, [entry.sourceId]: val }));
                                    setEditingCardSpendId(null);
                                  } else if (e.key === "Escape") {
                                    setEditingCardSpendId(null);
                                  }
                                }}
                                onBlur={(e) => {
                                  const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                                  setCardSpends((prev) => ({ ...prev, [entry.sourceId]: val }));
                                  setEditingCardSpendId(null);
                                }}
                                ref={(el) => el?.focus()}
                                className="num h-8 w-28 rounded-md border border-accent bg-surface px-2 text-right font-semibold text-ink outline-none"
                                aria-label={`${entry.name} 월 사용액 수정`}
                              />
                              <span className="text-ink-subtle">원</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setEditingCardSpendId(entry.sourceId)}
                              title="이 카드의 월 사용액 직접 수정"
                              className="flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold text-ink hover:bg-sunken"
                            >
                              <span className="num">{formatWon(spend)}</span>
                              <Pencil className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        <PerformanceProgressTracker
                          currentSpend={spend}
                          tiers={tiers}
                          cardName={entry.name}
                          card={entry}
                          currentDate={currentDate}
                        />

                        <div className="mt-auto flex items-center justify-end gap-1 pt-2">
                          <button
                            type="button"
                            onClick={() => setSelected(entry)}
                            className="h-9 rounded-lg px-3 text-[13px] font-semibold text-ink-muted transition-colors hover:bg-sunken hover:text-ink"
                          >
                            카드 상세 보기
                          </button>
                          <button
                            type="button"
                            onClick={() => myCards.remove(entry.sourceId)}
                            className="h-9 rounded-lg px-3 text-[13px] font-semibold text-ink-muted transition-colors hover:bg-cost-soft hover:text-cost"
                          >
                            내 카드에서 제거
                          </button>
                        </div>
                      </div>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>

          {issuerStats.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-[13px] font-semibold text-ink-subtle">카드사별 보유 현황</h3>
              <ul data-testid="issuer-stats-grid" className="flex flex-wrap gap-2">
                {issuerStats.map((stat) => (
                  <li
                    key={stat.issuer}
                    className="flex items-baseline gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-[13px]"
                  >
                    <span className="font-semibold text-ink">{stat.issuer}</span>
                    <span className="num text-ink-muted">{stat.count}장</span>
                    <span className="num text-ink-subtle">{formatWon(stat.totalFee)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {/* 직접 등록한 카드 (#142) */}
      <section aria-labelledby="custom-cards-title" className="flex flex-col gap-3" data-testid="custom-cards-section">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 id="custom-cards-title" className="text-[15px] font-bold text-ink">
              직접 등록한 카드
            </h3>
            <p className="text-[13px] text-ink-subtle">
              카탈로그에 없는 카드나 실적 구간별 혜택을 정확히 아는 카드를 등록하면 시뮬레이터 추천에 포함됩니다.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCustomModal({ open: true, editing: null })}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-[13px] font-bold text-on-accent hover:bg-accent-hover"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            카드 직접 등록
          </button>
        </div>

        {customCards.cards.length > 0 ? (
          <ul className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface">
            {customCards.cards.map((card) => {
              const firstTier = card.tiers[0];
              const benefitSummary = firstTier.benefits
                .slice(0, 3)
                .map((b) => `${getCategoryLabel(categories, b.category)} ${Math.round(b.rate * 1000) / 10}%`)
                .join(", ");
              const more = firstTier.benefits.length - 3;
              return (
                <li
                  key={card.id}
                  className="flex flex-col gap-2 border-b border-line px-4 py-3 last:border-b-0 sm:flex-row sm:items-center sm:gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-[13px] text-ink-subtle">
                      <span className="truncate">{card.issuer}</span>
                      <span className="shrink-0 rounded border border-line px-1 text-[11px] leading-4">
                        {card.cardType === "credit" ? "신용" : "체크"}
                      </span>
                    </p>
                    <p className="truncate text-[15px] font-semibold text-ink">{card.name}</p>
                    <p className="truncate text-[13px] text-ink-muted">
                      {firstTier.minSpend > 0 ? `전월 ${formatWon(firstTier.minSpend)} 이상: ` : "실적 조건 없음: "}
                      {benefitSummary}
                      {more > 0 ? ` 외 ${more}개` : ""}
                      {card.tiers.length > 1 ? ` · 실적 구간 ${card.tiers.length}개` : ""}
                    </p>
                  </div>
                  <p className="num shrink-0 text-[13px] text-ink-subtle">
                    연회비 <span className="font-semibold text-ink">{formatWon(card.annualFee)}</span>
                  </p>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setCustomModal({ open: true, editing: card })}
                      aria-label={`${card.name} 수정`}
                      className="flex h-8 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-ink-muted hover:bg-sunken hover:text-ink"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      수정
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomCard(card)}
                      aria-label={`${card.name} 삭제`}
                      className="flex h-8 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-ink-muted hover:bg-cost-soft hover:text-cost"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      삭제
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-[13px] text-ink-subtle">
            아직 직접 등록한 카드가 없습니다.
          </p>
        )}
      </section>

      {customModal.open && (
        <CustomCardModal
          key={customModal.editing?.id ?? "new"}
          isOpen
          categories={categories}
          editingCard={customModal.editing}
          onClose={() => setCustomModal({ open: false, editing: null })}
          onSubmit={handleSubmitCustomCard}
        />
      )}

      <CardDetailModal
        entry={selected}
        onClose={() => setSelected(null)}
        inMyCards={selected ? myCards.has(selected.sourceId) : false}
        onToggleMyCards={(e) => myCards.toggle(e.sourceId)}
      />

      {isImportModalOpen && (
        <dialog
          open
          aria-modal="true"
          aria-labelledby="import-modal-title"
          className="fixed inset-0 z-50 m-0 flex h-full w-full max-h-none max-w-none items-center justify-center border-none bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div className="flex w-full max-w-md flex-col gap-5 rounded-2xl border border-line bg-surface p-6 shadow-xl">
            <div className="flex flex-col gap-1.5">
              <h3 id="import-modal-title" className="text-base font-semibold text-ink">
                내 카드 불러오기 방식 선택
              </h3>
              <p className="text-xs text-ink-subtle">
                백업 JSON 파일을 불러옵니다. 현재 담긴 카드({entries.length}장)에 복원할 방식을 선택해 주세요.
              </p>
            </div>

            <fieldset className="flex flex-col gap-2.5">
              <legend className="sr-only">불러오기 모드 선택</legend>
              <label
                htmlFor="import-mode-merge"
                aria-label="기존 목록에 병합"
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                  importMode === "merge"
                    ? "border-indigo-500 bg-accent-soft/50 dark:border-indigo-600"
                    : "border-line hover:bg-sunken"
                }`}
              >
                <input
                  id="import-mode-merge"
                  type="radio"
                  name="import-mode"
                  value="merge"
                  checked={importMode === "merge"}
                  onChange={() => setImportMode("merge")}
                  className="mt-0.5 text-accent-ink focus:ring-indigo-500"
                />
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-ink">기존 목록에 병합 (권장)</span>
                  <span className="text-[11px] text-ink-subtle">
                    현재 담아둔 카드를 유지하고 새로운 카드만 중복 없이 추가합니다.
                  </span>
                </div>
              </label>

              <label
                htmlFor="import-mode-overwrite"
                aria-label="기존 목록 덮어쓰기"
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                  importMode === "overwrite"
                    ? "border-indigo-500 bg-accent-soft/50 dark:border-indigo-600"
                    : "border-line hover:bg-sunken"
                }`}
              >
                <input
                  id="import-mode-overwrite"
                  type="radio"
                  name="import-mode"
                  value="overwrite"
                  checked={importMode === "overwrite"}
                  onChange={() => setImportMode("overwrite")}
                  className="mt-0.5 text-accent-ink focus:ring-indigo-500"
                />
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-cost">기존 목록 덮어쓰기</span>
                  <span className="text-[11px] text-ink-subtle">
                    현재 담아둔 모든 카드를 삭제하고 백업 파일의 카드로 완전히 대체합니다.
                  </span>
                </div>
              </label>
            </fieldset>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className="rounded-lg border border-line px-4 py-2 text-xs font-medium text-ink-muted transition hover:bg-sunken"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-indigo-700"
              >
                JSON 파일 선택
              </button>
            </div>
          </div>
        </dialog>
      )}
    </section>
  );
}
