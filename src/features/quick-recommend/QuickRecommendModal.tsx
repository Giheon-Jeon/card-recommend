import { useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, Plus, RotateCcw, Sparkles, X } from "lucide-react";
import type { CardType, CategoryId, SpendingProfile } from "@/types/card";
import type { MyCards } from "@/lib/my-cards/myCards";
import { categories, categoryIds, findCatalogEntryByCardId } from "@/lib/catalog/loadCatalog";
import { getRecommendableCatalogCards } from "@/lib/catalog/recommendableCards";
import { MAX_FOCUS, recommendByAnswers, type QuickAnswers } from "@/lib/recommendation/quickRecommend";
import { useModalBehavior } from "@/hooks/useModalBehavior";
import { formatWon } from "@/lib/format";

interface QuickRecommendModalProps {
  myCards: MyCards;
  onClose: () => void;
  /** 답변으로 만든 예상 지출을 시뮬레이터에서 이어 보기 */
  onOpenSimulator: (spending: SpendingProfile) => void;
}

interface Choice<T> {
  value: T;
  label: string;
  hint?: string;
}

const SPEND_CHOICES: Choice<number>[] = [
  { value: 300_000, label: "30만원 안팎" },
  { value: 500_000, label: "50만원 안팎" },
  { value: 1_000_000, label: "100만원 안팎" },
  { value: 1_500_000, label: "150만원 이상" },
];

const FEE_CHOICES: Choice<number | null>[] = [
  { value: 0, label: "연회비 없는 카드만" },
  { value: 10_000, label: "1만원까지" },
  { value: 30_000, label: "3만원까지" },
  { value: null, label: "상관없어요", hint: "혜택이 크면 연회비가 높아도 괜찮아요" },
];

const TYPE_CHOICES: Choice<CardType | "any">[] = [
  { value: "credit", label: "신용카드" },
  { value: "check", label: "체크카드", hint: "쓴 만큼 바로 통장에서 빠져나가요" },
  { value: "any", label: "상관없어요" },
];

/** "그 외 일반가맹점"은 고를 곳이 아니므로 뺍니다. */
const FOCUS_CHOICES = categories.filter((c) => c.id !== "etc");
const CATEGORY_LABEL = new Map(categories.map((c) => [c.id, c.label]));

const STEP_TITLES = [
  "한 달에 카드를 얼마나 쓰세요?",
  "주로 어디에 쓰세요?",
  "연회비는 얼마까지 괜찮으세요?",
  "어떤 카드를 원하세요?",
] as const;
const QUESTION_COUNT = STEP_TITLES.length;

const OPTION_CLASS =
  "flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-[15px] font-semibold transition-colors";
const optionState = (selected: boolean) =>
  selected
    ? "border-accent bg-accent-soft text-accent-ink"
    : "border-line bg-surface text-ink hover:border-line-strong hover:bg-sunken";

/**
 * 질문 네 개에 답하면 전체 카드 중 월 순혜택이 큰 카드 세 장을 추천하는 창.
 * 답변으로 예상 지출을 만들고, 시뮬레이터와 같은 계산(rankCards)으로 순위를 매깁니다.
 */
