import { useEffect, useState } from "react";
import { prefersReducedMotion } from "@/lib/reducedMotion";

/**
 * 사라질 때 퇴장 애니메이션을 보여주기 위해 `show`가 false가 된 뒤에도 exitMs 동안 그대로 그려 둡니다.
 * - mounted: 화면에 그릴지 여부
 * - closing: 퇴장 애니메이션 중인지 여부 (이때는 클릭 등을 막는 것이 좋습니다)
 * "동작 줄이기" 설정에서는 기다리지 않고 바로 사라집니다.
 */
export function usePresence(show: boolean, exitMs: number) {
  const [mounted, setMounted] = useState(show);
  const [prevShow, setPrevShow] = useState(show);

  if (show !== prevShow) {
    setPrevShow(show);
    if (show) setMounted(true);
    else if (prefersReducedMotion()) setMounted(false);
  }

  useEffect(() => {
    if (show || !mounted) return;
    const timer = setTimeout(() => setMounted(false), exitMs);
    return () => clearTimeout(timer);
  }, [show, mounted, exitMs]);

  return { mounted, closing: mounted && !show };
}
