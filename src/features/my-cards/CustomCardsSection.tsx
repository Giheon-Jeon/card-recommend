import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import type { CustomCard, useCustomCards } from "@/lib/my-cards/customCards";
import { categories, getCategoryLabel } from "@/lib/catalog/loadCatalog";
import { formatWon } from "@/lib/format";
import { useToast } from "@/contexts/useToast";
import { CustomCardModal } from "@/features/my-cards/CustomCardModal";

/** 목록 한 줄에 보여 줄 혜택 개수 */
const SUMMARY_BENEFIT_COUNT = 3;

/** 첫 실적 구간의 혜택을 "편의점 5%, 카페 10% 외 2개 · 실적 구간 3개"처럼 요약합니다. */
function describeBenefits(card: CustomCard): string {
  const firstTier = card.tiers[0];
  const shown = firstTier.benefits
    .slice(0, SUMMARY_BENEFIT_COUNT)
    .map((b) => `${getCategoryLabel(categories, b.category)} ${Math.round(b.rate * 1000) / 10}%`)
    .join(", ");
  const more = firstTier.benefits.length - SUMMARY_BENEFIT_COUNT;
  const condition = firstTier.minSpend > 0 ? `전월 ${formatWon(firstTier.minSpend)} 이상: ` : "실적 조건 없음: ";
  return (
    condition +
    shown +
    (more > 0 ? ` 외 ${more}개` : "") +
    (card.tiers.length > 1 ? ` · 실적 구간 ${card.tiers.length}개` : "")
  );
}

interface CustomCardsSectionProps {
  customCards: ReturnType<typeof useCustomCards>;
}

/** 카탈로그에 없는 카드를 직접 등록·수정·삭제하는 영역 */
export function CustomCardsSection({ customCards }: CustomCardsSectionProps) {
  const toast = useToast();
  // undefined: 닫힘, null: 새 카드 등록, CustomCard: 해당 카드 수정
  const [editing, setEditing] = useState<CustomCard | null | undefined>(undefined);

  const submit = (input: unknown) => {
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

  const remove = (card: CustomCard) => {
    if (!window.confirm(`직접 등록한 '${card.name}' 카드를 삭제할까요? 입력한 혜택 정보도 함께 지워집니다.`)) return;
    customCards.removeCard(card.id);
    toast.info(`'${card.name}' 카드를 삭제했습니다.`);
  };

  return (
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
          onClick={() => setEditing(null)}
          className="flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-[13px] font-bold text-on-accent hover:bg-accent-hover"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          카드 직접 등록
        </button>
      </div>

      {customCards.cards.length > 0 ? (
        <ul className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface">
          {customCards.cards.map((card) => (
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
                <p className="truncate text-[13px] text-ink-muted">{describeBenefits(card)}</p>
              </div>
              <p className="num shrink-0 text-[13px] text-ink-subtle">
                연회비 <span className="font-semibold text-ink">{formatWon(card.annualFee)}</span>
              </p>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setEditing(card)}
                  aria-label={`${card.name} 수정`}
                  className="flex h-8 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-ink-muted hover:bg-sunken hover:text-ink"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  수정
                </button>
                <button
                  type="button"
                  onClick={() => remove(card)}
                  aria-label={`${card.name} 삭제`}
                  className="flex h-8 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-ink-muted hover:bg-cost-soft hover:text-cost"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  삭제
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-[13px] text-ink-subtle">
          아직 직접 등록한 카드가 없습니다.
        </p>
      )}

      {editing !== undefined && (
        <CustomCardModal
          key={editing?.id ?? "new"}
          isOpen
          categories={categories}
          editingCard={editing}
          onClose={() => setEditing(undefined)}
          onSubmit={submit}
        />
      )}
    </section>
  );
}
