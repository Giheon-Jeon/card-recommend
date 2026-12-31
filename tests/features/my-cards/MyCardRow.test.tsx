import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { MyCardRow } from "@/features/my-cards/MyCardRow";
import type { CatalogEntry } from "@/types/catalog";
import type { MyCardStatus } from "@/lib/my-cards/myCardsSummary";
import type { CardRenewalEvaluation } from "@/lib/my-cards/annualFeeTracker";

describe("MyCardRow - 사용액 편집 입력 포커스", () => {
  const entry: CatalogEntry = {
    sourceId: 1,
    sourceUrl: "https://example.com",
    name: "테스트 카드",
    issuer: "테스트카드사",
    category: "credit",
  };

  function buildStatus(spend: number, renewalOverrides: Partial<CardRenewalEvaluation> = {}): MyCardStatus {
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
        ...renewalOverrides,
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

describe("MyCardRow - 사용액 편집 커밋", () => {
  const entry: CatalogEntry = {
    sourceId: 1,
    sourceUrl: "https://example.com",
    name: "테스트 카드",
    issuer: "테스트카드사",
    category: "credit",
  };

  const baseStatus: MyCardStatus = {
    tiers: [300000, 500000],
    spend: 100000,
    progress: {
      currentSpend: 100000,
      tiers: [300000, 500000],
      currentTierIndex: -1,
      status: "unmet",
      statusLabel: "미달성",
      nextTierAmount: 300000,
      remainingToNextTier: 200000,
      progressPercent: 0,
      targetProgressPercent: 0,
      targetTierAmount: 300000,
    } as MyCardStatus["progress"],
    renewal: {
      decision: "keep",
      decisionLabel: "유지 권장",
      monthlySpend: 100000,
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

  function renderOpenRow(overrides: Partial<Parameters<typeof MyCardRow>[0]> = {}) {
    const props = {
      entry,
      status: baseStatus,
      onUpdateMeta: vi.fn(),
      onChangeSpend: vi.fn(),
      onShowDetail: vi.fn(),
      onRemove: vi.fn(),
      ...overrides,
    };
    const utils = render(<MyCardRow {...props} />);
    const detailsEl = screen.getByText("테스트 카드").closest("details")!;
    detailsEl.setAttribute("open", "");
    return { ...utils, props };
  }

  it("Enter를 누르면 입력값으로 사용액이 반영되고 편집 모드가 닫힌다", () => {
    const onChangeSpend = vi.fn();
    renderOpenRow({ onChangeSpend });
    fireEvent.click(screen.getByTitle("이 카드의 월 사용액 직접 수정"));
    const input = screen.getByLabelText("테스트 카드 월 사용액 수정") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "500000" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onChangeSpend).toHaveBeenCalledWith(entry.sourceId, 500000);
    expect(screen.queryByLabelText("테스트 카드 월 사용액 수정")).not.toBeInTheDocument();
  });

  it("Escape를 누르면 입력값을 반영하지 않고 편집 모드만 닫는다", () => {
    const onChangeSpend = vi.fn();
    renderOpenRow({ onChangeSpend });
    fireEvent.click(screen.getByTitle("이 카드의 월 사용액 직접 수정"));
    const input = screen.getByLabelText("테스트 카드 월 사용액 수정") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "999999" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(onChangeSpend).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("테스트 카드 월 사용액 수정")).not.toBeInTheDocument();
  });

  it("포커스를 잃으면(blur) 입력값이 반영된다", () => {
    const onChangeSpend = vi.fn();
    renderOpenRow({ onChangeSpend });
    fireEvent.click(screen.getByTitle("이 카드의 월 사용액 직접 수정"));
    const input = screen.getByLabelText("테스트 카드 월 사용액 수정") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "300000" } });
    fireEvent.blur(input);

    expect(onChangeSpend).toHaveBeenCalledWith(entry.sourceId, 300000);
  });

  it("숫자로 해석할 수 없는 값은 0으로, 음수는 0으로 보정된다", () => {
    const onChangeSpend = vi.fn();
    renderOpenRow({ onChangeSpend });
    fireEvent.click(screen.getByTitle("이 카드의 월 사용액 직접 수정"));
    const input = screen.getByLabelText("테스트 카드 월 사용액 수정") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "abc" } });
    fireEvent.blur(input);

    expect(onChangeSpend).toHaveBeenCalledWith(entry.sourceId, 0);
  });

  it("카드 상세 보기 버튼을 누르면 onShowDetail이 해당 카드와 함께 호출된다", () => {
    const onShowDetail = vi.fn();
    renderOpenRow({ onShowDetail });
    fireEvent.click(screen.getByText("카드 상세 보기"));
    expect(onShowDetail).toHaveBeenCalledWith(entry);
  });

  it("내 카드에서 제거 버튼을 누르면 onRemove가 sourceId와 함께 호출된다", () => {
    const onRemove = vi.fn();
    renderOpenRow({ onRemove });
    fireEvent.click(screen.getByText("내 카드에서 제거"));
    expect(onRemove).toHaveBeenCalledWith(entry.sourceId);
  });
});

