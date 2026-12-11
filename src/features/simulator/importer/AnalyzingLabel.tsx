import { ArrowRight, RefreshCw } from "lucide-react";

interface AnalyzingLabelProps {
  isAnalyzing: boolean;
  /** 분석 중일 때 문구 */
  busyText: string;
  /** 대기 중일 때 문구 */
  idleText: string;
  /** 아이콘 크기 클래스 */
  spinnerClassName?: string;
}

/** 분석 버튼 안의 "분석 중..." ↔ "분석 실행 →" 문구 */
export function AnalyzingLabel({ isAnalyzing, busyText, idleText, spinnerClassName = "h-3.5 w-3.5" }: AnalyzingLabelProps) {
  return isAnalyzing ? (
    <>
      <RefreshCw className={`${spinnerClassName} animate-spin`} />
      {busyText}
    </>
  ) : (
    <>
      {idleText}
      <ArrowRight className="h-3.5 w-3.5" />
    </>
  );
}
