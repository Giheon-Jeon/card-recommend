import { useId, useState, type ReactNode } from "react";

interface FileDropZoneProps {
  /** 스크린리더용 버튼 이름 */
  ariaLabel: string;
  icon: ReactNode;
  title: ReactNode;
  hint: string;
  /** 클릭하면 숨겨 둔 file input을 엽니다. */
  onClick: () => void;
  onFiles: (files: File[]) => void;
}

/** 파일을 끌어다 놓거나 클릭해서 고르는 점선 영역 */
export function FileDropZone({ ariaLabel, icon, title, hint, onClick, onFiles }: FileDropZoneProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const hintId = useId();

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-describedby={hintId}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        if (e.dataTransfer.files.length > 0) onFiles(Array.from(e.dataTransfer.files));
      }}
      onClick={onClick}
      className={`flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center cursor-pointer transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
        isDragOver
          ? "border-indigo-500 bg-accent-soft/20 scale-[0.98]"
          : "border-line-strong hover:border-indigo-400 hover:bg-sunken/50"
      }`}
    >
      {icon}
      <p className="text-xs font-bold text-ink-muted">{title}</p>
      <p id={hintId} className="mt-1 text-[10px] text-ink-subtle">
        {hint}
      </p>
    </button>
  );
}
