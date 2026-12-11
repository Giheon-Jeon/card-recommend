import { useEffect, useRef, useState } from "react";
import {
  createBatchReceiptItem,
  mergeAndDeduplicateItems,
  processReceiptBatchSequentially,
  retryBatchReceiptItem,
  validateBatchFiles,
  MAX_BATCH_RECEIPT_COUNT,
  type BatchReceiptItem,
} from "@/lib/importer/batchReceiptOcr";
import type { ParsedSpendingItem } from "@/lib/importer/importerParser";
import { useToast } from "@/contexts/useToast";
import { toErrorMessage } from "@/features/simulator/importer/importerUtils";

export interface BatchProgress {
  completed: number;
  total: number;
  currentName?: string;
}

const EMPTY_PROGRESS: BatchProgress = { completed: 0, total: 0 };

/** 영수증 요청 사이 간격(ms). Gemini API 호출 한도(Rate Limit)를 피하기 위해 순차로 보냅니다. */
const BATCH_DELAY_MS = 350;

function revokePreview(item: BatchReceiptItem) {
  if (!item.previewUrl?.startsWith("blob:")) return;
  try {
    URL.revokeObjectURL(item.previewUrl);
  } catch {
    // 이미 해제된 URL
  }
}

interface UseReceiptBatchOptions {
  /** 공백을 제거한 Gemini API Key. 비어 있으면 분석할 수 없습니다. */
  apiKey: string;
  setIsAnalyzing: (value: boolean) => void;
  setError: (message: string | null) => void;
  setParsedItems: (items: ParsedSpendingItem[]) => void;
}

/**
 * 여러 장의 영수증 이미지를 대기 큐에 모아 Gemini로 한 장씩 분석합니다.
 * 실패한 영수증은 개별로 재시도할 수 있고, 분석 도중 중단할 수 있습니다.
 */
export function useReceiptBatch({ apiKey, setIsAnalyzing, setError, setParsedItems }: UseReceiptBatchOptions) {
  const toast = useToast();
  const [queue, setQueue] = useState<BatchReceiptItem[]>([]);
  const [progress, setProgress] = useState<BatchProgress>(EMPTY_PROGRESS);
  const abortControllerRef = useRef<AbortController | null>(null);

  // 미리보기 ObjectURL은 화면을 떠날 때 한 번에 해제합니다.
  // (큐가 바뀔 때마다 해제하면 아직 보이는 썸네일까지 깨집니다.)
  const queueRef = useRef(queue);
  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);
  useEffect(() => () => queueRef.current.forEach(revokePreview), []);

  const updateItem = (id: string, patch: Partial<BatchReceiptItem> | BatchReceiptItem) =>
    setQueue((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  const addFiles = (files: File[]) => {
    setError(null);
    const { validFiles, errors } = validateBatchFiles(files, queue.length, MAX_BATCH_RECEIPT_COUNT);
    if (errors.length > 0) setError(errors.join(" "));
    if (validFiles.length > 0) setQueue((prev) => [...prev, ...validFiles.map((file) => createBatchReceiptItem(file))]);
  };

  const removeItem = (id: string) => {
    setQueue((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) revokePreview(target);
      return prev.filter((item) => item.id !== id);
    });
  };

  const clear = () => {
    queue.forEach(revokePreview);
    setQueue([]);
    setProgress(EMPTY_PROGRESS);
  };

  const analyze = async () => {
    if (queue.length === 0) {
      setError("분석할 이미지 파일을 선택해 주세요.");
      return;
    }
    if (!apiKey) {
      setError("이미지 분석(OCR/AI)은 Gemini API Key 등록이 필요합니다. 우측 상단 설정을 눌러 Key를 입력해 주세요.");
      return;
    }

    setIsAnalyzing(true);
    setError(null);
    setProgress({ completed: 0, total: queue.length });
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const results = await processReceiptBatchSequentially(queue, apiKey, {
        delayMs: BATCH_DELAY_MS,
        signal: controller.signal,
        callbacks: {
          onItemStart: (item, index, total) => {
            setProgress({ completed: index, total, currentName: item.file.name });
            updateItem(item.id, { status: "processing" });
          },
          onItemComplete: (updated, index, total) => {
            setProgress({ completed: index + 1, total, currentName: updated.file.name });
            updateItem(updated.id, updated);
          },
          onProgress: (completed, total, current) => {
            setProgress({ completed, total, currentName: current?.file.name });
          },
        },
      });

      setQueue(results);
      const { mergedItems, duplicateCount } = mergeAndDeduplicateItems(results);
      if (mergedItems.length === 0) {
        setError("영수증 이미지에서 지출 내역을 추출하지 못했습니다.");
        return;
      }

      setParsedItems(mergedItems);
      const successCount = results.filter((r) => r.status === "completed").length;
      const failCount = results.filter((r) => r.status === "error").length;
      if (failCount > 0) {
        toast.warning(`영수증 ${successCount}장 성공, ${failCount}장 실패. 실패 건은 아래에서 개별 재시도할 수 있습니다.`);
      } else {
        const dupMsg = duplicateCount > 0 ? ` (중복 의심 ${duplicateCount}건)` : "";
        toast.success(`영수증 ${successCount}장에서 총 ${mergedItems.length}건의 지출 내역을 추출했습니다.${dupMsg}`);
      }
    } catch (err) {
      setError(toErrorMessage(err, "이미지 분석 중 에러가 발생했습니다."));
    } finally {
      setIsAnalyzing(false);
      abortControllerRef.current = null;
    }
  };

  const retry = async (id: string) => {
    if (!apiKey) {
      setError("재시도 분석을 실행하려면 Gemini API Key 등록이 필요합니다.");
      return;
    }
    const target = queue.find((item) => item.id === id);
    if (!target) return;

    updateItem(id, { status: "processing", errorMessage: undefined });
    try {
      const updated = await retryBatchReceiptItem(target, apiKey);
      setQueue((prev) => {
        const next = prev.map((item) => (item.id === id ? updated : item));
        setParsedItems(mergeAndDeduplicateItems(next).mergedItems);
        return next;
      });
      if (updated.status === "completed") {
        toast.success(`영수증(${target.file.name}) 재시도 분석이 완료되었습니다.`);
      } else {
        toast.error(`영수증(${target.file.name}) 재시도에 실패했습니다.`);
      }
    } catch (err) {
      toast.error(toErrorMessage(err, "재시도 중 에러가 발생했습니다."));
    }
  };

  const abort = () => {
    if (!abortControllerRef.current) return;
    abortControllerRef.current.abort();
    setIsAnalyzing(false);
    toast.info("영수증 분석 작업이 중단되었습니다.");
  };

  return { queue, progress, addFiles, removeItem, clear, analyze, retry, abort };
}
