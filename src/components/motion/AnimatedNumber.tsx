import { useLayoutEffect, useRef } from "react";
import { MotionGlobalConfig, useReducedMotion } from "motion/react";

interface AnimatedNumberProps {
  value: number;
  format: (value: number) => string;
  className?: string;
  /** 처음 나타날 때 0부터 세어 올라갈지 여부 */
  countFromZero?: boolean;
}

const DURATION_MS = 600;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/**
 * 금액이 바뀔 때 이전 값에서 새 값까지 숫자가 굴러가듯 바뀝니다.
 * - React가 관리하는 텍스트 노드를 건드리지 않도록 글자는 effect에서만 씁니다.
 * - 숫자 하나를 세는 일이라 애니메이션 엔진 대신 requestAnimationFrame으로 가볍게 처리합니다.
 */
export function AnimatedNumber({ value, format, className, countFromZero = true }: AnimatedNumberProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const shownRef = useRef<number | null>(null);
  const reduceMotion = useReducedMotion();

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const from = shownRef.current ?? (countFromZero ? 0 : value);
    const write = (v: number) => {
      shownRef.current = v;
      node.textContent = format(Math.round(v));
    };

    if (reduceMotion || MotionGlobalConfig.skipAnimations || from === value) {
      write(value);
      return;
    }

    write(from);
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION_MS);
      write(from + (value - from) * easeOutCubic(t));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, format, countFromZero, reduceMotion]);

  return <span ref={ref} className={className} />;
}
