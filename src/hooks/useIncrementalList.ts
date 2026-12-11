import { useEffect, useRef, useState } from "react";

/**
 * 긴 목록을 pageSize개씩 늘려 가며 보여 줍니다.
 * 목록 끝의 sentinel 요소가 화면 근처(300px)에 오면 다음 묶음을 자동으로 붙입니다(무한 스크롤).
 */
export function useIncrementalList(total: number, pageSize: number) {
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const hasMore = visibleCount < total;

  const showMore = () => setVisibleCount((v) => Math.min(v + pageSize, total));
  const reset = () => setVisibleCount(pageSize);

  useEffect(() => {
    if (!hasMore || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) setVisibleCount((v) => Math.min(v + pageSize, total));
      },
      { rootMargin: "300px" },
    );
    if (sentinelRef.current) observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [hasMore, total, pageSize]);

  return { visibleCount, hasMore, showMore, reset, sentinelRef };
}
