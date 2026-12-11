import type { ReactNode } from "react";
import { FileSpreadsheet, FileText, Upload } from "lucide-react";
import type { DemoScenario } from "@/features/simulator/importer/demoScenarios";
import { DEMO_SCENARIOS } from "@/features/simulator/importer/demoScenarios";

const BUTTON_BASE = "group flex flex-col items-center rounded-xl border p-4 transition-all duration-250 text-center";
const BUTTON_NEUTRAL = "border-line bg-sunken/50 hover:bg-accent-soft/20";
const PREVIEW_FRAME = "mb-2.5 flex h-20 w-16 items-center justify-center rounded-md bg-surface shadow-sm";
const RECEIPT_FRAME =
  "relative mb-2.5 h-20 w-16 overflow-hidden rounded-md border border-line-strong bg-surface shadow-sm transition-transform duration-200 group-hover:scale-105";

/** 시나리오별 버튼 모양: 버튼 강조색과 미리보기 그림 */
const SCENARIO_LOOK: Record<DemoScenario["id"], { button: string; preview: ReactNode; titleClass?: string; subtitleClass?: string }> = {
  batch: {
    button: "justify-center border-line-strong bg-accent-soft/40 hover:border-indigo-400 hover:bg-accent-soft/70",
    preview: (
      <div className={`${PREVIEW_FRAME} border border-dashed border-indigo-300 text-accent-ink group-hover:scale-105 transition-transform`}>
        <div className="flex -space-x-2">
          <Upload className="h-5 w-5 text-accent-ink" />
          <Upload className="h-5 w-5 text-indigo-400" />
        </div>
      </div>
    ),
    titleClass: "text-indigo-900",
    subtitleClass: "text-accent-ink font-medium",
  },
  csv: {
    button: `justify-center ${BUTTON_NEUTRAL} hover:border-emerald-300`,
    preview: (
      <div className={`${PREVIEW_FRAME} border border-dashed border-emerald-300 text-gain group-hover:scale-105 transition-transform`}>
        <FileSpreadsheet className="h-7 w-7" />
      </div>
    ),
  },
  cafe: {
    button: `${BUTTON_NEUTRAL} hover:border-indigo-300`,
    preview: (
      <div className={RECEIPT_FRAME}>
        <img src="/demo/cafe-receipt.jpg" alt="Cafe Receipt" className="h-full w-full object-cover" />
      </div>
    ),
  },
  convenience: {
    button: `${BUTTON_NEUTRAL} hover:border-indigo-300`,
    preview: (
      <div className={RECEIPT_FRAME}>
        <img src="/demo/convenience-receipt.jpg" alt="Convenience Receipt" className="h-full w-full object-cover" />
      </div>
    ),
  },
  text: {
    button: `justify-center ${BUTTON_NEUTRAL} hover:border-indigo-300`,
    preview: (
      <div className={`${PREVIEW_FRAME} border border-dashed border-line-strong text-accent-ink group-hover:text-accent-ink`}>
        <FileText className="h-7 w-7" />
      </div>
    ),
  },
};

interface DemoTabProps {
  onRun: (scenario: DemoScenario) => void;
}

/** 체험용 데모 탭: 준비된 예시 데이터로 분석 결과를 바로 확인합니다. */
export function DemoTab({ onRun }: DemoTabProps) {
  return (
    <div className="space-y-4">
      <p className="text-xs text-ink-subtle">
        API Key 없이도 이미 생성된 고화질 모의 영수증, 결제 내역 텍스트, 카드사 CSV 명세서 데이터를 분석해 볼 수 있습니다. 클릭하면 즉각 분석 시뮬레이션이 진행됩니다.
      </p>
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
        {DEMO_SCENARIOS.map((scenario) => {
          const look = SCENARIO_LOOK[scenario.id];
          return (
            <button key={scenario.id} onClick={() => onRun(scenario)} className={`${BUTTON_BASE} ${look.button}`}>
              {look.preview}
              <span className={`text-xs font-bold ${look.titleClass ?? "text-ink-muted"}`}>{scenario.title}</span>
              <span className={`mt-1 text-[10px] ${look.subtitleClass ?? "text-ink-subtle"}`}>{scenario.subtitle}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
