import { prefersReducedMotion } from "@/lib/reducedMotion";

/**
 * 카드가 처음 화면에 들어올 때 한 번만 떠오르게 합니다.
 * - 목록 전체가 IntersectionObserver 하나를 같이 쓰고, 한 번 나타난 카드는 바로 감시를 끝냅니다.
 * - 나타난 카드에는 data-revealed를 붙이고, 움직임은 CSS(.reveal-on-scroll)가 맡습니다.
 *   (React가 관리하는 className을 건드리지 않도록 data 속성을 씁니다)
 * - CSS 스크롤 연동 애니메이션(animation-timeline: view())은 스크롤하는 매 프레임마다
 *   모든 카드의 스타일을 다시 계산해 느려서 쓰지 않습니다.
 */
let observer: IntersectionObserver | null = null;

function reveal(element: Element) {
  element.setAttribute("data-revealed", "");
}

function getObserver(): IntersectionObserver {
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        reveal(entry.target);
        observer?.unobserve(entry.target);
      }
    },
    { rootMargin: "0px 0px -8% 0px" },
  );
  return observer;
}

/** 카드 요소의 ref로 그대로 넘기면 됩니다. (React 19 ref 정리 함수 사용) */
export function revealOnScroll(element: HTMLElement | null) {
  if (!element) return;
  if (typeof IntersectionObserver === "undefined" || prefersReducedMotion()) {
    reveal(element);
    return;
  }
  const io = getObserver();
  io.observe(element);
  return () => io.unobserve(element);
}
