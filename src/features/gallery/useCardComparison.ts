import { useState, useCallback, useEffect } from "react";
import type { CatalogEntry } from "@/types/catalog";
import { useToast } from "@/contexts/useToast";
import { findCatalogEntry } from "@/lib/catalog/loadCatalog";
import { readJson, writeJson } from "@/lib/storage";

export const COMPARE_STORAGE_KEY = "card-recommend:compare-cards";
export const MAX_COMPARE_COUNT = 3;

/** 저장된 카드 번호(sourceId)를 카드로 바꿉니다. 중복, 카탈로그에 없는 번호, 최대 장수를 넘는 카드는 버립니다. */
function readStoredCards(): CatalogEntry[] {
  const stored = readJson(COMPARE_STORAGE_KEY);
  if (!Array.isArray(stored)) return [];
  return [...new Set<number>(stored)]
    .map(findCatalogEntry)
    .filter((entry) => entry !== undefined)
    .slice(0, MAX_COMPARE_COUNT);
}

/**
 * 비교함에 담은 카드를 관리하고 localStorage에 동기화합니다.
 * @param initialCards 공유 링크로 받은 카드 (최대 MAX_COMPARE_COUNT장). 있으면 저장된 비교함 대신 씁니다.
 * 공유 카드가 2장 이상이면 비교 모달을 바로 엽니다.
 */
export function useCardComparison(initialCards: CatalogEntry[] = []) {
  const [selectedCards, setSelectedCards] = useState<CatalogEntry[]>(() =>
    initialCards.length > 0 ? initialCards.slice(0, MAX_COMPARE_COUNT) : readStoredCards(),
  );
  const [isModalOpen, setIsModalOpen] = useState(() => initialCards.length >= 2);
  const toast = useToast();

  useEffect(() => {
    writeJson(COMPARE_STORAGE_KEY, selectedCards.length > 0 ? selectedCards.map((c) => c.sourceId) : null);
  }, [selectedCards]);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === COMPARE_STORAGE_KEY) setSelectedCards(readStoredCards());
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const isSelected = useCallback(
    (sourceId: number) => {
      return selectedCards.some((card) => card.sourceId === sourceId);
    },
    [selectedCards],
  );

  const toggleCard = useCallback(
    (entry: CatalogEntry): boolean => {
      const exists = selectedCards.some((c) => c.sourceId === entry.sourceId);
      if (exists) {
        setSelectedCards((prev) => prev.filter((c) => c.sourceId !== entry.sourceId));
        toast.info(`${entry.name} 카드를 비교함에서 제외했습니다.`);
        return true;
      }

      if (selectedCards.length >= MAX_COMPARE_COUNT) {
        toast.warning(`비교할 카드는 최대 ${MAX_COMPARE_COUNT}장까지 선택할 수 있습니다.`);
        return false;
      }

      setSelectedCards((prev) => [...prev, entry]);
      toast.success(`${entry.name} 카드를 비교함에 담았습니다. (${selectedCards.length + 1}/${MAX_COMPARE_COUNT})`);
      return true;
    },
    [selectedCards, toast],
  );

  const removeCard = useCallback(
    (sourceId: number) => {
      const target = selectedCards.find((c) => c.sourceId === sourceId);
      if (target) {
        toast.info(`${target.name} 카드를 비교함에서 제외했습니다.`);
      }
      setSelectedCards((prev) => prev.filter((c) => c.sourceId !== sourceId));
    },
    [selectedCards, toast],
  );

  const clear = useCallback(() => {
    if (selectedCards.length > 0) {
      toast.info("비교함을 모두 비웠습니다.");
    }
    setSelectedCards([]);
    setIsModalOpen(false);
  }, [selectedCards.length, toast]);

  const openModal = useCallback(() => {
    if (selectedCards.length < 2) {
      toast.info("비교하려면 최소 2장 이상의 카드를 선택해 주세요.");
      return;
    }
    setIsModalOpen(true);
  }, [selectedCards.length, toast]);

  const closeModal = useCallback(() => {
    setIsModalOpen(false);
  }, []);

  return {
    selectedCards,
    isSelected,
    toggleCard,
    removeCard,
    clear,
    isModalOpen,
    openModal,
    closeModal,
    count: selectedCards.length,
    isMax: selectedCards.length >= MAX_COMPARE_COUNT,
  };
}
