import { AnalyzingLabel } from "@/features/simulator/importer/AnalyzingLabel";

interface TextTabProps {
  value: string;
  onChange: (value: string) => void;
  hasApiKey: boolean;
  isAnalyzing: boolean;
  onAnalyze: () => void;
}

/** 결제 문자·이용 내역 텍스트를 붙여 넣어 분석하는 탭 */
export function TextTab({ value, onChange, hasApiKey, isAnalyzing, onAnalyze }: TextTabProps) {
  return (
    <div className="space-y-4">
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="예시:&#10;[신한체크승인] 전기헌 08/23 14:15 GS25강남역점 4,500원&#10;[현대카드] 전기헌 08/22 19:30 스타벅스 12,000원 일시불&#10;카카오택시 결제금액 16,800원"
        className="h-32 w-full rounded-xl border border-line p-3 text-xs leading-relaxed focus:border-indigo-500 focus:outline-none"
      />
      <div className="flex justify-between items-center">
        <span className="text-[11px] text-ink-subtle">
          {hasApiKey
            ? "✨ Gemini AI 분석기가 텍스트를 문맥 분석합니다."
            : "💡 API Key 미등록 시, 기본 키워드 매칭 규칙으로 간단 파싱합니다."}
        </span>
        <button
          onClick={onAnalyze}
          disabled={isAnalyzing}
          className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 transition-colors disabled:bg-indigo-400"
        >
          <AnalyzingLabel isAnalyzing={isAnalyzing} busyText="분석 중..." idleText="분석 실행" />
        </button>
      </div>
    </div>
  );
}
