import { useEffect, useState } from "react";
import { catalogCards } from "@/lib/catalog/loadCatalog";

/**
 * PWA 지원: 오프라인에서 되는 기능 목록, 서비스 워커 등록, 온라인/오프라인 상태 훅
 */

export interface OfflineCapabilityItem {
  id: string;
  feature: string;
  availableOffline: boolean;
  description: string;
}

export const OFFLINE_CAPABILITIES: OfflineCapabilityItem[] = [
  {
    id: "catalog-gallery",
    feature: "카드 갤러리 및 조건별 필터·비교",
    availableOffline: true,
    description: `로컬 캐싱된 ${catalogCards.length.toLocaleString("ko-KR")}개 전체 카드 카탈로그 검색, 혜택 비교 및 인쇄`,
  },
  {
    id: "my-cards",
    feature: "내 카드 보관함 및 D-Day 트래커",
    availableOffline: true,
    description: "전월 실적 마감 D-Day, 연회비 청구 D-Day·손익 분석, JSON 백업 및 복원",
  },
  {
    id: "simulator-local",
    feature: "혜택 시뮬레이터 및 CSV/엑셀 명세서 파싱",
    availableOffline: true,
    description: "라이프스타일 프리셋, 직접 입력, 카드사 CSV·엑셀(.xlsx/.xls) 로컬 파싱 및 추천",
  },
  {
    id: "gemini-ocr-advice",
    feature: "Gemini AI 영수증 OCR 및 AI 소비 조언",
    availableOffline: false,
    description: "외부 Gemini API 통신이 필요하므로 네트워크 연결 시 활성화",
  },
];

/**
 * 서비스 워커를 등록합니다. 지원하지 않는 환경이거나 등록에 실패하면 null을 반환합니다.
 * 캐싱 전략 자체는 public/sw.js에 있습니다.
 */
export async function registerServiceWorker(swUrl = "/sw.js"): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  try {
    return await navigator.serviceWorker.register(swUrl, { scope: "/" });
  } catch {
    return null;
  }
}

export interface NetworkStatus {
  isOnline: boolean;
  reconnected: boolean;
  dismissReconnected: () => void;
}

/**
 * 브라우저의 실시간 네트워크 연결 상태(online / offline)를 감지하는 커스텀 훅입니다.
 */
export function useNetworkStatus(): NetworkStatus {
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    if (typeof navigator !== "undefined" && typeof navigator.onLine === "boolean") {
      return navigator.onLine;
    }
    return true;
  });
  const [reconnected, setReconnected] = useState(false);

  useEffect(() => {
    const handleOffline = () => {
      setIsOnline(false);
      setReconnected(false);
    };

    const handleOnline = () => {
      setIsOnline(true);
      setReconnected(true);
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  return {
    isOnline,
    reconnected,
    dismissReconnected: () => setReconnected(false),
  };
}
