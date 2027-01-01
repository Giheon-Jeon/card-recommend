import { useState, useCallback, useEffect, useRef, lazy, Suspense } from "react";
import { LayoutGrid, WalletCards, Calculator, Keyboard, type LucideIcon } from "lucide-react";
import { useMyCards } from "@/lib/my-cards/myCards";
import { CatalogGallery } from "@/features/gallery/CatalogGallery";
import { GeminiApiKeyProvider } from "@/contexts/GeminiApiKeyContext";
import { ToastProvider } from "@/contexts/ToastContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { ThemeToggle } from "@/components/ThemeToggle";
import { OfflineStatusBanner } from "@/components/OfflineStatusBanner";
import { KeyboardShortcutsModal } from "@/components/KeyboardShortcutsModal";
import { LoadingSkeleton } from "@/components/motion/LoadingSkeleton";
import { useGlobalShortcuts } from "@/hooks/useGlobalShortcuts";
import { useToast } from "@/contexts/useToast";
import { replaceStoredSpending, type ConsumedShareLink } from "@/lib/share/shareLink";
import { categories } from "@/lib/catalog/loadCatalog";
import type { SpendingProfile } from "@/types/card";
import type { SharedSpendingNotice } from "@/features/simulator/SimulatorPage";
import { useCardChanges } from "@/lib/my-cards/cardChanges";

const MyCardsPage = lazy(() =>
  import("@/features/my-cards/MyCardsPage").then((m) => ({ default: m.MyCardsPage })),
);
const SimulatorPage = lazy(() =>
  import("@/features/simulator/SimulatorPage").then((m) => ({ default: m.SimulatorPage })),
);

/** 내 카드 개수 배지. 개수가 바뀌면 살짝 튀어 올라 담긴 것을 알려줍니다. */
function CountBadge({ count }: { count: number }) {
  // 개수가 바뀔 때마다 bump를 올려 배지를 새로 그리면서 커졌다 돌아오게 합니다. (처음 그릴 때는 그대로)
  const [prevCount, setPrevCount] = useState(count);
  const [bump, setBump] = useState(0);
  if (prevCount !== count) {
    setPrevCount(count);
    setBump((n) => n + 1);
  }

  return (
    <span
      key={bump}
      className={`${bump > 0 ? "anim-bump" : ""} num inline-block rounded-full bg-sunken px-1.5 py-px text-[10px] font-bold text-ink-muted sm:text-[11px]`}
    >
      {count}
    </span>
  );
}

type Tab = "gallery" | "myCards" | "simulator";

const TABS: { id: Tab; label: string; description: string; shortcutKey: string; icon: LucideIcon }[] = [
  { id: "gallery", label: "카드 갤러리", description: "국내 전체 카드 둘러보기", shortcutKey: "1", icon: LayoutGrid },
  { id: "myCards", label: "내 카드", description: "담아둔 카드 모아보기", shortcutKey: "2", icon: WalletCards },
  { id: "simulator", label: "혜택 시뮬레이터", description: "내 지출로 최적 카드 찾기", shortcutKey: "3", icon: Calculator },
];

/** 카드 한 장을 단순화한 워드마크 심볼 */
/** 로고(public/favicon.svg와 같은 그림). 브랜드 색은 테마와 관계없이 고정합니다. */
function BrandMark() {
  return (
    <svg viewBox="0 0 64 64" className="h-7 w-7 shrink-0" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#24744d" />
      <rect x="9" y="17" width="46" height="30" rx="5" fill="#ffffff" />
      <rect x="14" y="23" width="10" height="8" rx="1.8" fill="#efa831" />
      <path
        d="M30 39.5 L37 33 L42 37 L50 27.5"
        fill="none"
        stroke="#24744d"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="50" cy="27.5" r="2.6" fill="#24744d" />
    </svg>
  );
}

interface AppProps {
  /** 앱 시작 시 주소에서 읽은 공유 링크 상태 (#146) */
  initialShare?: ConsumedShareLink | null;
}

