import { useRef } from "react";
import type { ImportMode } from "@/types/importer";
import { useModalBehavior } from "@/hooks/useModalBehavior";

const MODE_OPTIONS: { mode: ImportMode; label: string; title: string; titleClass: string; description: string }[] = [
  {
    mode: "merge",
    label: "기존 목록에 병합",
    title: "기존 목록에 병합 (권장)",
    titleClass: "text-ink",
    description: "현재 담아둔 카드를 유지하고 새로운 카드만 중복 없이 추가합니다.",
  },
  {
    mode: "overwrite",
    label: "기존 목록 덮어쓰기",
    title: "기존 목록 덮어쓰기",
    titleClass: "text-cost",
    description: "현재 담아둔 모든 카드를 삭제하고 백업 파일의 카드로 완전히 대체합니다.",
  },
];

interface ImportBackupDialogProps {
  currentCount: number;
  mode: ImportMode;
  onModeChange: (mode: ImportMode) => void;
  onChooseFile: () => void;
  onClose: () => void;
}

/** 백업 JSON을 불러오기 전에 병합/덮어쓰기 방식을 고르는 대화상자 */
export function ImportBackupDialog({ currentCount, mode, onModeChange, onChooseFile, onClose }: ImportBackupDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useModalBehavior(dialogRef, true, onClose);

  return (
    <dialog
      ref={dialogRef}
      open
      aria-modal="true"
      aria-labelledby="import-modal-title"
      className="fixed inset-0 z-50 m-0 flex h-full w-full max-h-none max-w-none items-center justify-center border-none bg-slate-900/50 p-4 backdrop-blur-xs"
    >
      <div className="flex w-full max-w-md flex-col gap-5 rounded-2xl border border-line bg-surface p-6 shadow-xl">
        <div className="flex flex-col gap-1.5">
          <h3 id="import-modal-title" className="text-base font-semibold text-ink">
            내 카드 불러오기 방식 선택
          </h3>
          <p className="text-xs text-ink-subtle">
            백업 JSON 파일을 불러옵니다. 현재 담긴 카드({currentCount}장)에 복원할 방식을 선택해 주세요.
          </p>
        </div>

        <fieldset className="flex flex-col gap-2.5">
          <legend className="sr-only">불러오기 모드 선택</legend>
          {MODE_OPTIONS.map((option) => (
            <label
              key={option.mode}
              htmlFor={`import-mode-${option.mode}`}
              aria-label={option.label}
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                mode === option.mode
                  ? "border-indigo-500 bg-accent-soft/50 dark:border-indigo-600"
                  : "border-line hover:bg-sunken"
              }`}
            >
              <input
                id={`import-mode-${option.mode}`}
                type="radio"
                name="import-mode"
                value={option.mode}
                checked={mode === option.mode}
                onChange={() => onModeChange(option.mode)}
                className="mt-0.5 text-accent-ink focus:ring-indigo-500"
              />
              <div className="flex flex-col">
                <span className={`text-xs font-semibold ${option.titleClass}`}>{option.title}</span>
                <span className="text-[11px] text-ink-subtle">{option.description}</span>
              </div>
            </label>
          ))}
        </fieldset>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-line px-4 py-2 text-xs font-medium text-ink-muted transition hover:bg-sunken"
          >
            취소
          </button>
          <button
            type="button"
            onClick={onChooseFile}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-indigo-700"
          >
            JSON 파일 선택
          </button>
        </div>
      </div>
    </dialog>
  );
}
