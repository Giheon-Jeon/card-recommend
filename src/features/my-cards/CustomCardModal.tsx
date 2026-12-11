import { useId, useRef, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import type { BenefitType, CardType, Category } from "@/types/card";
import { useModalBehavior } from "@/hooks/useModalBehavior";
import { CUSTOM_CARD_LIMITS, type CustomCard, type CustomCardMutation } from "@/lib/my-cards/customCards";

interface CustomCardModalProps {
  isOpen: boolean;
  categories: Category[];
  /** 수정할 카드. 없으면 새 카드 등록 */
  editingCard?: CustomCard | null;
  onClose: () => void;
  /** 저장 요청. 검증 실패 시 errors를 돌려주면 폼에 표시합니다. */
  onSubmit: (input: unknown) => CustomCardMutation;
}

interface BenefitDraft {
  key: string;
  category: string;
  type: BenefitType;
  ratePercent: string;
  cap: string;
}

interface TierDraft {
  key: string;
  minSpend: string;
  benefits: BenefitDraft[];
}

interface CardDraft {
  name: string;
  issuer: string;
  cardType: CardType;
  annualFee: string;
  tiers: TierDraft[];
}

const BENEFIT_TYPE_LABELS: Record<BenefitType, string> = {
  discount: "할인",
  point: "적립",
  cashback: "캐시백",
};

let draftKeySeq = 0;
const nextKey = () => `k${++draftKeySeq}`;

const emptyBenefit = (category = ""): BenefitDraft => ({
  key: nextKey(),
  category,
  type: "discount",
  ratePercent: "",
  cap: "",
});

function draftFromCard(card?: CustomCard | null): CardDraft {
  if (!card) {
    return {
      name: "",
      issuer: "",
      cardType: "credit",
      annualFee: "0",
      tiers: [{ key: nextKey(), minSpend: "300000", benefits: [emptyBenefit()] }],
    };
  }
  return {
    name: card.name,
    issuer: card.issuer,
    cardType: card.cardType,
    annualFee: String(card.annualFee),
    tiers: card.tiers.map((tier) => ({
      key: nextKey(),
      minSpend: String(tier.minSpend),
      benefits: tier.benefits.map((b) => ({
        key: nextKey(),
        category: b.category,
        type: b.type,
        ratePercent: String(Math.round(b.rate * 10000) / 100),
        cap: b.capPerMonth !== undefined ? String(b.capPerMonth) : "",
      })),
    })),
  };
}

/** 숫자 입력 문자열(쉼표 허용)을 정수로. 빈 값은 undefined, 숫자가 아니면 NaN */
const parseAmount = (text: string): number | undefined => {
  const cleaned = text.replace(/[,\s원]/g, "");
  if (cleaned === "") return undefined;
  return /^\d+$/.test(cleaned) ? Number(cleaned) : Number.NaN;
};

function draftToInput(draft: CardDraft) {
  return {
    name: draft.name,
    issuer: draft.issuer,
    cardType: draft.cardType,
    annualFee: parseAmount(draft.annualFee) ?? 0,
    tiers: draft.tiers.map((tier) => ({
      minSpend: parseAmount(tier.minSpend) ?? 0,
      benefits: tier.benefits.map((b) => {
        const percent = Number(b.ratePercent.replace(/[%\s]/g, ""));
        const cap = parseAmount(b.cap);
        return {
          category: b.category,
          type: b.type,
          rate: b.ratePercent.trim() === "" ? Number.NaN : percent / 100,
          ...(cap !== undefined ? { capPerMonth: cap } : {}),
        };
      }),
    })),
  };
}

const fieldClass =
  "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none transition-colors placeholder:text-ink-subtle focus:border-accent";
const smallFieldClass =
  "h-9 w-full rounded-md border border-line bg-surface px-2 text-[13px] text-ink outline-none transition-colors placeholder:text-ink-subtle focus:border-accent";

/**
 * [Issue #142] 커스텀 카드 등록/편집 모달.
 * 기본 정보 + 전월실적 구간별 카테고리 혜택(할인·적립률, 월 한도)을 입력합니다.
 */
export function CustomCardModal({ isOpen, categories, editingCard, onClose, onSubmit }: CustomCardModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const errorId = useId();
  const [draft, setDraft] = useState<CardDraft>(() => draftFromCard(editingCard));
  const [errors, setErrors] = useState<string[]>([]);

  useModalBehavior(dialogRef, isOpen, onClose);

  if (!isOpen) return null;

  const isEdit = Boolean(editingCard);

  const updateTier = (tierKey: string, patch: Partial<TierDraft>) =>
    setDraft((d) => ({ ...d, tiers: d.tiers.map((t) => (t.key === tierKey ? { ...t, ...patch } : t)) }));

  const updateBenefit = (tierKey: string, benefitKey: string, patch: Partial<BenefitDraft>) =>
    setDraft((d) => ({
      ...d,
      tiers: d.tiers.map((t) =>
        t.key === tierKey
          ? { ...t, benefits: t.benefits.map((b) => (b.key === benefitKey ? { ...b, ...patch } : b)) }
          : t,
      ),
    }));

  const addTier = () =>
    setDraft((d) => {
      const last = d.tiers[d.tiers.length - 1];
      const nextMin = (parseAmount(last?.minSpend ?? "0") || 0) + 300000;
      // 다음 구간은 직전 구간 혜택을 복사해 시작 (보통 상위 구간은 같은 카테고리에 더 높은 혜택)
      const benefits = last
        ? last.benefits.map((b) => ({ ...b, key: nextKey() }))
        : [emptyBenefit()];
      return { ...d, tiers: [...d.tiers, { key: nextKey(), minSpend: String(nextMin), benefits }] };
    });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const result = onSubmit(draftToInput(draft));
    if (result.ok) {
      setErrors([]);
      onClose();
    } else {
      setErrors(result.errors);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      open
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="custom-card-modal"
      className="fixed inset-0 z-50 m-0 flex h-full w-full max-h-none max-w-none items-end justify-center border-none bg-transparent p-0 sm:items-center sm:p-4"
    >
      <button
        type="button"
        aria-hidden="true"
        tabIndex={-1}
        onClick={onClose}
        className="fixed inset-0 -z-10 h-full w-full cursor-default border-none bg-neutral-950/50"
      />

      <form
        onSubmit={handleSubmit}
        noValidate
        aria-describedby={errors.length > 0 ? errorId : undefined}
        className="relative z-10 flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-[0_20px_60px_rgb(0_0_0/0.25)] sm:rounded-2xl"
      >
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 id={titleId} className="text-lg font-bold text-ink">
              {isEdit ? "직접 등록한 카드 수정" : "카드 직접 등록"}
            </h2>
            <p className="mt-0.5 text-[13px] text-ink-subtle">
              카탈로그에 없는 카드나, 전월실적 구간별 혜택을 정확히 아는 카드를 입력하면 시뮬레이터 계산에 바로 반영됩니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="카드 등록 닫기"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-subtle hover:bg-sunken hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        <div className="flex flex-col gap-6 overflow-y-auto px-5 py-5">
          {errors.length > 0 && (
            <div id={errorId} role="alert" className="rounded-lg bg-cost-soft px-4 py-3 text-[13px] text-cost">
              <p className="font-semibold">입력 내용을 확인해 주세요.</p>
              <ul className="mt-1 list-disc pl-5">
                {errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </div>
          )}

          <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <legend className="mb-3 text-sm font-semibold text-ink">기본 정보</legend>
            <label className="flex flex-col gap-1 text-[13px] text-ink-subtle sm:col-span-2">
              카드 이름
              <input
                type="text"
                required
                maxLength={CUSTOM_CARD_LIMITS.nameMaxLength}
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                placeholder="예: 우리동네 지역화폐 카드"
                className={fieldClass}
              />
            </label>
            <label className="flex flex-col gap-1 text-[13px] text-ink-subtle">
              카드사
              <input
                type="text"
                maxLength={CUSTOM_CARD_LIMITS.issuerMaxLength}
                value={draft.issuer}
                onChange={(e) => setDraft((d) => ({ ...d, issuer: e.target.value }))}
                placeholder="비워 두면 '직접 등록'"
                className={fieldClass}
              />
            </label>
            <label className="flex flex-col gap-1 text-[13px] text-ink-subtle">
              연회비 (원)
              <input
                type="text"
                inputMode="numeric"
                value={draft.annualFee}
                onChange={(e) => setDraft((d) => ({ ...d, annualFee: e.target.value }))}
                className={`num ${fieldClass}`}
              />
            </label>
            <div className="flex flex-col gap-1 text-[13px] text-ink-subtle sm:col-span-2">
              <span id={`${titleId}-type`}>카드 유형</span>
              <div role="radiogroup" aria-labelledby={`${titleId}-type`} className="flex gap-2">
                {(["credit", "check"] as const).map((type) => (
                  <label
                    key={type}
                    className={`flex h-10 flex-1 cursor-pointer items-center justify-center rounded-lg border text-sm font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent ${
                      draft.cardType === type
                        ? "border-accent bg-accent-soft text-accent-ink"
                        : "border-line text-ink-muted hover:border-line-strong"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`${titleId}-card-type`}
                      className="sr-only"
                      checked={draft.cardType === type}
                      onChange={() => setDraft((d) => ({ ...d, cardType: type }))}
                    />
                    {type === "credit" ? "신용카드" : "체크카드"}
                  </label>
                ))}
              </div>
            </div>
          </fieldset>

          <section aria-labelledby={`${titleId}-tiers`} className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 id={`${titleId}-tiers`} className="text-sm font-semibold text-ink">
                전월실적 구간별 혜택
              </h3>
              <span className="text-[12px] text-ink-subtle">
                실적 조건이 없으면 0원 구간 하나만 두세요.
              </span>
            </div>

            {draft.tiers.map((tier, tierIdx) => (
              <fieldset key={tier.key} className="flex flex-col gap-3 rounded-xl border border-line p-4">
                <legend className="px-1 text-[13px] font-semibold text-ink">{tierIdx + 1}구간</legend>
                <div className="flex items-end gap-2">
                  <label className="flex flex-1 flex-col gap-1 text-[13px] text-ink-subtle">
                    전월실적 (원 이상)
                    <input
                      type="text"
                      inputMode="numeric"
                      value={tier.minSpend}
                      onChange={(e) => updateTier(tier.key, { minSpend: e.target.value })}
                      className={`num ${smallFieldClass}`}
                    />
                  </label>
                  {draft.tiers.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, tiers: d.tiers.filter((t) => t.key !== tier.key) }))}
                      aria-label={`${tierIdx + 1}구간 삭제`}
                      className="flex h-9 items-center gap-1 rounded-md px-2 text-[13px] text-ink-subtle hover:bg-cost-soft hover:text-cost"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      구간 삭제
                    </button>
                  )}
                </div>

                <ul className="flex flex-col gap-2">
                  {tier.benefits.map((benefit, bIdx) => {
                    const label = `${tierIdx + 1}구간 혜택 ${bIdx + 1}`;
                    return (
                      <li
                        key={benefit.key}
                        className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1.4fr_0.9fr_0.8fr_1fr_auto]"
                      >
                        <label className="flex flex-col gap-1 text-[12px] text-ink-subtle">
                          카테고리
                          <select
                            aria-label={`${label} 카테고리`}
                            value={benefit.category}
                            onChange={(e) => updateBenefit(tier.key, benefit.key, { category: e.target.value })}
                            className={smallFieldClass}
                          >
                            <option value="">선택</option>
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-[12px] text-ink-subtle">
                          방식
                          <select
                            aria-label={`${label} 방식`}
                            value={benefit.type}
                            onChange={(e) =>
                              updateBenefit(tier.key, benefit.key, { type: e.target.value as BenefitType })
                            }
                            className={smallFieldClass}
                          >
                            {(Object.keys(BENEFIT_TYPE_LABELS) as BenefitType[]).map((type) => (
                              <option key={type} value={type}>
                                {BENEFIT_TYPE_LABELS[type]}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-[12px] text-ink-subtle">
                          혜택률 (%)
                          <input
                            aria-label={`${label} 혜택률`}
                            type="text"
                            inputMode="decimal"
                            placeholder="5"
                            value={benefit.ratePercent}
                            onChange={(e) => updateBenefit(tier.key, benefit.key, { ratePercent: e.target.value })}
                            className={`num ${smallFieldClass}`}
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[12px] text-ink-subtle">
                          월 한도 (원, 선택)
                          <input
                            aria-label={`${label} 월 한도`}
                            type="text"
                            inputMode="numeric"
                            placeholder="없음"
                            value={benefit.cap}
                            onChange={(e) => updateBenefit(tier.key, benefit.key, { cap: e.target.value })}
                            className={`num ${smallFieldClass}`}
                          />
                        </label>
                        <button
                          type="button"
                          disabled={tier.benefits.length <= 1}
                          onClick={() =>
                            updateTier(tier.key, { benefits: tier.benefits.filter((b) => b.key !== benefit.key) })
                          }
                          aria-label={`${label} 삭제`}
                          className="flex h-9 w-9 items-center justify-center rounded-md text-ink-subtle hover:bg-cost-soft hover:text-cost disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-subtle"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {tier.benefits.length < CUSTOM_CARD_LIMITS.maxBenefitsPerTier && (
                  <button
                    type="button"
                    onClick={() => updateTier(tier.key, { benefits: [...tier.benefits, emptyBenefit()] })}
                    className="flex h-9 items-center gap-1 self-start rounded-md px-2 text-[13px] font-semibold text-accent-ink hover:bg-accent-soft"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    혜택 추가
                  </button>
                )}
              </fieldset>
            ))}

            {draft.tiers.length < CUSTOM_CARD_LIMITS.maxTiers && (
              <button
                type="button"
                onClick={addTier}
                className="flex h-10 items-center justify-center gap-1 rounded-lg border border-dashed border-line-strong text-sm font-semibold text-ink-muted hover:bg-sunken hover:text-ink"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                실적 구간 추가
              </button>
            )}
          </section>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-lg px-4 text-sm font-medium text-ink-muted hover:bg-sunken hover:text-ink"
          >
            취소
          </button>
          <button
            type="submit"
            className="h-10 rounded-lg bg-accent px-5 text-sm font-bold text-on-accent hover:bg-accent-hover"
          >
            {isEdit ? "수정 내용 저장" : "카드 등록"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
