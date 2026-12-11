import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { ParsedItemsTable } from "@/features/simulator/importer/ParsedItemsTable";
import type { Category } from "@/types/card";
import type { ParsedSpendingItem } from "@/lib/importer/importerParser";

const mockCategories: Category[] = [
  { id: "cafe", label: "카페/디저트" },
  { id: "mart", label: "대형마트" },
];

const mockItems: ParsedSpendingItem[] = [
  { merchant: "스타벅스", amount: 10000, category: "cafe" },
  { merchant: "스타벅스 승인취소", amount: -5500, category: "cafe" },
];

describe("ParsedItemsTable 환불/취소 항목 렌더링", () => {
  it("음수 금액 항목에 환불/취소 뱃지와 붉은색 텍스트 스타일이 적용되어야 한다", () => {
    render(
      <ParsedItemsTable
        categories={mockCategories}
        items={mockItems}
        onUpdateItem={vi.fn()}
        onDeleteItem={vi.fn()}
        importMode="merge"
        onImportModeChange={vi.fn()}
        onCancel={vi.fn()}
        onApply={vi.fn()}
      />
    );

    // 환불/취소 뱃지 확인
    expect(screen.getByText("환불/취소")).toBeInTheDocument();

    // 상단 안내 메시지 확인
    expect(
      screen.getByText("💡 환불/취소 내역(음수 금액)은 시뮬레이터 적용 시 지출에서 차감됩니다.")
    ).toBeInTheDocument();

    // 음수 금액 인풋 확인
    const amountInputs = screen.getAllByLabelText("금액");
    expect(amountInputs[1]).toHaveValue(-5500);
    expect(amountInputs[1]).toHaveClass("text-cost");
  });

  it("금액 수정 시 onUpdateItem이 호출되어야 한다", () => {
    const handleUpdate = vi.fn();
    render(
      <ParsedItemsTable
        categories={mockCategories}
        items={mockItems}
        onUpdateItem={handleUpdate}
        onDeleteItem={vi.fn()}
        importMode="merge"
        onImportModeChange={vi.fn()}
        onCancel={vi.fn()}
        onApply={vi.fn()}
      />
    );

    const amountInputs = screen.getAllByLabelText("금액");
    fireEvent.change(amountInputs[1], { target: { value: "-6000" } });
    expect(handleUpdate).toHaveBeenCalledWith(1, "amount", -6000);
  });

  it("가맹점명 인라인 수정 시 onUpdateItem이 호출되어야 한다", () => {
    const handleUpdate = vi.fn();
    render(
      <ParsedItemsTable
        categories={mockCategories}
        items={mockItems}
        onUpdateItem={handleUpdate}
        onDeleteItem={vi.fn()}
        importMode="merge"
        onImportModeChange={vi.fn()}
        onCancel={vi.fn()}
        onApply={vi.fn()}
      />
    );

    const merchantInputs = screen.getAllByLabelText("가맹점명");
    fireEvent.change(merchantInputs[0], { target: { value: "이디야커피" } });
    expect(handleUpdate).toHaveBeenCalledWith(0, "merchant", "이디야커피");
  });

  it("카테고리 셀렉트 박스 변경 시 onUpdateItem이 호출되어야 한다", () => {
    const handleUpdate = vi.fn();
    render(
      <ParsedItemsTable
        categories={mockCategories}
        items={mockItems}
        onUpdateItem={handleUpdate}
        onDeleteItem={vi.fn()}
        importMode="merge"
        onImportModeChange={vi.fn()}
        onCancel={vi.fn()}
        onApply={vi.fn()}
      />
    );

    const categorySelects = screen.getAllByLabelText("카테고리");
    fireEvent.change(categorySelects[0], { target: { value: "mart" } });
    expect(handleUpdate).toHaveBeenCalledWith(0, "category", "mart");
  });

  it("개별 삭제 버튼 클릭 시 onDeleteItem이 호출되어야 한다", () => {
    const handleDelete = vi.fn();
    render(
      <ParsedItemsTable
        categories={mockCategories}
        items={mockItems}
        onUpdateItem={vi.fn()}
        onDeleteItem={handleDelete}
        importMode="merge"
        onImportModeChange={vi.fn()}
        onCancel={vi.fn()}
        onApply={vi.fn()}
      />
    );

    const deleteButtons = screen.getAllByRole("button", { name: "항목 삭제" });
    fireEvent.click(deleteButtons[0]);
    expect(handleDelete).toHaveBeenCalledWith(0);
  });

  it("가져오기 모드(합산/덮어쓰기) 라디오 버튼 변경 시 onImportModeChange가 호출되어야 한다", () => {
    const handleModeChange = vi.fn();
    render(
      <ParsedItemsTable
        categories={mockCategories}
        items={mockItems}
        onUpdateItem={vi.fn()}
        onDeleteItem={vi.fn()}
        importMode="merge"
        onImportModeChange={handleModeChange}
        onCancel={vi.fn()}
        onApply={vi.fn()}
      />
    );

    const overwriteRadio = screen.getByLabelText("기존 값 덮어쓰기 (교체)");
    fireEvent.click(overwriteRadio);
    expect(handleModeChange).toHaveBeenCalledWith("overwrite");
  });

  it("취소 버튼 클릭 시 onCancel이 호출되어야 한다", () => {
    const handleCancel = vi.fn();
    render(
      <ParsedItemsTable
        categories={mockCategories}
        items={mockItems}
        onUpdateItem={vi.fn()}
        onDeleteItem={vi.fn()}
        importMode="merge"
        onImportModeChange={vi.fn()}
        onCancel={handleCancel}
        onApply={vi.fn()}
      />
    );

    const cancelBtn = screen.getByRole("button", { name: "취소" });
    fireEvent.click(cancelBtn);
    expect(handleCancel).toHaveBeenCalledTimes(1);
  });
});

