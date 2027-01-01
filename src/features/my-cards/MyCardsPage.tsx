import { useMemo, useRef, useState } from "react";
import { CalendarPlus, Download, RefreshCw, Trash2, Upload, WalletCards } from "lucide-react";
import type { CatalogEntry } from "@/types/catalog";
import type { ImportMode } from "@/types/importer";
import type { MyCards } from "@/lib/my-cards/myCards";
import { downloadMyCardsBackup, parseAndValidateMyCardsBackup } from "@/lib/my-cards/myCardsBackup";
import { buildCalendarEvents, downloadCalendar } from "@/lib/my-cards/calendarExport";
import { groupByIssuer, summarizeMyCards } from "@/lib/my-cards/myCardsSummary";
import { useCustomCards } from "@/lib/my-cards/customCards";
import { catalogCards, categories, categoryIds } from "@/lib/catalog/loadCatalog";
import { readStoredSpending } from "@/lib/spending/spendingProfile";
import { readStoredHistory } from "@/lib/spending/spendingHistory";
import { readStoredMerchantSpending } from "@/lib/spending/merchantSpending";
import { buildRenewalChecks, buildSpendingMix } from "@/lib/my-cards/renewalCheck";
import { buildPaymentGuide, pickGuideSpending } from "@/lib/my-cards/paymentGuide";
import { catalogEntryToCard } from "@/lib/catalog/cardConverter";
import { formatWon } from "@/lib/format";
import { useToast } from "@/contexts/useToast";
import { CardDetailModal } from "@/components/CardDetailModal";
import { MyCardRow } from "@/features/my-cards/MyCardRow";
import { CustomCardsSection } from "@/features/my-cards/CustomCardsSection";
import { ImportBackupDialog } from "@/features/my-cards/ImportBackupDialog";
import { SignedWon } from "@/features/my-cards/SignedWon";
import { CardChangeNotice } from "@/features/my-cards/CardChangeNotice";
import { useCardChanges } from "@/lib/my-cards/cardChanges";
import { RenewalCheckSection } from "@/features/my-cards/RenewalCheckSection";
import { PaymentGuideSection } from "@/features/my-cards/PaymentGuideSection";

const categoryLabelById = new Map(categories.map((c) => [c.id, c.label]));
const categoryLabel = (id: string) => categoryLabelById.get(id) ?? id;

/** 실적·연회비 손익 계산에 쓰는 기본 월 지출액 */
const DEFAULT_MONTHLY_SPEND = 500000;

const GHOST_BUTTON =
  "flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-ink-muted transition-colors hover:bg-sunken hover:text-ink";

interface MyCardsPageProps {
  myCards: MyCards;
  /** D-Day 산출 기준 일자 (테스트 및 시뮬레이션용) */
  currentDate?: Date | string | number;
}