function AppContent({ initialShare }: AppProps) {
  const [tab, setTab] = useState<Tab>(() =>
    initialShare?.compare ? "gallery" : (initialShare?.tab ?? "gallery"),
  );
  // 공유 카드는 처음 한 번만 담습니다. 다른 화면에 다녀온 뒤에는 그사이 바꾼 비교함을 그대로 보여 줍니다.
  const [sharedCompareIds, setSharedCompareIds] = useState(initialShare?.compare);
  if (sharedCompareIds && tab !== "gallery") setSharedCompareIds(undefined);
  const toast = useToast();
  const shareToastShown = useRef(false);

  useEffect(() => {
    if (!initialShare || shareToastShown.current) return;
    shareToastShown.current = true;
    if (initialShare.compare) {
      toast.info(`공유된 카드 ${initialShare.compare.length}장을 비교함에 담았습니다.`);
    } else if (initialShare.spending) {
      toast.info(
        initialShare.ratioOnly
          ? "공유된 지출 비율을 시뮬레이터에 불러왔습니다."
          : "공유된 지출을 시뮬레이터에 불러왔습니다.",
      );
    }
  }, [initialShare, toast]);
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState(false);
  const myCards = useMyCards();
  const { changes: cardChanges } = useCardChanges(myCards.ids);
  // 질문형 추천에서 넘어온 예상 지출 안내 (없으면 공유 링크 안내를 씁니다)
  const [quizSpendingNotice, setQuizSpendingNotice] = useState<SharedSpendingNotice | null>(null);

  const handleOpenSimulatorWithSpending = useCallback((spending: SpendingProfile) => {
    const hasBackup = replaceStoredSpending(spending, categories);
    setQuizSpendingNotice({ source: "quiz", ratioOnly: false, hasBackup });
    setTab("simulator");
    window.scrollTo({ top: 0 });
  }, []);

  const handleFocusSearch = useCallback(() => {
    setTab("gallery");
    setTimeout(() => {
      const searchEl = document.getElementById("catalog-search-input") as HTMLInputElement | null;
      searchEl?.focus();
    }, 0);
  }, []);

  const handleToggleCompare = useCallback(() => {
    setTab("gallery");
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent("card-tracker:toggle-compare"));
    }, 0);
  }, []);

  useGlobalShortcuts({
    onSelectTab: (nextTab) => setTab(nextTab),
    onFocusSearch: handleFocusSearch,
    onToggleCompare: handleToggleCompare,
    onToggleHelpModal: () => setIsShortcutsModalOpen((prev) => !prev),
    onEscape: () => setIsShortcutsModalOpen(false),
  });

  return (
    <div className="min-h-screen bg-paper text-ink">
      <OfflineStatusBanner />
      {/* 주의: header에 backdrop-filter가 있으면 안쪽 fixed 탭바의 기준이 header가 되므로 sm 이상에서만 적용 */}
      <header className="no-print sticky top-0 z-30 border-b border-line bg-paper sm:bg-paper/90 sm:backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:h-16 sm:px-6">
          <h1 className="flex items-center gap-2.5 text-[17px] font-bold tracking-tight text-ink">
            <BrandMark />
            카드 혜택 트래커
          </h1>

          {/* 데스크톱: 헤더 안 탭 / 모바일: 화면 하단 고정 탭바 (하나의 nav를 반응형으로 배치) */}
          <nav
            aria-label="주요 화면"
            className="fixed inset-x-0 bottom-0 z-40 grid h-[var(--tabbar-h)] grid-cols-3 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md sm:static sm:h-full sm:z-auto sm:flex sm:items-stretch sm:gap-1 sm:border-0 sm:bg-transparent sm:pb-0 sm:backdrop-blur-none"
          >
            {TABS.map((t) => {
              const Icon = t.icon;
              const isActive = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-keyshortcuts={t.shortcutKey}
                  aria-current={isActive ? "page" : undefined}
                  title={t.description}
                  onClick={() => setTab(t.id)}
                  className={`relative flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-semibold transition-colors sm:flex-row sm:gap-2 sm:px-3 sm:py-0 sm:text-[15px] ${
                    isActive ? "text-accent-ink" : "text-ink-subtle hover:text-ink"
                  }`}
                >
                  <Icon className="h-5 w-5 sm:h-4 sm:w-4" aria-hidden="true" strokeWidth={isActive ? 2.4 : 2} />
                  <span className="flex items-center gap-1.5">
                    {t.label}
                    {t.id === "myCards" && myCards.ids.length > 0 && <CountBadge count={myCards.ids.length} />}
                    {t.id === "myCards" && cardChanges.length > 0 && (
                      <span className="relative -ml-1 flex h-2 w-2" data-testid="card-change-dot">
                        <span className="h-2 w-2 rounded-full bg-mark" aria-hidden="true" />
                        <span className="sr-only">정보가 바뀐 카드 {cardChanges.length}장</span>
                      </span>
                    )}
                  </span>
                  {/* 선택 표시줄: 고른 탭에서 가운데부터 양옆으로 펼쳐집니다 */}
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-6 top-0 h-0.5 rounded-full bg-accent transition-transform duration-300 ease-out sm:inset-x-3 sm:top-auto sm:bottom-0 ${
                      isActive ? "scale-x-100" : "scale-x-0"
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsShortcutsModalOpen(true)}
              aria-label="키보드 단축키 도움말 열기"
              title="키보드 단축키 안내 (?)"
              data-testid="open-shortcuts-modal-btn"
              className="hidden h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-ink-subtle transition-colors hover:bg-sunken hover:text-ink sm:flex"
            >
              <Keyboard className="h-4 w-4" aria-hidden="true" />
              <kbd className="rounded border border-line-strong px-1 font-sans text-[11px] font-semibold">?</kbd>
            </button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 pb-8 sm:px-6 sm:pt-8 sm:pb-12">
        <Suspense fallback={<LoadingSkeleton />}>
          {/* 탭 전환 시 살짝 페이드. 하단 고정 요소의 기준이 바뀌지 않도록 이동(transform) 없이 투명도만 씁니다. */}
          <div key={tab} className="anim-fade-in">
            {tab === "gallery" && (
              <CatalogGallery
                myCards={myCards}
                initialCompareIds={sharedCompareIds}
                onOpenSimulatorWithSpending={handleOpenSimulatorWithSpending}
              />
            )}
            {tab === "myCards" && <MyCardsPage myCards={myCards} />}
            {tab === "simulator" && (
              <SimulatorPage
                myCards={myCards}
                onGoToGallery={() => setTab("gallery")}
                sharedSpending={
                  quizSpendingNotice ??
                  (initialShare?.spending
                    ? { ratioOnly: Boolean(initialShare.ratioOnly), hasBackup: initialShare.hasSpendingBackup }
                    : null)
                }
              />
            )}
          </div>
        </Suspense>
      </main>

      <KeyboardShortcutsModal
        isOpen={isShortcutsModalOpen}
        onClose={() => setIsShortcutsModalOpen(false)}
      />
    </div>
  );
}

export default function App({ initialShare = null }: AppProps = {}) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <GeminiApiKeyProvider>
          <AppContent initialShare={initialShare} />
        </GeminiApiKeyProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
