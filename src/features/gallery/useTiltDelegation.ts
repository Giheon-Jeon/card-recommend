import { useCallback, useEffect, useRef, type PointerEvent } from "react";
import { prefersReducedMotion } from "@/lib/reducedMotion";

/** 마우스를 따라 기울어지는 최대 각도(도) */
const MAX_TILT = 9;

/**
 * 카드 이미지 기울기·광택을 카드 목록 전체에 감시 장치 하나로 처리합니다.
 * - 목록에 onPointerMove/onPointerLeave를 달면, 마우스 아래의 `[data-tilt]` 요소 하나에만 CSS 변수를 씁니다.
 * - 계산은 화면 갱신 주기(requestAnimationFrame)에 한 번만 하고, 실제 움직임은 CSS(.tilt-card, .tilt-glare)가 맡습니다.
 * - 터치·펜 입력과 "동작 줄이기" 설정에서는 동작하지 않습니다.
 */
export function useTiltDelegation() {
  const activeRef = useRef<HTMLElement | null>(null);
  const frameRef = useRef(0);

  const reset = useCallback(() => {
    cancelAnimationFrame(frameRef.current);
    activeRef.current?.removeAttribute("data-tilting");
    activeRef.current = null;
  }, []);

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== "mouse" || prefersReducedMotion()) return;
      const target = (event.target as Element).closest<HTMLElement>("[data-tilt]");
      if (target !== activeRef.current) reset();
      if (!target) return;
      activeRef.current = target;

      const { clientX, clientY } = event;
      cancelAnimationFrame(frameRef.current);
      frameRef.current = requestAnimationFrame(() => {
        const rect = target.getBoundingClientRect();
        const px = (clientX - rect.left) / rect.width;
        const py = (clientY - rect.top) / rect.height;
        target.style.setProperty("--tilt-x", `${(-(py - 0.5) * 2 * MAX_TILT).toFixed(2)}deg`);
        target.style.setProperty("--tilt-y", `${((px - 0.5) * 2 * MAX_TILT).toFixed(2)}deg`);
        target.style.setProperty("--glare-x", `${(px * 100).toFixed(1)}%`);
        target.style.setProperty("--glare-y", `${(py * 100).toFixed(1)}%`);
        target.setAttribute("data-tilting", "");
      });
    },
    [reset],
  );

  useEffect(() => reset, [reset]);

  return { onPointerMove, onPointerLeave: reset };
}
