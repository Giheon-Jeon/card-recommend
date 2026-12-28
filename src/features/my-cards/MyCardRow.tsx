import { useEffect, useRef, useState } from "react";
import { ChevronDown, Pencil, WalletCards } from "lucide-react";
import type { CatalogEntry } from "@/types/catalog";
import type { MyCardMeta } from "@/lib/my-cards/myCardMeta";
import type { MyCardStatus } from "@/lib/my-cards/myCardsSummary";
import type { CardRenewalEvaluation } from "@/lib/my-cards/annualFeeTracker";
import { formatWon } from "@/lib/format";
import { PerformanceProgressTracker } from "@/features/my-cards/PerformanceProgressTracker";
import { SignedWon } from "@/features/my-cards/SignedWon";

const FIELD_CLASS =
  "h-9 w-full rounded-md border border-line bg-surface px-2 text-[13px] text-ink outline-none transition-colors focus:border-accent";

const MONTHS = Array.from({ length: 12 }, (_, idx) => idx + 1);

interface MyCardRowProps {
  entry: CatalogEntry;
  status: MyCardStatus;
  currentDate?: Date | string | number;
  onUpdateMeta: (sourceId: number, patch: Partial<MyCardMeta>) => void;
  /** 이 카드만의 월 사용액을 정합니다. */
  onChangeSpend: (sourceId: number, spend: number) => void;
  onShowDetail: (entry: CatalogEntry) => void;
  onRemove: (sourceId: number) => void;
}

