import { useState } from "react";
import { AlertCircle, Check, Plus, Trash2 } from "lucide-react";
import type { ImportMode, ParsedItemsTableProps } from "@/types/importer";
import { useToast } from "@/contexts/useToast";

export type { ImportMode, ParsedItemsTableProps };

/** AI/로컬 분석 결과를 검토·수정하고 지출 시뮬레이터에 반영하기 전 보여주는 미리보기 테이블. */
export function ParsedItemsTable({
  categories,
  items,
  onUpdateItem,
  onDeleteItem,
  onDeleteSelected,
  onAddItem,
  importMode,
  onImportModeChange,
  onCancel,
  onApply,
}: ParsedItemsTableProps) {
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [validationError, setValidationError] = useState<string | null>(null);
  const toast = useToast();

  const hasRefund = items.some((item) => item.amount < 0);
  const duplicateIndices = items
    .map((item, idx) => (item.isDuplicate ? idx : -1))
    .filter((idx) => idx !== -1);
  const hasDuplicates = duplicateIndices.length > 0;
  const totalAmount = items.reduce((sum, item) => sum + item.amount, 0);
  const totalCount = items.length;

  const handleSelectDuplicates = () => {
    setSelectedIndices(new Set(duplicateIndices));
    toast.info(`중복 의심 항목 ${duplicateIndices.length}건이 선택되었습니다.`);
  };

  const handleToggleAll = () => {
    if (selectedIndices.size === items.length) {
      setSelectedIndices(new Set());
    } else {
      setSelectedIndices(new Set(items.map((_, i) => i)));
    }
  };

  const handleToggleIndex = (index: number) => {
    setSelectedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  const handleDeleteSelected = () => {
    if (selectedIndices.size === 0) return;
    const indices = Array.from(selectedIndices);
    if (onDeleteSelected) {
      onDeleteSelected(indices);
    } else {
      const sorted = [...indices].sort((a, b) => b - a);
      sorted.forEach((idx) => onDeleteItem(idx));
    }
    setSelectedIndices(new Set());
  };

  const handleSingleDelete = (index: number) => {
    onDeleteItem(index);
    setSelectedIndices((prev) => {
      const next = new Set<number>();
      for (const i of prev) {
        if (i < index) next.add(i);
        else if (i > index) next.add(i - 1);
      }
      return next;
    });
  };

  const handleApplyClick = () => {
    const emptyMerchantIdx = items.findIndex((item) => !item.merchant.trim());
    if (emptyMerchantIdx !== -1) {
      const msg = `${emptyMerchantIdx + 1}번째 항목의 가맹점명을 입력해 주세요.`;
      setValidationError(msg);
      toast.warning(msg);
      return;
    }

    const invalidAmountIdx = items.findIndex((item) => item.amount === 0);
    if (invalidAmountIdx !== -1) {
      const msg = `${invalidAmountIdx + 1}번째 항목의 금액을 0원 초과하여 입력해 주세요.`;
      setValidationError(msg);
      toast.warning(msg);
      return;
    }

    setValidationError(null);
    onApply();
  };

  return (
    <div className="mt-6 border-t border-line pt-5 animate-[fadeIn_0.25s_ease-out]">
      <div className="mb-3 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1">
        <h3 className="text-sm font-bold text-ink">지출 파싱 결과 미리보기 ({totalCount}건)</h3>
        <span className="text-xs text-ink-subtle">
          {hasRefund
            ? "💡 환불/취소 내역(음수 금액)은 시뮬레이터 적용 시 지출에서 차감됩니다."
            : "데이터를 검토하고 수정한 뒤 시뮬레이터에 적용하세요."}
        </span>
      </div>

      {validationError && (
        <div className="mb-3 flex items-center gap-2 rounded-xl bg-cost-soft border border-cost/30 p-3 text-xs text-cost font-medium">
          <AlertCircle className="h-4 w-4 text-cost shrink-0" />
          <span>{validationError}</span>
        </div>
      )}

      {/* 중복 의심 항목 안내 배너 */}
      {hasDuplicates && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-mark-soft border border-mark/40 px-3.5 py-2.5 text-xs text-mark-ink">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-mark-ink shrink-0" />
            <span>
              <strong>중복 의심 항목 {duplicateIndices.length}건</strong>이 감지되었습니다 (동일 가맹점 및 금액).
            </span>
          </div>
          <button
            type="button"
            onClick={handleSelectDuplicates}
            className="rounded-lg border border-amber-300 bg-surface px-2.5 py-1 text-[11px] font-bold text-mark-ink shadow-2xs hover:bg-mark-soft/60 transition-colors"
          >
            중복 건 일괄 선택
          </button>
        </div>
      )}

      {/* 총 파싱 요약 배너 */}
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-accent-soft/50 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-ink-muted">파싱 건수:</span>
            <span className="rounded-md bg-accent-soft/80 px-2 py-0.5 text-xs font-bold text-accent-ink">
              {totalCount}건
            </span>
          </div>
          {selectedIndices.size > 0 && (
            <button
              type="button"
              onClick={handleDeleteSelected}
              className="inline-flex items-center gap-1 rounded-md bg-cost-soft border border-cost/30 px-2 py-0.5 text-xs font-bold text-cost hover:bg-cost-soft transition-colors"
            >
              <Trash2 className="h-3 w-3" />
              선택 삭제 ({selectedIndices.size}개)
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-xs">
          <span className="font-semibold text-ink-muted">총 파싱 금액:</span>
          <span className="text-sm font-extrabold text-accent-ink">
            {totalAmount.toLocaleString()}원
          </span>
        </div>
      </div>

      <div className="relative overflow-x-auto rounded-xl border border-line">
        <table className="min-w-full divide-y divide-line text-left text-xs">
          <thead className="bg-sunken text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
            <tr>
              <th className="px-3 py-2.5 w-10 text-center">
                <input
                  type="checkbox"
                  aria-label="전체 선택"
                  checked={items.length > 0 && selectedIndices.size === items.length}
                  onChange={handleToggleAll}
                  className="rounded border-line-strong text-accent-ink focus:ring-indigo-500 cursor-pointer"
                />
              </th>
              <th className="px-4 py-2.5">가맹점(내역)</th>
              <th className="px-4 py-2.5 w-32">카테고리</th>
              <th className="px-4 py-2.5 w-32">금액</th>
              <th className="px-2 py-2.5 text-center w-12">삭제</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line bg-surface">
            {items.map((item, index) => {
              const isRefund = item.amount < 0;
              const isSelected = selectedIndices.has(index);
              const isMerchantEmpty = !item.merchant.trim();
              const isAmountZero = item.amount === 0;

              return (
                <tr
                  key={index}
                  className={`hover:bg-sunken/50 ${
                    isSelected ? "bg-accent-soft/40" : isRefund ? "bg-cost-soft/20" : ""
                  }`}
                >
                  <td className="px-3 py-2 text-center">
                    <input
                      type="checkbox"
                      aria-label={`항목 선택 ${index + 1}`}
                      checked={isSelected}
                      onChange={() => handleToggleIndex(index)}
                      className="rounded border-line-strong text-accent-ink focus:ring-indigo-500 cursor-pointer"
                    />
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-1.5">
                      {isRefund && (
                        <span className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold bg-cost-soft text-cost">
                          환불/취소
                        </span>
                      )}
                      {item.isDuplicate && (
                        <span className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold bg-mark-soft text-mark-ink" title="동일한 가맹점명과 금액의 중복 의심 항목입니다">
                          중복 의심
                        </span>
                      )}
                      <input
                        type="text"
                        aria-label="가맹점명"
                        placeholder={isMerchantEmpty ? "가맹점명 필수 입력" : ""}
                        value={item.merchant}
                        onChange={(e) => {
                          if (validationError) setValidationError(null);
                          onUpdateItem(index, "merchant", e.target.value);
                        }}
                        className={`w-full rounded-md border px-1.5 py-1 font-medium text-ink focus:bg-surface focus:outline-none ${
                          isMerchantEmpty && validationError
                            ? "border-rose-400 bg-cost-soft/40 placeholder:text-rose-400 focus:border-rose-500"
                            : "border-transparent bg-transparent hover:border-line focus:border-indigo-500"
                        }`}
                      />
                    </div>
                  </td>
                  <td className="px-4 py-2">
                    <select
                      value={item.category}
                      aria-label="카테고리"
                      onChange={(e) => onUpdateItem(index, "category", e.target.value)}
                      className="w-full rounded-md border border-transparent bg-transparent px-1 py-1 font-semibold text-ink-muted hover:border-line focus:border-indigo-500 focus:bg-surface focus:outline-none"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2">
                    <input
                      type="number"
                      aria-label="금액"
                      value={item.amount}
                      step={1000}
                      onChange={(e) => {
                        if (validationError) setValidationError(null);
                        onUpdateItem(index, "amount", Number(e.target.value) || 0);
                      }}
                      className={`w-full rounded-md border px-1.5 py-1 text-right font-bold focus:bg-surface focus:outline-none ${
                        isAmountZero && validationError
                          ? "border-rose-400 bg-cost-soft/40 text-cost focus:border-rose-500"
                          : isRefund
                          ? "border-transparent bg-transparent text-cost hover:border-line focus:border-indigo-500"
                          : "border-transparent bg-transparent text-ink hover:border-line focus:border-indigo-500"
                      }`}
                    />
                  </td>
                  <td className="px-2 py-2 text-center">
                    <button
                      type="button"
                      aria-label="항목 삭제"
                      onClick={() => handleSingleDelete(index)}
                      className="rounded-md p-1.5 text-ink-subtle hover:bg-cost-soft hover:text-red-600 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-2.5 flex items-center justify-between">
        {onAddItem ? (
          <button
            type="button"
            onClick={onAddItem}
            className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-indigo-300 bg-accent-soft/60 px-3 py-1.5 text-xs font-semibold text-accent-ink hover:bg-accent-soft/70 hover:border-indigo-400 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            지출 항목 직접 추가
          </button>
        ) : <div />}

        {selectedIndices.size > 0 && (
          <button
            type="button"
            onClick={handleDeleteSelected}
            className="inline-flex items-center gap-1 rounded-lg bg-cost-soft border border-cost/30 px-3 py-1.5 text-xs font-semibold text-cost hover:bg-cost-soft transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
            선택 삭제 ({selectedIndices.size}개)
          </button>
        )}
      </div>

      <div className="mt-4 flex flex-col justify-between gap-4 rounded-xl border border-line bg-accent-soft/20 p-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex gap-4">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted cursor-pointer">
              <input
                type="radio"
                name="importMode"
                checked={importMode === "merge"}
                onChange={() => onImportModeChange("merge")}
                className="text-accent-ink focus:ring-indigo-500"
              />
              기존 지출액에 합산 (누적)
            </label>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted cursor-pointer">
              <input
                type="radio"
                name="importMode"
                checked={importMode === "overwrite"}
                onChange={() => onImportModeChange("overwrite")}
                className="text-accent-ink focus:ring-indigo-500"
              />
              기존 값 덮어쓰기 (교체)
            </label>
          </div>

          <div className="hidden md:flex items-center gap-1.5 border-l border-line-strong pl-4 text-xs">
            <span className="text-ink-subtle font-medium">총 파싱 금액:</span>
            <span className="font-extrabold text-accent-ink text-sm">
              {totalAmount.toLocaleString()}원
            </span>
          </div>
        </div>

        <div className="flex gap-2 justify-end">
          <button
            onClick={onCancel}
            className="rounded-xl border border-line bg-surface px-4 py-2.5 text-xs font-bold text-ink-muted hover:bg-sunken transition-colors"
          >
            취소
          </button>
          <button
            onClick={handleApplyClick}
            className="flex items-center gap-1 rounded-xl bg-indigo-600 px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 transition-colors"
          >
            <Check className="h-4 w-4" />
            지출 시뮬레이터에 적용
          </button>
        </div>
      </div>
    </div>
  );
}
