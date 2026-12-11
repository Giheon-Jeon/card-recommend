import { useRef } from "react";
import { AlertCircle, AlertTriangle, ArrowRight, CheckCircle2, Plus, RefreshCw, RotateCcw, Upload, X } from "lucide-react";
import { MAX_BATCH_RECEIPT_COUNT, type BatchReceiptItem } from "@/lib/importer/batchReceiptOcr";
import { FileDropZone } from "@/features/simulator/importer/FileDropZone";
import { formatFileSize, takeSelectedFiles } from "@/features/simulator/importer/importerUtils";
import type { BatchProgress } from "@/features/simulator/importer/useReceiptBatch";

interface ReceiptTabProps {
  queue: BatchReceiptItem[];
  progress: BatchProgress;
  hasApiKey: boolean;
  isAnalyzing: boolean;
  onAddFiles: (files: File[]) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
  onAnalyze: () => void;
  onRetry: (id: string) => void;
  onAbort: () => void;
}

/** 영수증 이미지를 여러 장 올려 Gemini로 순차 분석하는 탭 */
export function ReceiptTab({
  queue,
  progress,
  hasApiKey,
  isAnalyzing,
  onAddFiles,
  onRemove,
  onClear,
  onAnalyze,
  onRetry,
  onAbort,
}: ReceiptTabProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const openPicker = () => inputRef.current?.click();

  return (
    <div className="space-y-4">
      <input
        type="file"
        ref={inputRef}
        onChange={(e) => {
          const files = takeSelectedFiles(e);
          if (files.length > 0) onAddFiles(files);
        }}
        multiple
        accept="image/jpeg,image/png,image/webp,image/heic,.jpg,.jpeg,.png,.webp,.heic"
        aria-label="이미지 파일 선택"
        className="hidden"
      />

      {queue.length === 0 ? (
        <FileDropZone
          ariaLabel="영수증 또는 이용 명세서 캡처 이미지 업로드"
          icon={<Upload className="h-8 w-8 text-ink-subtle mb-2 group-hover:text-accent-ink" />}
          title={`영수증 이미지 다중 일괄 업로드 (최대 ${MAX_BATCH_RECEIPT_COUNT}장)`}
          hint="최대 10MB, JPG/PNG/WebP 지원"
          onClick={openPicker}
          onFiles={onAddFiles}
        />
      ) : (
        <div className="space-y-3 rounded-xl border border-line bg-sunken/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-ink-muted">영수증 대기 큐</span>
              <span className="rounded-md bg-accent-soft px-2 py-0.5 text-[11px] font-extrabold text-accent-ink">
                {queue.length} / {MAX_BATCH_RECEIPT_COUNT}장
              </span>
            </div>

            <div className="flex items-center gap-2">
              {queue.length < MAX_BATCH_RECEIPT_COUNT && (
                <button
                  type="button"
                  onClick={openPicker}
                  disabled={isAnalyzing}
                  className="flex items-center gap-1 rounded-lg border border-line-strong bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink-muted shadow-2xs hover:bg-sunken disabled:opacity-50"
                >
                  <Plus className="h-3 w-3" />
                  영수증 추가
                </button>
              )}
              <button
                type="button"
                onClick={onClear}
                disabled={isAnalyzing}
                className="rounded-lg border border-line-strong bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink-muted shadow-2xs hover:bg-cost-soft hover:text-cost disabled:opacity-50"
              >
                전체 비우기
              </button>
            </div>
          </div>

          {(isAnalyzing || progress.completed > 0) && <BatchProgressBar progress={progress} isAnalyzing={isAnalyzing} />}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {queue.map((item, idx) => (
              <ReceiptQueueItem
                key={item.id}
                item={item}
                index={idx}
                isAnalyzing={isAnalyzing}
                onRemove={onRemove}
                onRetry={onRetry}
              />
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-line pt-3">
            <div className="text-[11px] text-ink-subtle">순차 처리 파이프라인으로 Rate Limit을 방지합니다.</div>

            <div className="flex items-center gap-2">
              {isAnalyzing ? (
                <button
                  type="button"
                  onClick={onAbort}
                  className="flex items-center gap-1.5 rounded-lg border border-rose-300 bg-cost-soft px-3.5 py-2 text-xs font-bold text-cost hover:bg-cost-soft"
                >
                  <X className="h-3.5 w-3.5" />
                  분석 중단
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onAnalyze}
                  className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 transition-colors"
                >
                  <Upload className="h-3.5 w-3.5" />
                  영수증 분석 시작 ({queue.length}장 순차 처리)
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {!hasApiKey && (
        <div className="flex items-start gap-2 rounded-xl bg-mark-soft border border-mark/40 p-3.5 text-[11px] text-mark-ink leading-relaxed">
          <AlertCircle className="h-4 w-4 text-mark-ink shrink-0 mt-0.5" />
          <div>
            <strong>알림:</strong> 이미지 OCR 분석을 실행하려면 **Gemini API Key** 등록이 필요합니다. 우측 상단의 <strong>Gemini API 설정</strong> 버튼을 눌러 키를 입력해 주세요. (또는 <strong>체험용 데모</strong> 탭을 클릭하여 미리 준비된 영수증으로 빠르게 연동 테스트를 진행할 수 있습니다.)
          </div>
        </div>
      )}
    </div>
  );
}

function BatchProgressBar({ progress, isAnalyzing }: { progress: BatchProgress; isAnalyzing: boolean }) {
  const percent = progress.total > 0 ? (progress.completed / progress.total) * 100 : 0;
  return (
    <div className="space-y-1.5 rounded-lg border border-line bg-accent-soft/40 p-3">
      <div className="flex items-center justify-between text-xs font-bold text-indigo-900">
        <span>분석 진행 상태</span>
        <span>
          {progress.completed} / {progress.total} 완료 ({Math.round(percent)}%)
        </span>
      </div>

      <div className="h-2 w-full overflow-hidden rounded-full bg-accent-soft">
        <div className="h-full bg-indigo-600 transition-all duration-300 ease-out" style={{ width: `${percent}%` }} />
      </div>

      {isAnalyzing && progress.currentName && (
        <p className="text-[10px] text-accent-ink animate-pulse truncate">
          현재 분석 중: {progress.currentName} (Gemini AI Vision)
        </p>
      )}
    </div>
  );
}

const ITEM_BORDER: Record<BatchReceiptItem["status"], string> = {
  pending: "border-line",
  processing: "border-indigo-400 ring-2 ring-indigo-500/10",
  error: "border-rose-300 bg-cost-soft/20",
  completed: "border-emerald-300 bg-accent-soft/20",
};

interface ReceiptQueueItemProps {
  item: BatchReceiptItem;
  index: number;
  isAnalyzing: boolean;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
}

function ReceiptQueueItem({ item, index, isAnalyzing, onRemove, onRetry }: ReceiptQueueItemProps) {
  return (
    <div
      className={`relative flex items-center gap-3 rounded-lg border p-2.5 bg-surface shadow-2xs transition-all ${ITEM_BORDER[item.status] ?? "border-line"}`}
    >
      <div className="relative h-14 w-12 shrink-0 overflow-hidden rounded-md border border-line bg-sunken flex items-center justify-center">
        {item.previewUrl ? (
          <img src={item.previewUrl} alt={`Preview ${index + 1}`} className="h-full w-full object-cover" />
        ) : (
          <Upload className="h-5 w-5 text-ink-subtle" />
        )}
      </div>

      <div className="flex-1 min-w-0 space-y-1">
        <div className="text-xs font-semibold text-ink-muted truncate" title={item.file.name}>
          파일 준비됨: {item.file.name}
        </div>
        <div className="text-[10px] text-ink-subtle">크기: {formatFileSize(item.file.size)}</div>

        <div className="flex items-center gap-1.5 pt-0.5">
          {item.status === "pending" && (
            <span className="rounded bg-sunken px-1.5 py-0.5 text-[9px] font-bold text-ink-muted">대기중</span>
          )}
          {item.status === "processing" && (
            <span className="inline-flex items-center gap-1 rounded bg-accent-soft px-1.5 py-0.5 text-[9px] font-bold text-accent-ink animate-pulse">
              <RefreshCw className="h-2.5 w-2.5 animate-spin" />
              분석중
            </span>
          )}
          {item.status === "completed" && (
            <span className="inline-flex items-center gap-1 rounded bg-accent-soft px-1.5 py-0.5 text-[9px] font-bold text-gain">
              <CheckCircle2 className="h-2.5 w-2.5" />
              {item.parsedItems?.length || 0}건 완료
            </span>
          )}
          {item.status === "error" && (
            <div className="flex items-center gap-1">
              <span className="inline-flex items-center gap-0.5 rounded bg-cost-soft px-1.5 py-0.5 text-[9px] font-bold text-cost">
                <AlertTriangle className="h-2.5 w-2.5" />
                실패
              </span>
              <button
                type="button"
                onClick={() => onRetry(item.id)}
                disabled={isAnalyzing}
                className="inline-flex items-center gap-0.5 rounded border border-cost/30 bg-surface px-1.5 py-0.5 text-[9px] font-bold text-cost hover:bg-cost-soft"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                재시도
              </button>
            </div>
          )}
        </div>

        {item.errorMessage && (
          <p className="text-[9px] text-cost truncate" title={item.errorMessage}>
            {item.errorMessage}
          </p>
        )}
      </div>

      {!isAnalyzing && (
        <button
          type="button"
          onClick={() => onRemove(item.id)}
          aria-label="영수증 항목 삭제"
          className="shrink-0 rounded p-1 text-ink-subtle hover:bg-sunken hover:text-ink-muted"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