/** 내 카드 목록의 한 줄. 요약 줄을 누르면 갱신 판단·발급 정보·실적 트래커가 펼쳐집니다. */
export function MyCardRow({ entry, status, currentDate, onUpdateMeta, onChangeSpend, onShowDetail, onRemove }: MyCardRowProps) {
  const { spend, tiers, meta, renewal, progress } = status;
  const percent = Math.round(progress.progressPercent ?? 0);

  return (
    <li className="border-b border-line last:border-b-0">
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
              {renewal.annualFeeDday && (
                <span
                  data-testid={renewal.annualFeeDday.isUrgent ? "annual-fee-urgent-badge" : "annual-fee-dday-badge"}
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

          <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
            <SignedWon value={renewal.annualNetBenefit} className="text-[15px] font-bold" />
            <span className="text-[12px] text-ink-subtle">연간 순혜택</span>
          </div>

          <ChevronDown
            className="h-4 w-4 shrink-0 text-ink-subtle transition-transform group-open/row:rotate-180"
            aria-hidden="true"
          />
        </summary>

        <div className="grid grid-cols-1 gap-4 border-t border-line bg-paper/60 p-4 md:grid-cols-2">
          <div className="flex flex-col gap-4">
            <RenewalDecision renewal={renewal} />
            <CardLifecycleFields entry={entry} meta={meta} renewal={renewal} onUpdateMeta={onUpdateMeta} />
          </div>

          <div className="flex flex-col gap-2">
            <CardSpendEditor cardName={entry.name} spend={spend} onChange={(value) => onChangeSpend(entry.sourceId, value)} />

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
                onClick={() => onShowDetail(entry)}
                className="h-9 rounded-lg px-3 text-[13px] font-semibold text-ink-muted transition-colors hover:bg-sunken hover:text-ink"
              >
                카드 상세 보기
              </button>
              <button
                type="button"
                onClick={() => onRemove(entry.sourceId)}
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
}

/** 연간 혜택·연회비·순혜택으로 갱신(유지)할지 해지/교체를 검토할지 보여 줍니다. */
function RenewalDecision({ renewal }: { renewal: CardRenewalEvaluation }) {
  return (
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
          <dd data-testid="renewal-net-benefit" className="font-bold">
            <SignedWon value={renewal.annualNetBenefit} zeroClassName="text-ink-muted" />
          </dd>
        </div>
      </dl>
      <p data-testid="renewal-decision-reason" className="text-[13px] leading-relaxed text-ink-muted">
        {renewal.reasonText}
      </p>
    </div>
  );
}

interface CardLifecycleFieldsProps {
  entry: CatalogEntry;
  meta: MyCardMeta;
  renewal: CardRenewalEvaluation;
  onUpdateMeta: (sourceId: number, patch: Partial<MyCardMeta>) => void;
}

/** 발급월·연회비 청구월·유효기간 입력과 유효기간 D-Day */
function CardLifecycleFields({ entry, meta, renewal, onUpdateMeta }: CardLifecycleFieldsProps) {
  const update = (patch: Partial<MyCardMeta>) => onUpdateMeta(entry.sourceId, patch);
  const expiry = renewal.expiryDday;

  return (
    <div data-testid={`card-lifecycle-section-${entry.sourceId}`} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-ink">발급·청구월 및 유효기간</span>
        {expiry && (
          <span
            data-testid="card-expiry-badge"
            className={`rounded px-1.5 py-0.5 text-[12px] font-semibold ${
              expiry.isExpired
                ? "bg-cost-soft text-cost"
                : expiry.isExpiringSoon
                  ? "bg-mark-soft text-mark-ink"
                  : "bg-sunken text-ink-muted"
            }`}
          >
            {expiry.dDayLabel}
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
            onChange={(e) => update({ issuedMonth: e.target.value || undefined })}
            className={FIELD_CLASS}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] text-ink-subtle">청구월</span>
          <select
            aria-label={`${entry.name} 연회비 청구월`}
            data-testid={`annual-fee-month-select-${entry.sourceId}`}
            value={meta.annualFeeMonth ?? ""}
            onChange={(e) => update({ annualFeeMonth: e.target.value ? parseInt(e.target.value, 10) : undefined })}
            className={FIELD_CLASS}
          >
            <option value="">미설정</option>
            {MONTHS.map((month) => (
              <option key={month} value={month}>
                {month}월
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] text-ink-subtle">유효기간</span>
          {/* 입력 중에는 저장하지 않고, 포커스를 잃거나 Enter를 누를 때 저장합니다. */}
          <input
            type="text"
            placeholder="MM/YY"
            maxLength={7}
            aria-label={`${entry.name} 유효기간`}
            data-testid={`expiry-date-input-${entry.sourceId}`}
            defaultValue={meta.expiryDate ?? ""}
            key={`${entry.sourceId}-${meta.expiryDate ?? ""}`}
            onBlur={(e) => update({ expiryDate: e.target.value.trim() || undefined })}
            onKeyDown={(e) => {
              if (e.key === "Enter") update({ expiryDate: e.currentTarget.value.trim() || undefined });
            }}
            className={FIELD_CLASS}
          />
        </label>
      </div>
      {renewal.annualFeeDday?.isUrgent && renewal.annualFeeDday.alertMessage && (
        <p data-testid="annual-fee-urgent-alert" className="rounded-md bg-cost-soft px-3 py-2 text-[13px] font-medium text-cost">
          {renewal.annualFeeDday.alertMessage}
        </p>
      )}
    </div>
  );
}

interface CardSpendEditorProps {
  cardName: string;
  spend: number;
  onChange: (spend: number) => void;
}

/** 실적 산정 사용액. 금액을 누르면 이 카드만의 월 사용액으로 고칠 수 있습니다. */
function CardSpendEditor({ cardName, spend, onChange }: CardSpendEditorProps) {
  const [isEditing, setIsEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const commit = (raw: string) => {
    onChange(Math.max(0, parseInt(raw, 10) || 0));
    setIsEditing(false);
  };

  // 편집 진입 시 한 번만 포커스합니다. 매 렌더마다 포커스하면 다른 카드의
  // 사용액 변경 등으로 부모가 리렌더될 때 입력 중인 커서 위치가 초기화됩니다.
  useEffect(() => {
    if (isEditing) inputRef.current?.focus();
  }, [isEditing]);

  return (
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
              if (e.key === "Enter") commit(e.currentTarget.value);
              else if (e.key === "Escape") setIsEditing(false);
            }}
            onBlur={(e) => commit(e.target.value)}
            ref={inputRef}
            className="num h-8 w-28 rounded-md border border-accent bg-surface px-2 text-right font-semibold text-ink outline-none"
            aria-label={`${cardName} 월 사용액 수정`}
          />
          <span className="text-ink-subtle">원</span>
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setIsEditing(true)}
          title="이 카드의 월 사용액 직접 수정"
          className="flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold text-ink hover:bg-sunken"
        >
          <span className="num">{formatWon(spend)}</span>
          <Pencil className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