/** 내 카드: 담아 둔 카드의 실적·연회비 손익 관리, 백업/복원, 직접 등록한 카드 */
export function MyCardsPage({ myCards, currentDate }: MyCardsPageProps) {
  const toast = useToast();
  const customCards = useCustomCards(categoryIds);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<CatalogEntry | null>(null);
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false);
  const [importMode, setImportMode] = useState<ImportMode>("merge");
  const [globalSpend, setGlobalSpend] = useState(DEFAULT_MONTHLY_SPEND);
  /** 카드별로 따로 정한 월 사용액 (없으면 globalSpend) */
  const [cardSpends, setCardSpends] = useState<Record<number, number>>({});
  /** 카테고리 지출 비율: 최근 지출 기록, 없으면 시뮬레이터 지출 */
  const [mix, setMix] = useState(() => buildSpendingMix(readStoredHistory(categoryIds), readStoredSpending(categories)));
  /** 결제 가이드에 쓸 지출: 시뮬레이터 지출, 없으면 최근 지출 기록 평균 */
  const [guideSpending, setGuideSpending] = useState(() =>
    pickGuideSpending(readStoredSpending(categories), readStoredHistory(categoryIds), readStoredMerchantSpending()),
  );

  const entries = useMemo(() => {
    const idSet = new Set(myCards.ids);
    return catalogCards.filter((c) => idSet.has(c.sourceId));
  }, [myCards.ids]);

  const { statusById, overview } = useMemo(
    () =>
      summarizeMyCards(entries, {
        spendOf: (id) => cardSpends[id],
        defaultSpend: globalSpend,
        metaOf: myCards.getCardMeta,
        currentDate,
        mix,
      }),
    [entries, cardSpends, globalSpend, myCards.getCardMeta, currentDate, mix],
  );
  const paymentGuide = useMemo(() => {
    if (!guideSpending) return null;
    const cards = [...entries.map(catalogEntryToCard), ...customCards.cards];
    return buildPaymentGuide(cards, guideSpending.spending, guideSpending.merchantSpending);
  }, [entries, customCards.cards, guideSpending]);
  const renewalChecks = useMemo(
    () => buildRenewalChecks(entries, statusById, mix, new Set(myCards.ids)),
    [entries, statusById, mix, myCards.ids],
  );
  const issuerStats = useMemo(() => groupByIssuer(entries), [entries]);
  const { changes, acknowledge } = useCardChanges(myCards.ids);

  const loadSimulatorSpend = () => {
    const simulatorSpending = readStoredSpending(categories);
    setMix(buildSpendingMix(readStoredHistory(categoryIds), simulatorSpending));
    setGuideSpending(pickGuideSpending(simulatorSpending, readStoredHistory(categoryIds), readStoredMerchantSpending()));
    const total = Object.values(simulatorSpending).reduce((sum, val) => sum + val, 0);
    if (total > 0) {
      setGlobalSpend(total);
      toast.success(`시뮬레이터 지출 총액 ${formatWon(total)}을 불러왔습니다.`);
    } else {
      toast.info("시뮬레이터에 등록된 지출 내역이 없습니다. (0원)");
    }
  };

  const clearAll = () => {
    if (myCards.ids.length === 0) return;
    if (window.confirm("담아둔 모든 카드를 삭제하시겠습니까?")) {
      myCards.clear();
      toast.info("담아둔 모든 카드를 삭제했습니다.");
    }
  };

  const downloadBackup = () => {
    if (myCards.ids.length === 0 && customCards.cards.length === 0) {
      toast.error("백업할 카드가 없습니다.");
      return;
    }
    downloadMyCardsBackup(myCards.ids, myCards.items, customCards.cards);
    toast.success("내 카드 목록 백업 파일이 다운로드되었습니다.");
  };

  const exportCalendar = () => {
    const now = currentDate === undefined ? new Date() : new Date(currentDate);
    const events = buildCalendarEvents(entries, statusById, now);
    if (events.length === 0) {
      toast.error("내보낼 일정이 없습니다. 청구월을 정한 연회비 카드나 실적을 더 채워야 하는 카드가 있어야 합니다.");
      return;
    }
    downloadCalendar(events, now);
    const feeCount = events.filter((event) => event.kind === "annualFee").length;
    const noMonthCount = entries.filter((entry) => {
      const renewal = statusById.get(entry.sourceId)!.renewal;
      return renewal.annualFee > 0 && !renewal.annualFeeDday;
    }).length;
    const noMonthNote = noMonthCount > 0 ? ` 청구월을 정하지 않은 카드 ${noMonthCount}장은 연회비 일정에서 빠졌습니다.` : "";
    toast.success(
      `캘린더 파일이 다운로드되었습니다. (연회비 청구일 ${feeCount}건, 실적 마감일 ${events.length - feeCount}건)${noMonthNote}`,
    );
  };

  const restoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const result = parseAndValidateMyCardsBackup(await file.text());
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      const added = myCards.importIds(result.cardIds, importMode, result.items);
      // 직접 등록한 카드는 백업에 들어 있을 때만 반영합니다. (구버전 백업으로 덮어써도 유지)
      const customCount = result.customCards ? customCards.importCards(result.customCards, importMode) : 0;
      const customNote = customCount > 0 ? ` 직접 등록한 카드 ${customCount}장도 함께 불러왔습니다.` : "";
      toast.success(
        importMode === "overwrite"
          ? `기존 카드를 대체하여 총 ${result.count}장을 불러왔습니다.${customNote}`
          : `카드 ${result.count}장을 성공적으로 불러왔습니다. (신규 추가: ${added}장)${customNote}`,
      );
      setIsImportDialogOpen(false);
    } catch {
      toast.error("파일을 읽는 도중 오류가 발생했습니다.");
    }
  };

  return (
    <section className="flex flex-col gap-5">
      <input
        type="file"
        ref={fileInputRef}
        accept=".json,application/json"
        className="hidden"
        aria-label="내 카드 백업 JSON 파일 업로드"
        data-testid="my-cards-file-input"
        onChange={restoreBackup}
      />

      <CardChangeNotice changes={changes} onAcknowledge={acknowledge} />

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
                onClick={exportCalendar}
                className={GHOST_BUTTON}
                title="연회비 청구일과 실적 마감일을 캘린더 파일(ICS)로 내보내기"
              >
                <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                캘린더 내보내기
              </button>
              <button type="button" onClick={downloadBackup} className={GHOST_BUTTON} title="내 카드 목록을 JSON 파일로 백업">
                <Download className="h-4 w-4" aria-hidden="true" />
                백업 다운로드
              </button>
              <button
                type="button"
                onClick={() => setIsImportDialogOpen(true)}
                className={GHOST_BUTTON}
                title="JSON 파일에서 내 카드 목록 불러오기"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                불러오기
              </button>
              <button
                type="button"
                onClick={clearAll}
                className={`${GHOST_BUTTON} hover:text-cost`}
                title="담아둔 모든 카드 비우기"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                전체 비우기
              </button>
            </div>
          </header>

          <dl className="grid grid-cols-2 gap-y-4 rounded-xl border border-line bg-surface px-5 py-4 sm:grid-cols-4 sm:divide-x sm:divide-line sm:px-0">
            <div className="sm:px-5">
              <dt className="text-[13px] text-ink-subtle">
                연회비 합계{overview.knownFeeCount < entries.length ? " (정보 있는 카드만)" : ""}
              </dt>
              <dd className="num mt-1 text-xl font-bold text-ink">{formatWon(overview.annualFee)}</dd>
            </div>
            <div className="sm:px-5">
              <dt className="text-[13px] text-ink-subtle">연간 예상 혜택</dt>
              <dd className="num mt-1 text-xl font-bold text-ink">{formatWon(overview.annualBenefit)}</dd>
            </div>
            <div className="sm:px-5">
              <dt className="text-[13px] text-ink-subtle">연간 순혜택</dt>
              <dd className="mt-1 text-xl font-bold">
                <SignedWon value={overview.annualNet} />
              </dd>
            </div>
            <div className="sm:px-5">
              <dt className="text-[13px] text-ink-subtle">전월 실적</dt>
              <dd className="mt-1 flex flex-wrap items-center gap-1.5">
                <span data-testid="overview-met-count" className="text-[15px] font-bold text-ink">
                  총 {entries.length}장 중 {overview.metCount}장 달성
                </span>
              </dd>
            </div>
          </dl>

          <div
            data-testid="performance-tracker-control-bar"
            className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
              {overview.maxCount > 0 && (
                <span className="rounded bg-accent-soft px-1.5 py-0.5 font-semibold text-accent-ink">
                  최고 혜택 {overview.maxCount}장
                </span>
              )}
              {overview.unmetCount > 0 && (
                <span className="rounded bg-mark-soft px-1.5 py-0.5 font-semibold text-mark-ink">
                  미달성 {overview.unmetCount}장
                </span>
              )}
              {overview.urgentAnnualFeeCount > 0 && (
                <span data-testid="overview-urgent-fee-count" className="rounded bg-cost-soft px-1.5 py-0.5 font-semibold text-cost">
                  연회비 청구 임박 {overview.urgentAnnualFeeCount}장
                </span>
              )}
              <span className="text-ink-subtle">월 지출액을 기준으로 실적 달성과 연회비 손익을 계산합니다.</span>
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
                onClick={loadSimulatorSpend}
                className="flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold text-accent-ink transition-colors hover:bg-accent-soft"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                시뮬레이터 지출 가져오기
              </button>
            </div>
          </div>

          <ul className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface">
            {entries.map((entry) => (
              <MyCardRow
                key={entry.sourceId}
                entry={entry}
                status={statusById.get(entry.sourceId)!}
                currentDate={currentDate}
                onUpdateMeta={myCards.updateCardMeta}
                onChangeSpend={(id, spend) => setCardSpends((prev) => ({ ...prev, [id]: spend }))}
                onShowDetail={setSelected}
                onRemove={myCards.remove}
              />
            ))}
          </ul>

          <PaymentGuideSection guide={paymentGuide} source={guideSpending} categoryLabel={categoryLabel} />

          <RenewalCheckSection items={renewalChecks} mix={mix} onShowDetail={setSelected} />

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

      <CustomCardsSection customCards={customCards} />

      <CardDetailModal
        entry={selected}
        onClose={() => setSelected(null)}
        inMyCards={selected ? myCards.has(selected.sourceId) : false}
        onToggleMyCards={(e) => myCards.toggle(e.sourceId)}
      />

      {isImportDialogOpen && (
        <ImportBackupDialog
          currentCount={entries.length}
          mode={importMode}
          onModeChange={setImportMode}
          onChooseFile={() => fileInputRef.current?.click()}
          onClose={() => setIsImportDialogOpen(false)}
        />
      )}
    </section>
  );
}
