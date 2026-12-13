/** 탭 화면을 불러오는 동안 보여주는 자리 표시. 실제 화면처럼 제목·카드 묶음 모양으로 반짝입니다. */
export function LoadingSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <output className="sr-only">화면을 불러오는 중입니다</output>
      <div aria-hidden="true" className="flex flex-col gap-2">
        <div className="skeleton h-7 w-48 rounded-lg" />
        <div className="skeleton h-4 w-72 max-w-full rounded-md" />
      </div>
      <div aria-hidden="true" className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div
            key={i}
            className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"
          >
            <div className="skeleton aspect-[1.586/1] w-full rounded-lg" style={{ animationDelay: `${i * 60}ms` }} />
            <div className="skeleton h-4 w-2/3 rounded-md" style={{ animationDelay: `${i * 60}ms` }} />
            <div className="skeleton h-3 w-5/6 rounded-md" style={{ animationDelay: `${i * 60}ms` }} />
          </div>
        ))}
      </div>
    </div>
  );
}
