import { formatWon } from "@/lib/format";

interface SignedWonProps {
  value: number;
  className?: string;
  /** 0원일 때 글자색 */
  zeroClassName?: string;
  "data-testid"?: string;
}

/** 이득은 +초록, 손해는 빨강으로 보여 주는 금액 */
export function SignedWon({ value, className = "", zeroClassName = "text-ink", ...rest }: SignedWonProps) {
  const tone = value > 0 ? "text-gain" : value < 0 ? "text-cost" : zeroClassName;
  return (
    <span className={`num ${tone} ${className}`} {...rest}>
      {value > 0 ? "+" : ""}
      {formatWon(value)}
    </span>
  );
}