describe("ParsedItemsTable 직접 항목 추가 및 총액 요약 표시", () => {
  it("하단에 직접 추가 버튼이 렌더링되고 클릭 시 onAddItem이 호출되어야 한다", () => {
    const handleAddItem = vi.fn();
    render(
      <ParsedItemsTable
        categories={mockCategories}
        items={mockItems}
        onUpdateItem={vi.fn()}
        onDeleteItem={vi.fn()}
        onAddItem={handleAddItem}
        importMode="merge"
        onImportModeChange={vi.fn()}
        onCancel={vi.fn()}
        onApply={vi.fn()}
      />
    );

    const addBtn = screen.getByRole("button", { name: /지출 항목 직접 추가/ });
    expect(addBtn).toBeInTheDocument();
    fireEvent.click(addBtn);
    expect(handleAddItem).toHaveBeenCalledTimes(1);
  });

  it("테이블 상단과 하단에 파싱 건수와 환불이 반영된 총 파싱 금액이 정확히 표시되어야 한다", () => {
    render(
      <ParsedItemsTable
        categories={mockCategories}
        items={mockItems}
        onUpdateItem={vi.fn()}
        onDeleteItem={vi.fn()}
        importMode="merge"
        onImportModeChange={vi.fn()}
        onCancel={vi.fn()}
        onApply={vi.fn()}
      />
    );

    // 10000 + (-5500) = 4500원
    expect(screen.getByText("파싱 건수:")).toBeInTheDocument();
    expect(screen.getByText("2건")).toBeInTheDocument();
    expect(screen.getAllByText("총 파싱 금액:").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("4,500원").length).toBeGreaterThanOrEqual(1);
  });
});

describe("ParsedItemsTable 전체 선택 및 일괄 삭제", () => {
  it("전체 선택 체크박스 클릭 시 모든 항목이 선택되고 선택 삭제 버튼이 나타나며 일괄 삭제가 동작해야 한다", () => {
    const handleDeleteSelected = vi.fn();
    render(
      <ParsedItemsTable
        categories={mockCategories}
        items={mockItems}
        onUpdateItem={vi.fn()}
        onDeleteItem={vi.fn()}
        onDeleteSelected={handleDeleteSelected}
        importMode="merge"
        onImportModeChange={vi.fn()}
        onCancel={vi.fn()}
        onApply={vi.fn()}
      />
    );

    // 초기에는 선택 삭제 버튼이 보이지 않음
    expect(screen.queryByText(/선택 삭제/)).not.toBeInTheDocument();

    // 전체 선택 체크박스 클릭
    const selectAllCheckbox = screen.getByLabelText("전체 선택");
    fireEvent.click(selectAllCheckbox);

    // 선택 삭제 버튼 확인 (상단 및 하단 버튼 중 첫 번째 클릭)
    const deleteSelectedButtons = screen.getAllByRole("button", { name: /선택 삭제/ });
    expect(deleteSelectedButtons.length).toBeGreaterThanOrEqual(1);
    expect(deleteSelectedButtons[0]).toHaveTextContent("선택 삭제 (2개)");

    fireEvent.click(deleteSelectedButtons[0]);
    expect(handleDeleteSelected).toHaveBeenCalledWith([0, 1]);
  });

  it("개별 항목 체크박스를 선택하여 특정 항목만 선택 삭제할 수 있어야 한다", () => {
    const handleDeleteSelected = vi.fn();
    render(
      <ParsedItemsTable
        categories={mockCategories}
        items={mockItems}
        onUpdateItem={vi.fn()}
        onDeleteItem={vi.fn()}
        onDeleteSelected={handleDeleteSelected}
        importMode="merge"
        onImportModeChange={vi.fn()}
        onCancel={vi.fn()}
        onApply={vi.fn()}
      />
    );

    const itemCheckbox = screen.getByLabelText("항목 선택 2");
    fireEvent.click(itemCheckbox);

    const deleteSelectedBtn = screen.getAllByRole("button", { name: /선택 삭제/ })[0];
    expect(deleteSelectedBtn).toHaveTextContent("선택 삭제 (1개)");

    fireEvent.click(deleteSelectedBtn);
    expect(handleDeleteSelected).toHaveBeenCalledWith([1]);
  });
});

