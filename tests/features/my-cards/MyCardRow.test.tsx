import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { MyCardRow } from "@/features/my-cards/MyCardRow";
import type { CatalogEntry } from "@/types/catalog";
import type { MyCardStatus } from "@/lib/my-cards/myCardsSummary";

describe("MyCardRow - 사용액 편집 입력 포커스", () => {
  const entry: CatalogEntry = {
    sourceId: 1,
    sourceUrl: "https://example.com",
    name: "테스트 카드",
    issuer: "테스트카드사",
    category: "credit",
  };

  function buildStatus(spend: number): MyCardStatus {
    return {
      tiers: [300000, 500000],
      spend,
      progress: {
        currentSpend: spend,
        tiers: [300000, 500000],
        currentTierIndex: -1,
        status: "unmet",
        statusLabel: "미달성",
        nextTierAmount: 300000,
        remainingToNextTier: Math.max(0, 300000 - spend),
        progressPercent: 0,
        targetProgressPercent: 0,
        targetTierAmount: 300000,
      } as MyCardStatus["progress"],
      renewal: {
        decision: "keep",
        decisionLabel: "유지 권장",
        monthlySpend: spend,
        monthlyBenefit: 0,
        annualBenefit: 0,
        annualFee: 0,
        annualNetBenefit: 0,
        roiRatio: null,
        meetsMinimumSpend: false,
        reasonText: "테스트 사유",
        annualFeeDday: null,
        expiryDday: null,
      },
      meta: {},
    };
  }

  function openRow() {
    render(
      <MyCardRow
        entry={entry}
        status={buildStatus(100000)}
        onUpdateMeta={vi.fn()}
        onChangeSpend={vi.fn()}
        onShowDetail={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    const detailsEl = screen.getByText("테스트 카드").closest("details");
    expect(detailsEl).not.toBeNull();
    // jsdom은 <details open> 속성 유무로 내용을 숨기므로 직접 열어 줍니다.
    detailsEl!.setAttribute("open", "");
    fireEvent.click(screen.getByTitle("이 카드의 월 사용액 직접 수정"));
  }

  it("편집 모드로 들어가면 입력란에 포커스가 간다", () => {
    openRow();
    const input = screen.getByLabelText("테스트 카드 월 사용액 수정") as HTMLInputElement;
    expect(input).toHaveFocus();
  });

  it("편집 중 부모가 리렌더되어도 입력란이 다시 focus()되지 않아 커서/선택 위치가 유지된다", () => {
    const { rerender } = render(
      <MyCardRow
        entry={entry}
        status={buildStatus(100000)}
        onUpdateMeta={vi.fn()}
        onChangeSpend={vi.fn()}
        onShowDetail={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    const detailsEl = screen.getByText("테스트 카드").closest("details")!;
    detailsEl.setAttribute("open", "");
    fireEvent.click(screen.getByTitle("이 카드의 월 사용액 직접 수정"));

    const input = screen.getByLabelText("테스트 카드 월 사용액 수정") as HTMLInputElement;
    const focusSpy = vi.spyOn(input, "focus");

    // 다른 카드의 사용액 변경 등으로 부모가 다른 spend 값으로 리렌더되는 상황을 모사합니다.
    // isEditing은 그대로이므로, 수정된 코드는 입력란을 다시 focus()하면 안 됩니다.
    rerender(
      <MyCardRow
        entry={entry}
        status={buildStatus(250000)}
        onUpdateMeta={vi.fn()}
        onChangeSpend={vi.fn()}
        onShowDetail={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    const inputAfterRerender = screen.getByLabelText("테스트 카드 월 사용액 수정") as HTMLInputElement;
    expect(inputAfterRerender).toBe(input);
    expect(focusSpy).not.toHaveBeenCalled();
  });
});
