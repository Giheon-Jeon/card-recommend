import { useRef } from "react";
import { FileSpreadsheet, HelpCircle } from "lucide-react";
import { AnalyzingLabel } from "@/features/simulator/importer/AnalyzingLabel";
import { FileDropZone } from "@/features/simulator/importer/FileDropZone";
import { formatFileSize, isExcelFile, takeSelectedFiles } from "@/features/simulator/importer/importerUtils";
import { useToast } from "@/contexts/useToast";

const SUPPORTED_ISSUERS = ["신한", "현대", "삼성", "KB국민", "롯데", "우리", "하나", "NH농협", "토스/뱅샐"];

interface StatementFileTabProps {
  file: File | null;
  onSelect: (file: File) => void;
  onClear: () => void;
  isAnalyzing: boolean;
  onAnalyze: () => void;
}

/** 카드사에서 내려받은 엑셀·CSV 명세서를 올려 분석하는 탭 */
export function StatementFileTab({ file, onSelect, onClear, isAnalyzing, onAnalyze }: StatementFileTabProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const fileTypeLabel = file && isExcelFile(file) ? "엑셀" : "CSV";

  const handleDroppedFiles = (droppedFiles: File[]) => {
    if (droppedFiles.length > 1) {
      toast.warning("명세서 파일은 한 번에 1개만 업로드할 수 있어 첫 번째 파일만 선택되었습니다.");
    }
    const [firstFile] = droppedFiles;
    if (firstFile) onSelect(firstFile);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-subtle">
        <span className="font-semibold text-ink-muted">8대 카드사 자동 지원:</span>
        {SUPPORTED_ISSUERS.map((name) => (
          <span key={name} className="rounded-md bg-sunken px-2 py-0.5 font-medium text-ink-muted">
            {name}
          </span>
        ))}
      </div>

      {!file ? (
        <>
          {/* multiple 속성이 없어 이 다이얼로그 경로는 구조적으로 1개만 선택됩니다.
              다중 선택 시 경고 토스트는 드롭 경로(handleDroppedFiles)에만 있습니다. */}
          <input
            type="file"
            ref={inputRef}
            onChange={(e) => {
              const [selected] = takeSelectedFiles(e);
              if (selected) onSelect(selected);
            }}
            accept=".xlsx,.xls,.csv,.txt,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            aria-label="엑셀 및 CSV 명세서 파일 선택"
            className="hidden"
          />
          <FileDropZone
            ariaLabel="카드사 결제 내역 엑셀 및 CSV 파일 업로드"
            icon={<FileSpreadsheet className="h-8 w-8 text-ink-subtle mb-2 group-hover:text-accent-ink" />}
            title="카드사 결제 내역 엑셀(.xlsx/.xls) 및 CSV 파일 업로드"
            hint="엑셀 최대 10MB, CSV 최대 5MB, UTF-8 및 EUC-KR(CP949) 자동 감지"
            onClick={() => inputRef.current?.click()}
            onFiles={handleDroppedFiles}
          />
        </>
      ) : (
        <div className="flex flex-col sm:flex-row gap-4 items-center rounded-xl border border-line p-3 bg-sunken/30">
          <div className="flex h-20 w-18 items-center justify-center rounded-lg border border-accent/30 bg-accent-soft text-gain shadow-xs">
            <FileSpreadsheet className="h-8 w-8" />
          </div>
          <div className="flex-1 w-full text-center sm:text-left space-y-2">
            <div className="text-xs font-semibold text-ink-muted truncate">파일 준비됨: {file.name}</div>
            <div className="text-[10px] text-ink-subtle">크기: {formatFileSize(file.size)}</div>
            <div className="flex gap-2 justify-center sm:justify-start">
              <button
                onClick={onClear}
                className="rounded-lg border border-line-strong px-3 py-1.5 text-[10px] font-semibold text-ink-muted bg-surface hover:bg-sunken"
              >
                파일 교체
              </button>
              <button
                onClick={onAnalyze}
                disabled={isAnalyzing}
                className="flex items-center gap-1 rounded-lg bg-indigo-600 px-4.5 py-1.5 text-[10px] font-bold text-white hover:bg-indigo-700 disabled:bg-indigo-400"
              >
                <AnalyzingLabel
                  isAnalyzing={isAnalyzing}
                  busyText={`${fileTypeLabel} 분석 중...`}
                  idleText={`${fileTypeLabel} 분석 시작`}
                  spinnerClassName="h-3 w-3"
                />
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-start gap-2 rounded-xl bg-sunken border border-line p-3 text-[11px] text-ink-muted leading-relaxed">
        <HelpCircle className="h-4 w-4 text-accent-ink shrink-0 mt-0.5" />
        <div>
          주요 8개 카드사(신한, 현대, 삼성, KB국민, 롯데, 우리, 하나, NH농협 등)에서 내려받은 엑셀(.xlsx/.xls) 또는 CSV 파일을 그대로 업로드하세요. 가맹점명, 승인금액 및 환불/취소 내역을 자동으로 판별하여 카테고리별로 정형화합니다.
        </div>
      </div>
    </div>
  );
}
