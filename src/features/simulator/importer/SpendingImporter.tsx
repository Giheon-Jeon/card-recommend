import { lazy, Suspense, useState, type ComponentType } from "react";
import { AlertCircle, FileSpreadsheet, FileText, HelpCircle, SlidersHorizontal, Upload, Zap } from "lucide-react";
import { parseTextLocally, parseWithGemini, type ParsedSpendingItem } from "@/lib/importer/importerParser";
import { validateCsvFile, validateExcelFile } from "@/lib/importer/statementFileValidation";
import { GEMINI_MODEL_LABEL } from "@/lib/geminiConfig";
import type { Category } from "@/types/card";
import type { ImportMode } from "@/types/importer";
import { useGeminiApiKey, type StorageType } from "@/contexts/useGeminiApiKey";
import { useToast } from "@/contexts/useToast";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ApiKeySettings } from "@/features/simulator/importer/ApiKeySettings";
import { ParsedItemsTable } from "@/features/simulator/importer/ParsedItemsTable";
import { DemoTab } from "@/features/simulator/importer/DemoTab";
import type { DemoScenario } from "@/features/simulator/importer/demoScenarios";
import { TextTab } from "@/features/simulator/importer/TextTab";
import { StatementFileTab } from "@/features/simulator/importer/StatementFileTab";
import { ReceiptTab } from "@/features/simulator/importer/ReceiptTab";
import { useReceiptBatch } from "@/features/simulator/importer/useReceiptBatch";
import { isExcelFile, toErrorMessage } from "@/features/simulator/importer/importerUtils";

interface SpendingImporterProps {
  categories: Category[];
  onImport: (items: ParsedSpendingItem[], mode: ImportMode) => void;
}

type TabId = "demo" | "csv" | "text" | "image";

/** 가맹점 규칙 관리 창은 열 때만 불러옵니다. */
const MerchantRulesModal = lazy(() =>
  import("@/features/simulator/importer/MerchantRulesModal").then((m) => ({ default: m.MerchantRulesModal })),
);
const TABS: { id: TabId; label: string; icon: ComponentType<{ className?: string }> }[] = [
  { id: "demo", label: "체험용 데모", icon: HelpCircle },
  { id: "csv", label: "엑셀 / CSV 명세서", icon: FileSpreadsheet },
  { id: "text", label: "결제 내역 텍스트", icon: FileText },
  { id: "image", label: "영수증 이미지", icon: Upload },
];

/** 데모는 실제 분석처럼 보이도록 잠깐 기다렸다가 결과를 보여 줍니다. */
const DEMO_DELAY_MS = 1200;

/**
 * 외부 지출 내역 가져오기.
 * 데모·카드사 명세서(엑셀/CSV)·결제 문자 텍스트·영수증 이미지에서 지출 항목을 뽑아
 * 표에서 검토·수정한 뒤 시뮬레이터 지출에 반영합니다.
 */