describe("MyCardRow - 발급·청구월 및 유효기간 필드", () => {
  const entry: CatalogEntry = {
    sourceId: 2,
    sourceUrl: "https://example.com",
    name: "필드 테스트 카드",
    issuer: "테스트카드사",
    category: "credit",
  };

  function buildStatus(renewalOverrides: Partial<CardRenewalEvaluation> = {}, meta: MyCardStatus["meta"] = {}): MyCardStatus {
    return {
      tiers: [300000],
      spend: 0,
      progress: {
        currentSpend: 0,
        tiers: [300000],
        currentTierIndex: -1,
        status: "unmet",
        statusLabel: "미달성",
        nextTierAmount: 300000,
        remainingToNextTier: 300000,
        progressPercent: 0,
        targetProgressPercent: 0,
        targetTierAmount: 300000,
      } as MyCardStatus["progress"],
      renewal: {
        decision: "keep",
        decisionLabel: "유지 권장",
        monthlySpend: 0,
        monthlyBenefit: 0,
        annualBenefit: 0,
        annualFee: 0,
        annualNetBenefit: 0,
        roiRatio: null,
        meetsMinimumSpend: false,
        reasonText: "테스트 사유",
        annualFeeDday: null,
        expiryDday: null,
        ...renewalOverrides,
      },
      meta,
    };
  }

  function renderOpenRow(status: MyCardStatus, overrides: Partial<Parameters<typeof MyCardRow>[0]> = {}) {
    const props = {
      entry,
      status,
      onUpdateMeta: vi.fn(),
      onChangeSpend: vi.fn(),
      onShowDetail: vi.fn(),
      onRemove: vi.fn(),
      ...overrides,
    };
    const utils = render(<MyCardRow {...props} />);
    const detailsEl = screen.getByText("필드 테스트 카드").closest("details")!;
    detailsEl.setAttribute("open", "");
    return { ...utils, props };
  }

  it("발급월을 입력하면 onUpdateMeta가 issuedMonth와 함께 호출된다", () => {
    const onUpdateMeta = vi.fn();
    renderOpenRow(buildStatus(), { onUpdateMeta });
    const input = screen.getByLabelText("필드 테스트 카드 발급월");
    fireEvent.change(input, { target: { value: "2026-01" } });
    expect(onUpdateMeta).toHaveBeenCalledWith(entry.sourceId, { issuedMonth: "2026-01" });
  });

  it("발급월을 비우면 issuedMonth가 undefined로 전달된다", () => {
    const onUpdateMeta = vi.fn();
    renderOpenRow(buildStatus({}, { issuedMonth: "2025-06" }), { onUpdateMeta });
    const input = screen.getByLabelText("필드 테스트 카드 발급월");
    fireEvent.change(input, { target: { value: "" } });
    expect(onUpdateMeta).toHaveBeenCalledWith(entry.sourceId, { issuedMonth: undefined });
  });

  it("청구월을 선택하면 onUpdateMeta가 숫자로 파싱된 annualFeeMonth와 함께 호출된다", () => {
    const onUpdateMeta = vi.fn();
    renderOpenRow(buildStatus(), { onUpdateMeta });
    const select = screen.getByLabelText("필드 테스트 카드 연회비 청구월");
    fireEvent.change(select, { target: { value: "5" } });
    expect(onUpdateMeta).toHaveBeenCalledWith(entry.sourceId, { annualFeeMonth: 5 });
  });

  it("유효기간 입력 중 Enter를 누르면 onUpdateMeta가 호출된다", () => {
    const onUpdateMeta = vi.fn();
    renderOpenRow(buildStatus(), { onUpdateMeta });
    const input = screen.getByLabelText("필드 테스트 카드 유효기간");
    fireEvent.change(input, { target: { value: "12/30" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onUpdateMeta).toHaveBeenCalledWith(entry.sourceId, { expiryDate: "12/30" });
  });

  it("유효기간 입력란이 포커스를 잃으면(blur) onUpdateMeta가 호출된다", () => {
    const onUpdateMeta = vi.fn();
    renderOpenRow(buildStatus(), { onUpdateMeta });
    const input = screen.getByLabelText("필드 테스트 카드 유효기간");
    fireEvent.change(input, { target: { value: "01/31" } });
    fireEvent.blur(input);
    expect(onUpdateMeta).toHaveBeenCalledWith(entry.sourceId, { expiryDate: "01/31" });
  });

  it("유효기간을 비우고 blur하면 undefined로 저장된다", () => {
    const onUpdateMeta = vi.fn();
    renderOpenRow(buildStatus({}, { expiryDate: "05/30" }), { onUpdateMeta });
    const input = screen.getByLabelText("필드 테스트 카드 유효기간");
    fireEvent.change(input, { target: { value: "  " } });
    fireEvent.blur(input);
    expect(onUpdateMeta).toHaveBeenCalledWith(entry.sourceId, { expiryDate: undefined });
  });

  it("연회비 D-Day가 임박 상태면 뱃지와 경고 문구가 표시된다", () => {
    renderOpenRow(
      buildStatus({
        annualFeeDday: {
          dDay: 5,
          dDayLabel: "D-5",
          isUrgent: true,
          alertMessage: "연회비 청구가 임박했습니다.",
        },
      }),
    );
    expect(screen.getByTestId("annual-fee-urgent-badge")).toHaveTextContent("D-5");
    expect(screen.getByTestId("annual-fee-urgent-alert")).toHaveTextContent("연회비 청구가 임박했습니다.");
  });

  it("연회비 D-Day가 임박 상태가 아니면 일반 뱃지만 표시되고 경고 문구는 없다", () => {
    renderOpenRow(
      buildStatus({
        annualFeeDday: {
          dDay: 100,
          dDayLabel: "D-100",
          isUrgent: false,
          alertMessage: null,
        },
      }),
    );
    expect(screen.getByTestId("annual-fee-dday-badge")).toHaveTextContent("D-100");
    expect(screen.queryByTestId("annual-fee-urgent-alert")).not.toBeInTheDocument();
  });

  it("유효기간이 만료되었으면 만료 뱃지가 표시된다", () => {
    renderOpenRow(
      buildStatus({
        expiryDday: {
          dDay: -10,
          dDayLabel: "유효기간 만료 (12/20)",
          isExpired: true,
          isExpiringSoon: false,
        },
      }),
    );
    expect(screen.getByTestId("card-expiry-badge")).toHaveTextContent("유효기간 만료 (12/20)");
  });

  it("유효기간 만료가 임박했으면 임박 뱃지가 표시된다", () => {
    renderOpenRow(
      buildStatus({
        expiryDday: {
          dDay: 10,
          dDayLabel: "만료 임박 D-10 (01/10)",
          isExpired: false,
          isExpiringSoon: true,
        },
      }),
    );
    expect(screen.getByTestId("card-expiry-badge")).toHaveTextContent("만료 임박 D-10 (01/10)");
  });

  it("이미지 URL이 없으면 지갑 아이콘 placeholder가 표시된다", () => {
    renderOpenRow(buildStatus());
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
