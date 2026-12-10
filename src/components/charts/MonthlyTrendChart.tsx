/* oxlint-disable jsx-a11y/prefer-tag-over-role */
import { useEffect, useId, useRef, useState } from "react";
import { formatWon } from "@/lib/format";

export interface MonthlyTrendPoint {
  /** "YYYY-MM" */
  month: string;
  spend: number;
  benefit: number;
}

interface MonthlyTrendChartProps {
  data: MonthlyTrendPoint[];
  className?: string;
}

/** 컨테이너 폭을 측정하기 전(또는 ResizeObserver가 없는 환경)의 기본 폭 */
const DEFAULT_WIDTH = 640;
const MIN_WIDTH = 280;
const PAD_LEFT = 8;
const PAD_RIGHT = 8;
const PANEL_HEIGHT = 96;
const GAP = 28;
const AXIS_HEIGHT = 22;

const monthLabel = (month: string) => `${Number(month.slice(5))}월`;
const fullMonthLabel = (month: string) => `${month.slice(0, 4)}년 ${Number(month.slice(5))}월`;
const shortWon = (value: number) => {
  const abs = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  if (abs >= 10000) return `${sign}${Math.round(abs / 1000) / 10}만`;
  return `${sign}${Math.round(abs).toLocaleString()}`;
};

/**
 * [Issue #143] 월별 지출(막대)과 1위 카드 월 순혜택(선) 추이.
 * 단위가 크게 다른 두 지표를 이중 축 대신 x축을 공유하는 두 패널(small multiples)로 그립니다.
 */