export function QuickRecommendModal({ myCards, onClose, onOpenSimulator }: QuickRecommendModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useModalBehavior(dialogRef, true, onClose);

  const [step, setStep] = useState(0);
  const [monthlySpend, setMonthlySpend] = useState<number | null>(null);
  const [focus, setFocus] = useState<CategoryId[]>([]);
  const [maxAnnualFee, setMaxAnnualFee] = useState<number | null | undefined>(undefined);
  const [cardType, setCardType] = useState<CardType | "any" | null>(null);

  const isResult = step === QUESTION_COUNT;
  // 결과 화면에서 "담기"를 눌러 다시 그려질 때 순위를 다시 계산하지 않도록 답변이 같으면 재사용합니다.
  const result = useMemo(() => {
    if (!isResult || monthlySpend === null || maxAnnualFee === undefined || cardType === null) return null;
    const answers: QuickAnswers = { monthlySpend, focus, maxAnnualFee, cardType };
    return recommendByAnswers(getRecommendableCatalogCards(), answers, categoryIds);
  }, [isResult, monthlySpend, focus, maxAnnualFee, cardType]);

  const next = () => setStep((s) => Math.min(s + 1, QUESTION_COUNT));
  const back = () => setStep((s) => Math.max(s - 1, 0));
  const restart = () => {
    setStep(0);
    setMonthlySpend(null);
    setFocus([]);
    setMaxAnnualFee(undefined);
    setCardType(null);
  };
  const toggleFocus = (id: CategoryId) =>
    setFocus((prev) => (prev.includes(id) ? prev.filter((f) => f !== id) : prev.length < MAX_FOCUS ? [...prev, id] : prev));

  /** 하나만 고르는 질문: 고르면 바로 다음 질문으로 넘어갑니다. */
  const renderSingle = <T,>(choices: Choice<T>[], selected: T | null | undefined, onSelect: (value: T) => void) => (
    <div className="flex flex-col gap-2">
      {choices.map((choice) => {
        const isSelected = selected === choice.value;
        return (
          <button
            key={choice.label}
            type="button"
            aria-pressed={isSelected}
            onClick={() => {
              onSelect(choice.value);
              next();
            }}
            className={`${OPTION_CLASS} ${optionState(isSelected)}`}
          >
            <span className="flex flex-col gap-0.5">
              {choice.label}
              {choice.hint && <span className="text-[13px] font-medium text-ink-subtle">{choice.hint}</span>}
            </span>
            {isSelected && <Check className="h-5 w-5 shrink-0" aria-hidden="true" strokeWidth={2.5} />}
          </button>
        );
      })}
    </div>
  );

  return (
    <dialog
      ref={dialogRef}
      open
      aria-modal="true"
      aria-labelledby="quick-recommend-title"
      data-testid="quick-recommend-modal"
      className="fixed inset-0 z-50 m-0 flex h-full w-full max-h-none max-w-none items-end justify-center border-none bg-transparent p-0 sm:items-center sm:p-4 anim-fade-in"
    >
      <button
        type="button"
        aria-label="대화상자 닫기"
        aria-hidden="true"
        tabIndex={-1}
        onClick={onClose}
        className="fixed inset-0 -z-10 h-full w-full cursor-default border-none bg-slate-900/50 backdrop-blur-sm"
      />
      <div className="anim-rise-in relative z-10 flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-surface shadow-2xl sm:rounded-2xl dark:border dark:border-slate-800">
        <header className="flex items-center gap-2 border-b border-line px-4 py-3">
          {step > 0 && !isResult ? (
            <button
              type="button"
              onClick={back}
              aria-label="이전 질문"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-subtle hover:bg-sunken hover:text-ink"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : (
            <Sparkles className="ml-2 h-5 w-5 text-accent" aria-hidden="true" />
          )}
          <h2 id="quick-recommend-title" className="text-[15px] font-bold text-ink">
            질문으로 카드 추천받기
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg text-ink-subtle hover:bg-sunken hover:text-ink"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="overflow-y-auto px-5 pt-4 pb-5">
          {!isResult ? (
            <div key={step} className="anim-fade-in flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <p className="num text-[13px] font-semibold text-accent-ink" data-testid="quick-recommend-progress">
                  {step + 1} / {QUESTION_COUNT}
                </p>
                <div className="flex gap-1" aria-hidden="true">
                  {STEP_TITLES.map((title, i) => (
                    <span key={title} className={`h-1 flex-1 rounded-full ${i <= step ? "bg-accent" : "bg-sunken"}`} />
                  ))}
                </div>
                <h3 className="mt-1 text-xl font-bold text-ink">{STEP_TITLES[step]}</h3>
                {step === 1 && (
                  <p className="text-sm text-ink-subtle">최대 {MAX_FOCUS}곳까지 고를 수 있어요. 없으면 그냥 넘어가도 돼요.</p>
                )}
              </div>

              {step === 0 && renderSingle(SPEND_CHOICES, monthlySpend, setMonthlySpend)}
              {step === 1 && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    {FOCUS_CHOICES.map((category) => {
                      const isSelected = focus.includes(category.id);
                      const isFull = !isSelected && focus.length >= MAX_FOCUS;
                      return (
                        <button
                          key={category.id}
                          type="button"
                          aria-pressed={isSelected}
                          disabled={isFull}
                          onClick={() => toggleFocus(category.id)}
                          className={`${OPTION_CLASS} min-h-11 px-3 py-2 text-sm ${optionState(isSelected)} disabled:cursor-not-allowed disabled:opacity-40`}
                        >
                          {category.label}
                          {isSelected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" strokeWidth={2.5} />}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={next}
                    className="h-12 rounded-xl bg-accent text-[15px] font-bold text-white transition-colors hover:bg-accent-hover"
                  >
                    {focus.length > 0 ? `${focus.length}곳 골랐어요 · 다음` : "건너뛰기"}
                  </button>
                </>
              )}
              {step === 2 && renderSingle(FEE_CHOICES, maxAnnualFee, setMaxAnnualFee)}
              {step === 3 && renderSingle(TYPE_CHOICES, cardType, setCardType)}
            </div>
          ) : (
            <div className="anim-fade-in flex flex-col gap-4" data-testid="quick-recommend-result">
              <div className="flex flex-col gap-1">
                <h3 className="text-xl font-bold text-ink">이 카드들이 잘 맞아요</h3>
                <p className="text-sm text-ink-subtle">
                  답변으로 만든 예상 지출(월 {formatWon(monthlySpend ?? 0)})로 계산한 추정치예요. 연회비를 뺀 월 순혜택 순입니다.
                </p>
              </div>

              {result && result.picks.length > 0 ? (
                <ol className="flex flex-col gap-2.5">
                  {result.picks.map(({ evaluation, topCategories }, index) => {
                    const { card } = evaluation;
                    const entry = findCatalogEntryByCardId(card.id);
                    const isMine = entry ? myCards.has(entry.sourceId) : false;
                    return (
                      <li
                        key={card.id}
                        className="anim-rise-in flex gap-3 rounded-xl border border-line p-3"
                        style={{ animationDelay: `${index * 70}ms` }}
                      >
                        <span
                          className={`num flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                            index === 0 ? "bg-accent text-white" : "bg-sunken text-ink-muted"
                          }`}
                          aria-label={`${index + 1}위`}
                        >
                          {index + 1}
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <p className="text-[13px] text-ink-subtle">
                            {card.issuer} · {card.cardType === "credit" ? "신용" : "체크"} · 연회비{" "}
                            {card.annualFee > 0 ? formatWon(card.annualFee) : "없음"}
                          </p>
                          <p className="truncate text-[15px] font-bold text-ink">{card.name}</p>
                          <p className="text-sm text-ink">
                            월 순혜택 <strong className="num text-accent-ink">약 {formatWon(evaluation.netMonthlyBenefit)}</strong>
                          </p>
                          {topCategories.length > 0 && (
                            <p className="text-[13px] text-ink-subtle">
                              {topCategories
                                .map((c) => `${CATEGORY_LABEL.get(c.category) ?? c.category} ${formatWon(c.benefitAmount)}`)
                                .join(" · ")}
                            </p>
                          )}
                        </div>
                        {entry && (
                          <button
                            type="button"
                            aria-pressed={isMine}
                            aria-label={isMine ? `${card.name} 내 카드에서 빼기` : `${card.name} 내 카드에 담기`}
                            onClick={() => myCards.toggle(entry.sourceId)}
                            className={`flex h-9 shrink-0 items-center gap-1 self-center rounded-lg border px-2.5 text-[13px] font-semibold transition-colors ${
                              isMine
                                ? "border-accent bg-accent-soft text-accent-ink"
                                : "border-line text-ink-muted hover:border-line-strong hover:text-ink"
                            }`}
                          >
                            {isMine ? (
                              <Check className="h-4 w-4" aria-hidden="true" strokeWidth={2.5} />
                            ) : (
                              <Plus className="h-4 w-4" aria-hidden="true" />
                            )}
                            {isMine ? "담음" : "담기"}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="rounded-xl bg-sunken px-4 py-6 text-center text-sm text-ink-muted" data-testid="quick-recommend-empty">
                  조건에 맞으면서 이 지출로 혜택을 받을 수 있는 카드를 찾지 못했어요.
                  <br />
                  연회비나 카드 종류 조건을 넓혀 보세요.
                </p>
              )}

              <div className="flex flex-col gap-2 sm:flex-row-reverse">
                {result && (
                  <button
                    type="button"
                    onClick={() => onOpenSimulator(result.spending)}
                    className="h-12 flex-1 rounded-xl bg-accent px-4 text-[15px] font-bold text-white transition-colors hover:bg-accent-hover"
                  >
                    시뮬레이터에서 자세히 보기
                  </button>
                )}
                <button
                  type="button"
                  onClick={restart}
                  className="flex h-12 items-center justify-center gap-1.5 rounded-xl border border-line px-4 text-[15px] font-semibold text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  다시 하기
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
