import type { ReactNode } from "react";
import { LazyMotion, MotionConfig, domAnimation } from "motion/react";

/**
 * 앱 전체의 애니메이션 설정.
 * - LazyMotion + `m` 컴포넌트로 필요한 기능만 번들에 넣습니다.
 *   (domAnimation: 등장·호버·탭·퇴장 애니메이션. 무거운 레이아웃·드래그 기능은 넣지 않습니다)
 * - 운영체제의 "동작 줄이기"를 켠 사용자는 이동·확대 애니메이션 없이 투명도만 바뀝니다.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user" transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}