describe("ParsedItemsTable 가맹점명 및 금액 유효성 검사", () => {
  it("가맹점명이 비어있는 항목이 있으면 경고 메시지를 띄우고 적용(onApply)을 차단해야 한다", () => {
    const handleApply = vi.fn();
    const invalidItems: ParsedSpendingItem[] = [
      { merchant: "", amount: 5000, category: "cafe" },
    ];

    render(
      <ParsedItemsTable
        categories={mockCategories}
        items={invalidItems}
        onUpdateItem={vi.fn()}
        onDeleteItem={vi.fn()}
        importMode="merge"
        onImportModeChange={vi.fn()}
        onCancel={vi.fn()}
        onApply={handleApply}
      />
    );

    const applyBtn = screen.getByRole("button", { name: /지출 시뮬레이터에 적용/ });
    fireEvent.click(applyBtn);

    expect(handleApply).not.toHaveBeenCalled();
    expect(screen.getByText("1번째 항목의 가맹점명을 입력해 주세요.")).toBeInTheDocument();
  });

  it("금액이 0원인 항목이 있으면 경고 메시지를 띄우고 적용(onApply)을 차단해야 한다", () => {
    const handleApply = vi.fn();
    const invalidItems: ParsedSpendingItem[] = [
      { merchant: "테스트 식당", amount: 0, category: "cafe" },
    ];

    render(
      <ParsedItemsTable
        categories={mockCategories}
        items={invalidItems}
        onUpdateItem={vi.fn()}
        onDeleteItem={vi.fn()}
        importMode="merge"
        onImportModeChange={vi.fn()}
        onCancel={vi.fn()}
        onApply={handleApply}
      />
    );

    const applyBtn = screen.getByRole("button", { name: /지출 시뮬레이터에 적용/ });
    fireEvent.click(applyBtn);

    expect(handleApply).not.toHaveBeenCalled();
    expect(screen.getByText("1번째 항목의 금액을 0원 초과하여 입력해 주세요.")).toBeInTheDocument();
  });

  it("모든 항목이 유효하면 정상적으로 onApply가 호출되어야 한다", () => {
    const handleApply = vi.fn();
    render(
      <ParsedItemsTable
        categories={mockCategories}
        items={mockItems}
        onUpdateItem={vi.fn()}
        onDeleteItem={vi.fn()}
        importMode="merge"
        onImportModeChange={vi.fn()}
        onCancel={vi.fn()}
        onApply={handleApply}
      />
    );

    const applyBtn = screen.getByRole("button", { name: /지출 시뮬레이터에 적용/ });
    fireEvent.click(applyBtn);

    expect(handleApply).toHaveBeenCalledTimes(1);
  });

  describe("다중 영수증 중복 의심 항목 렌더링 및 일괄 선택", () => {
    it("중복 의심 항목이 있을 때 경고 배너와 행 뱃지가 표시되고 일괄 선택할 수 있어야 한다", () => {
      const duplicateItems: ParsedSpendingItem[] = [
        { merchant: "스타벅스 강남점", amount: 4500, category: "cafe", isDuplicate: true },
        { merchant: "스타벅스 강남점", amount: 4500, category: "cafe", isDuplicate: true },
        { merchant: "이마트", amount: 35000, category: "mart", isDuplicate: false },
      ];

      render(
        <ParsedItemsTable
          categories={mockCategories}
          items={duplicateItems}
          onUpdateItem={vi.fn()}
          onDeleteItem={vi.fn()}
          onDeleteSelected={vi.fn()}
          importMode="merge"
          onImportModeChange={vi.fn()}
          onCancel={vi.fn()}
          onApply={vi.fn()}
        />
      );

      // 경고 배너 표시 확인
      expect(screen.getByText(/중복 의심 항목 2건/)).toBeInTheDocument();
      expect(screen.getAllByText("중복 의심").length).toBe(2);

      // 일괄 선택 버튼 클릭
      const selectDupBtn = screen.getByRole("button", { name: "중복 건 일괄 선택" });
      fireEvent.click(selectDupBtn);

      // 선택 삭제 버튼에 2개 선택됨이 표시되어야 함
      expect(screen.getAllByRole("button", { name: /선택 삭제 \(2개\)/ }).length).toBeGreaterThan(0);
    });
  });
});