export function MonthlyTrendChart({ data, className = "" }: MonthlyTrendChartProps) {
  const chartId = useId();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // SVG를 실제 픽셀 폭으로 그려 모바일에서 글자가 축소되지 않도록 함
  const [WIDTH, setWidth] = useState(DEFAULT_WIDTH);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.max(MIN_WIDTH, Math.round(entry.contentRect.width)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  if (data.length === 0) return null;

  const plotWidth = WIDTH - PAD_LEFT - PAD_RIGHT;
  const step = plotWidth / data.length;
  const centerX = (i: number) => PAD_LEFT + step * i + step / 2;
  const barWidth = Math.min(28, step * 0.5);

  // 패널 1: 지출 막대 (0 기준)
  const maxSpend = Math.max(1, ...data.map((d) => d.spend));
  const spendTop = 0;
  const spendBase = PANEL_HEIGHT;
  const spendY = (v: number) => spendBase - (v / maxSpend) * (PANEL_HEIGHT - 8);

  // 패널 2: 순혜택 선 (음수 허용, 0 기준선)
  const benefitTop = PANEL_HEIGHT + GAP;
  const maxBenefit = Math.max(0, ...data.map((d) => d.benefit));
  const minBenefit = Math.min(0, ...data.map((d) => d.benefit));
  const benefitRange = Math.max(1, maxBenefit - minBenefit);
  const benefitY = (v: number) => benefitTop + 6 + ((maxBenefit - v) / benefitRange) * (PANEL_HEIGHT - 12);
  const zeroY = benefitY(0);

  const axisY = benefitTop + PANEL_HEIGHT + 6;
  const height = axisY + AXIS_HEIGHT;
  const linePath = data.map((d, i) => `${i === 0 ? "M" : "L"}${centerX(i)},${benefitY(d.benefit)}`).join(" ");

  const last = data[data.length - 1];
  const active = activeIndex !== null ? data[activeIndex] : null;
  const summary = `월별 지출과 예상 순혜택 추이: ${fullMonthLabel(data[0].month)}부터 ${fullMonthLabel(last.month)}까지 ${data.length}개월, 최근 지출 ${formatWon(last.spend)}, 최근 예상 순혜택 ${formatWon(last.benefit)}`;

  return (
    <figure className={`relative ${className}`} data-testid="monthly-trend-chart">
      <div className="mb-1 flex items-baseline justify-between text-[13px]">
        <span className="font-semibold text-ink">월 지출</span>
        <span className="num text-ink-subtle">최대 {formatWon(maxSpend)}</span>
      </div>

      {/* 호버는 마우스 보조 수단: 같은 데이터를 아래 sr-only 표로 제공 */}
      {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div className="relative" ref={containerRef} onMouseLeave={() => setActiveIndex(null)}>
        <svg
          width={WIDTH}
          height={height}
          viewBox={`0 0 ${WIDTH} ${height}`}
          className="block max-w-full overflow-visible"
          role="img"
          aria-label={summary}
        >
          {/* 패널 1 기준선 */}
          <line x1={PAD_LEFT} x2={WIDTH - PAD_RIGHT} y1={spendBase} y2={spendBase} className="stroke-line" strokeWidth={1} />
          {data.map((d, i) => {
            const y = spendY(d.spend);
            const h = Math.max(0, spendBase - y);
            const x = centerX(i) - barWidth / 2;
            const r = Math.min(4, h, barWidth / 2);
            // 위쪽만 둥근 막대 (기준선에 붙은 쪽은 각지게)
            const path =
              h > 0
                ? `M${x},${spendBase} V${y + r} Q${x},${y} ${x + r},${y} H${x + barWidth - r} Q${x + barWidth},${y} ${x + barWidth},${y + r} V${spendBase} Z`
                : "";
            return (
              <path
                key={`bar-${d.month}`}
                d={path}
                className={`fill-neutral-500 transition-opacity dark:fill-neutral-400 ${
                  activeIndex !== null && activeIndex !== i ? "opacity-40" : ""
                }`}
              />
            );
          })}

          {/* 패널 2 제목은 HTML로, 여기서는 0 기준선 */}
          <line
            x1={PAD_LEFT}
            x2={WIDTH - PAD_RIGHT}
            y1={zeroY}
            y2={zeroY}
            className="stroke-line-strong"
            strokeWidth={1}
            strokeDasharray={minBenefit < 0 ? "3 3" : undefined}
          />
          <path d={linePath} fill="none" className="stroke-gain" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {data.map((d, i) => (
            <circle
              key={`dot-${d.month}`}
              cx={centerX(i)}
              cy={benefitY(d.benefit)}
              r={activeIndex === i ? 5 : 4}
              className="fill-gain stroke-surface"
              strokeWidth={2}
            />
          ))}
          {/* 마지막 값만 직접 표기 */}
          <text
            x={centerX(data.length - 1)}
            y={benefitY(last.benefit) - 10}
            textAnchor="middle"
            className="num fill-ink text-[12px] font-semibold"
          >
            {shortWon(last.benefit)}
          </text>

          {/* x축 월 라벨 */}
          {data.map((d, i) => (
            <text
              key={`x-${d.month}`}
              x={centerX(i)}
              y={axisY + 14}
              textAnchor="middle"
              className={`text-[12px] ${activeIndex === i ? "fill-ink font-semibold" : "fill-ink-subtle"}`}
            >
              {monthLabel(d.month)}
            </text>
          ))}

          {/* 호버 영역: 막대보다 넓은 세로 띠 */}
          {data.map((d, i) => (
            <rect
              key={`hit-${d.month}`}
              x={PAD_LEFT + step * i}
              y={spendTop}
              width={step}
              height={axisY}
              fill="transparent"
              onMouseEnter={() => setActiveIndex(i)}
              onClick={() => setActiveIndex(i === activeIndex ? null : i)}
              data-testid={`trend-hit-${d.month}`}
            />
          ))}
          {activeIndex !== null && (
            <line
              x1={centerX(activeIndex)}
              x2={centerX(activeIndex)}
              y1={spendTop}
              y2={axisY}
              className="pointer-events-none stroke-line-strong"
              strokeWidth={1}
            />
          )}
        </svg>

        <div
          className="pointer-events-none absolute left-0 flex w-full items-baseline justify-between text-[13px]"
          style={{ top: `${(benefitTop / height) * 100}%`, transform: "translateY(-100%)" }}
        >
          <span className="font-semibold text-ink">1위 카드 예상 월 순혜택</span>
        </div>

        {active && activeIndex !== null && (
          <div
            role="status"
            data-testid="trend-tooltip"
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg border border-line-strong bg-surface px-3 py-2 text-[13px] shadow-[0_6px_18px_rgb(0_0_0/0.12)]"
            style={{ left: `${Math.min(85, Math.max(15, (centerX(activeIndex) / WIDTH) * 100))}%` }}
          >
            <p className="font-semibold text-ink">{fullMonthLabel(active.month)}</p>
            <p className="num text-ink-muted">지출 {formatWon(active.spend)}</p>
            <p className="num text-ink-muted">예상 순혜택 {formatWon(active.benefit)}</p>
          </div>
        )}
      </div>

      <table className="sr-only" aria-label="월별 지출 및 예상 순혜택 표">
        <thead>
          <tr>
            <th scope="col">월</th>
            <th scope="col">지출</th>
            <th scope="col">예상 월 순혜택</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={`${chartId}-${d.month}`}>
              <th scope="row">{fullMonthLabel(d.month)}</th>
              <td>{formatWon(d.spend)}</td>
              <td>{formatWon(d.benefit)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
