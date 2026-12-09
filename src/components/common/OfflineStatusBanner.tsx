import { useState } from "react";
import { OFFLINE_CAPABILITIES, useNetworkStatus } from "@/lib/pwa";

interface OfflineStatusBannerProps {
  /** 테스트 또는 미리보기용 강제 오프라인 플래그 */
  forceOffline?: boolean;
}

export function OfflineStatusBanner({ forceOffline }: OfflineStatusBannerProps) {
  const { isOnline, reconnected, dismissReconnected } = useNetworkStatus();
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  const effectiveOnline = forceOffline !== undefined ? !forceOffline : isOnline;

  if (effectiveOnline && !reconnected) {
    return null;
  }

  if (effectiveOnline && reconnected) {
    return (
      <output
        aria-live="polite"
        data-testid="online-reconnected-banner"
        className="no-print block w-full border-b border-line bg-accent-soft px-4 py-2 text-[13px] text-accent-ink"
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
            <span className="font-semibold">
              다시 연결되었습니다. Gemini AI 분석을 포함한 모든 기능을 쓸 수 있습니다.
            </span>
          </div>
          <button
            type="button"
            onClick={dismissReconnected}
            aria-label="네트워크 복구 알림 닫기"
            data-testid="dismiss-reconnected-btn"
            className="rounded-md px-2 py-0.5 text-xs font-semibold hover:bg-surface/60"
          >
            닫기
          </button>
        </div>
      </output>
    );
  }

  return (
    <output
      aria-live="polite"
      data-testid="offline-status-banner"
      className="no-print block w-full border-b border-line bg-mark-soft px-4 py-2.5 text-[13px] text-ink"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="inline-flex h-2 w-2 shrink-0 rounded-full bg-mark"
              aria-hidden="true"
            />
            <span className="font-bold text-mark-ink">
              오프라인 상태
            </span>
            <span className="text-ink-muted">
              저장된 카드 목록·내 카드·시뮬레이터는 그대로 쓸 수 있습니다.
            </span>
          </div>

          <button
            type="button"
            onClick={() => setIsGuideOpen((prev) => !prev)}
            aria-expanded={isGuideOpen}
            data-testid="offline-guide-toggle-btn"
            className="inline-flex items-center gap-1 rounded-md border border-line-strong bg-surface px-2.5 py-1 text-xs font-semibold text-ink transition-colors hover:bg-sunken"
          >
            <span>{isGuideOpen ? "오프라인 동작 가이드 접기" : "오프라인 동작 가이드 보기"}</span>
            <span aria-hidden="true">{isGuideOpen ? "▲" : "▼"}</span>
          </button>
        </div>

        {isGuideOpen && (
          <div
            data-testid="offline-guide-panel"
            className="rounded-lg border border-line bg-surface p-3.5 text-ink"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-[13px] font-bold">
                오프라인에서 되는 기능
              </p>
              <span className="text-xs text-ink-subtle">
                홈 화면에 추가하면 앱처럼 실행됩니다.
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {OFFLINE_CAPABILITIES.map((item) => (
                <div
                  key={item.id}
                  data-testid={`offline-capability-${item.id}`}
                  className="flex items-start justify-between gap-2 rounded-md bg-sunken p-2.5"
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[13px] font-semibold">
                      {item.feature}
                    </span>
                    <span className="text-xs text-ink-subtle">
                      {item.description}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold ${
                      item.availableOffline ? "bg-accent-soft text-accent-ink" : "bg-cost-soft text-cost"
                    }`}
                  >
                    {item.availableOffline ? "오프라인 가능" : "온라인 필요"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </output>
  );
}