export function SpendingImporter({ categories, onImport }: SpendingImporterProps) {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<TabId>("demo");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [parsedItems, setParsedItems] = useState<ParsedSpendingItem[]>([]);
  const [importMode, setImportMode] = useState<ImportMode>("merge");
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);
  const [textInput, setTextInput] = useState("");
  const [statementFile, setStatementFile] = useState<File | null>(null);

  // API Key는 저장 버튼을 누르기 전까지 입력 중인 값(draft)으로 따로 둡니다.
  const { apiKey: savedApiKey, storageType, saveApiKey, removeApiKey } = useGeminiApiKey();
  const apiKey = savedApiKey.trim();
  const [draftApiKey, setDraftApiKey] = useState(savedApiKey);
  const [prevSavedApiKey, setPrevSavedApiKey] = useState(savedApiKey);
  if (savedApiKey !== prevSavedApiKey) {
    setPrevSavedApiKey(savedApiKey);
    setDraftApiKey(savedApiKey);
  }

  const receipts = useReceiptBatch({ apiKey, setIsAnalyzing, setError: setAnalysisError, setParsedItems });

  /** 분석 공통 흐름: 이전 결과·오류를 지우고, 끝나면 로딩을 해제합니다. */
  const runAnalysis = async (task: () => Promise<void>, fallbackError: string) => {
    setIsAnalyzing(true);
    setAnalysisError(null);
    setParsedItems([]);
    try {
      await task();
    } catch (err) {
      setAnalysisError(toErrorMessage(err, fallbackError));
    } finally {
      setIsAnalyzing(false);
    }
  };

  const analyzeText = () => {
    if (!textInput.trim()) {
      setAnalysisError("지출 내역 텍스트를 입력해 주세요.");
      return;
    }
    if (apiKey) {
      void runAnalysis(async () => {
        setParsedItems(await parseWithGemini(apiKey, textInput));
      }, "텍스트 분석 중 에러가 발생했습니다.");
      return;
    }

    // API Key가 없으면 키워드 규칙으로 즉시(동기) 분석합니다.
    const result = parseTextLocally(textInput);
    setParsedItems(result);
    setAnalysisError(
      result.length === 0
        ? "텍스트에서 인식 가능한 금액이나 결제 내역을 찾지 못했습니다. Gemini API Key를 등록하면 정확한 분석이 가능합니다."
        : null,
    );
  };

  const selectStatementFile = (file: File) => {
    const validation = isExcelFile(file) ? validateExcelFile(file) : validateCsvFile(file);
    if (!validation.isValid) {
      setAnalysisError(validation.error || "올바르지 않은 명세서 파일입니다.");
      setStatementFile(null);
      return;
    }
    setStatementFile(file);
    setAnalysisError(null);
  };

  const analyzeStatementFile = () => {
    if (!statementFile) {
      setAnalysisError("분석할 엑셀 또는 CSV 파일을 선택해 주세요.");
      return;
    }
    void runAnalysis(async () => {
      // 명세서 파서는 크기가 커서 실제로 분석할 때만 불러옵니다.
      const isExcel = isExcelFile(statementFile);
      const result = isExcel
        ? await import("@/lib/importer/excelSpendingParser").then((m) => m.parseExcelFile(statementFile))
        : await import("@/lib/importer/csvSpendingParser").then((m) => m.parseCsvFile(statementFile));
      setParsedItems(result);
      toast.success(`${isExcel ? "엑셀" : "CSV"} 명세서에서 ${result.length}건의 지출 내역을 성공적으로 추출했습니다.`);
    }, "명세서 파일 분석 중 에러가 발생했습니다.");
  };

  const runDemo = (scenario: DemoScenario) => {
    setIsAnalyzing(true);
    setAnalysisError(null);
    setParsedItems([]);
    setTimeout(() => {
      setIsAnalyzing(false);
      setParsedItems(scenario.items);
      if (scenario.notice) toast.info(scenario.notice);
    }, DEMO_DELAY_MS);
  };

  // ---- 분석 결과 표 편집 ----
  const updateItem = <K extends keyof ParsedSpendingItem>(index: number, field: K, value: ParsedSpendingItem[K]) =>
    setParsedItems((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));

  const deleteItems = (indices: number[]) => {
    const removed = new Set(indices);
    setParsedItems((prev) => prev.filter((_, i) => !removed.has(i)));
  };

  const addItem = () =>
    setParsedItems((prev) => [...prev, { merchant: "", amount: 0, category: categories[0]?.id || "other" }]);

  const applyToSimulator = () => {
    if (parsedItems.length === 0) return;
    if (parsedItems.some((item) => !item.merchant.trim() || item.amount === 0)) {
      setAnalysisError("가맹점명이 비어있거나 금액이 0원인 항목이 있습니다. 확인 후 다시 시도해 주세요.");
      return;
    }
    onImport(parsedItems, importMode);
    toast.success(`지출 내역 ${parsedItems.length}건이 시뮬레이터에 성공적으로 반영되었습니다.`);
    setParsedItems([]);
    setTextInput("");
    receipts.clear();
    setStatementFile(null);
  };

  return (
    <section className="relative rounded-2xl border border-line bg-surface p-6 shadow-sm transition-all duration-300 hover:shadow-md">
      <div className="flex flex-col justify-between gap-4 border-b border-line pb-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-ink">
            <Zap className="h-5 w-5 text-accent-ink fill-indigo-100" />
            외부 지출 내역 가져오기
          </h2>
          <p className="mt-1 text-sm text-ink-subtle">
            결제 문자 내역이나 영수증 이미지를 업로드하여 이번 달 지출 금액을 원클릭으로 정리하세요.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsRulesModalOpen(true)}
            aria-label="가맹점 자동 분류 규칙 설정"
            className="flex items-center gap-1.5 rounded-xl border border-line bg-sunken/80 px-3 py-2 text-xs font-bold text-ink-muted shadow-2xs transition-all duration-200 hover:border-indigo-300 hover:bg-surface hover:text-accent-ink focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-accent-ink" />
            <span>분류 규칙 사전</span>
          </button>

          <ApiKeySettings
            apiKey={draftApiKey}
            storageType={storageType}
            onChange={setDraftApiKey}
            onSave={(type?: StorageType) => {
              saveApiKey(draftApiKey.trim(), type);
              toast.success("Gemini API Key가 안전하게 저장되었습니다.");
            }}
            onRemove={() => {
              removeApiKey();
              setDraftApiKey("");
              toast.info("Gemini API Key가 삭제되었습니다.");
            }}
          />
        </div>
      </div>

      <div className="mt-4 flex gap-1 rounded-xl bg-sunken/70 p-1">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => {
              setActiveTab(id);
              setAnalysisError(null);
            }}
            className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-bold transition-all duration-200 ${
              activeTab === id ? "bg-surface text-accent-ink shadow-sm" : "text-ink-subtle hover:text-ink"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      <div className="mt-5 min-h-[160px]">
        {activeTab === "demo" && <DemoTab onRun={runDemo} />}
        {activeTab === "text" && (
          <TextTab
            value={textInput}
            onChange={setTextInput}
            hasApiKey={Boolean(apiKey)}
            isAnalyzing={isAnalyzing}
            onAnalyze={analyzeText}
          />
        )}
        {activeTab === "csv" && (
          <StatementFileTab
            file={statementFile}
            onSelect={selectStatementFile}
            onClear={() => setStatementFile(null)}
            isAnalyzing={isAnalyzing}
            onAnalyze={analyzeStatementFile}
          />
        )}
        {activeTab === "image" && (
          <ReceiptTab
            queue={receipts.queue}
            progress={receipts.progress}
            hasApiKey={Boolean(apiKey)}
            isAnalyzing={isAnalyzing}
            onAddFiles={receipts.addFiles}
            onRemove={receipts.removeItem}
            onClear={receipts.clear}
            onAnalyze={() => void receipts.analyze()}
            onRetry={(id) => void receipts.retry(id)}
            onAbort={receipts.abort}
          />
        )}
      </div>

      {analysisError && (
        <div className="mt-4 flex items-center gap-2 rounded-xl bg-cost-soft border border-cost/30 p-3 text-xs text-red-700">
          <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
          <span>{analysisError}</span>
        </div>
      )}

      {isAnalyzing && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center rounded-2xl bg-surface/80 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-3">
            {/* 문서를 한 줄씩 읽어 내려가는 모양 */}
            <div aria-hidden="true" className="relative flex h-14 w-11 flex-col gap-1.5 overflow-hidden rounded-md border border-line-strong bg-surface p-2 shadow-sm">
              <span className="h-1 w-full rounded-full bg-sunken" />
              <span className="h-1 w-4/5 rounded-full bg-sunken" />
              <span className="h-1 w-full rounded-full bg-sunken" />
              <span className="h-1 w-3/5 rounded-full bg-sunken" />
              <span className="absolute inset-x-0 h-0.5 bg-accent shadow-[0_0_8px_var(--accent)] animate-[scan_1.6s_ease-in-out_infinite]" />
            </div>
            <output className="block text-sm font-bold text-ink">지출 내역 분석 및 카테고리 매핑 중...</output>
            <div aria-hidden="true" className="h-1 w-40 overflow-hidden rounded-full bg-sunken">
              <span className="block h-full w-2/5 rounded-full bg-accent animate-[indeterminate_1.2s_ease-in-out_infinite]" />
            </div>
            <div className="text-[10px] text-ink-subtle">{GEMINI_MODEL_LABEL} AI가 지출 항목을 파싱하고 있습니다.</div>
          </div>
        </div>
      )}

      {parsedItems.length > 0 && (
        <ErrorBoundary
          fallbackTitle="지출 내역 표 오류"
          fallbackMessage="파싱된 지출 내역 표를 렌더링하는 중 문제가 발생했습니다."
          onReset={() => setParsedItems([])}
        >
          <ParsedItemsTable
            categories={categories}
            items={parsedItems}
            onUpdateItem={updateItem}
            onDeleteItem={(index) => deleteItems([index])}
            onDeleteSelected={deleteItems}
            onAddItem={addItem}
            importMode={importMode}
            onImportModeChange={setImportMode}
            onCancel={() => setParsedItems([])}
            onApply={applyToSimulator}
          />
        </ErrorBoundary>
      )}

      {isRulesModalOpen && (
        <Suspense fallback={null}>
          <MerchantRulesModal isOpen onClose={() => setIsRulesModalOpen(false)} categories={categories} />
        </Suspense>
      )}
    </section>
  );
}
