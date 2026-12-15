import type { ReactNode } from "react";
import type { CatalogEntry } from "@/types/catalog";

/** 비교표의 구역 제목 줄 (예: "기본 스펙 대조") */
export function SectionRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr className="bg-sunken/80">
      <td colSpan={colSpan} className="py-2 px-3 text-xs font-bold text-ink-muted">
        {children}
      </td>
    </tr>
  );
}

interface SpecRowProps {
  label: string;
  cards: CatalogEntry[];
  /** 카드마다 칸에 그릴 내용 */
  children: (card: CatalogEntry) => ReactNode;
  /** 긴 글·버튼이 들어가는 줄은 위아래 여백을 조금 더 줍니다. */
  roomy?: boolean;
  className?: string;
}

/** 비교표의 한 줄: 왼쪽 항목 이름과 카드별 칸 */
export function SpecRow({ label, cards, children, roomy = false, className }: SpecRowProps) {
  const padding = roomy ? "py-4" : "py-3.5";
  return (
    <tr className={className}>
      <th scope="row" className={`${padding} pr-4 text-left font-semibold text-ink-subtle`}>
        {label}
      </th>
      {cards.map((card) => (
        <td key={card.sourceId} className={`px-4 ${padding} align-top`}>
          {children(card)}
        </td>
      ))}
    </tr>
  );
}
