import { BellRing, Check } from "lucide-react";
import type { CardChange, CardChangeDetail } from "@/lib/my-cards/cardChanges";
import { formatWon } from "@/lib/format";

interface CardChangeNoticeProps {
  changes: CardChange[];
  /** 확인한 카드 번호. 없으면 전부 */
  onAcknowledge: (sourceIds?: number[]) => void;
}

const feeText = (fee?: number) => (fee === undefined ? "정보 없음" : fee === 0 ? "없음" : formatWon(fee));

function DetailLine({ detail }: { detail: CardChangeDetail }) {
  switch (detail.type) {
    case "discontinued":
      return <li className="font-semibold text-cost">단종됐어요. 새로 발급받을 수 없고, 갱신이 안 될 수 있어요.</li>;
    case "removed":
      return <li className="font-semibold text-cost">카드 정보 목록에서 사라졌어요. 카드사에서 현재 상태를 확인해 보세요.</li>;
    case "annualFee": {
      const up = (detail.after ?? 0) > (detail.before ?? 0);
      return (
        <li>
          연회비 <span className="num">{feeText(detail.before)}</span> →{" "}
          <span className={`num font-semibold ${up ? "text-cost" : "text-gain"}`}>{feeText(detail.after)}</span>
        </li>
      );
    }
    case "performance":
      return (
        <li>
          실적 기준 {detail.before ?? "정보 없음"} → <span className="font-semibold text-ink">{detail.after ?? "정보 없음"}</span>
        </li>
      );
    case "benefit":
      return (
        <li>
          <details>
            <summary className="cursor-pointer">혜택 설명이 바뀌었어요</summary>
            <dl className="mt-1.5 grid gap-1 rounded-lg bg-sunken px-3 py-2 text-[13px]">
              <dt className="text-ink-subtle">이전</dt>
              <dd className="text-ink-muted line-through decoration-ink-subtle/50">{detail.before || "없음"}</dd>
              <dt className="mt-1 text-ink-subtle">지금</dt>
              <dd className="text-ink">{detail.after || "없음"}</dd>
            </dl>
          </details>
        </li>
      );
  }
}

/** 담아 둔 카드의 연회비·혜택·실적 기준 변경, 단종, 목록에서 사라짐을 알려 줍니다. */
export function CardChangeNotice({ changes, onAcknowledge }: CardChangeNoticeProps) {
  if (changes.length === 0) return null;

  return (
    <section
      aria-labelledby="card-change-title"
      data-testid="card-change-notice"
      className="anim-rise-in flex flex-col gap-3 rounded-xl border border-mark/40 bg-mark-soft px-4 py-4 sm:px-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="card-change-title" className="flex items-center gap-2 text-[15px] font-bold text-ink">
          <BellRing className="h-[18px] w-[18px] text-mark-ink" aria-hidden="true" />
          담아 둔 카드 {changes.length}장의 정보가 바뀌었어요
        </h3>
        {changes.length > 1 && (
          <button
            type="button"
            onClick={() => onAcknowledge()}
            className="h-8 rounded-lg px-2.5 text-[13px] font-semibold text-mark-ink hover:bg-surface"
          >
            모두 확인했어요
          </button>
        )}
      </div>
      <ul className="flex flex-col gap-2">
        {changes.map((change) => (
          <li key={change.sourceId} className="flex flex-col gap-2 rounded-lg bg-surface px-3.5 py-3 sm:flex-row sm:items-start">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold text-ink">{change.name}</p>
              <ul className="mt-1 flex flex-col gap-1 text-sm text-ink-muted">
                {change.details.map((detail) => (
                  <DetailLine key={detail.type} detail={detail} />
                ))}
              </ul>
            </div>
            <button
              type="button"
              onClick={() => onAcknowledge([change.sourceId])}
              aria-label={`${change.name} 변경 확인했어요`}
              className="flex h-8 shrink-0 items-center gap-1 self-end rounded-lg border border-line px-2.5 text-[13px] font-semibold text-ink-muted transition-colors hover:border-line-strong hover:text-ink sm:self-start"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              확인
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
