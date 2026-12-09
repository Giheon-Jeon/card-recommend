import { useRef } from "react";
import {
  SHORTCUT_CATEGORIES,
  SHORTCUT_DEFINITIONS,
  type ShortcutCategory,
} from "@/hooks/useGlobalShortcuts";
import { useModalBehavior } from "@/hooks/useModalBehavior";

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const CATEGORY_ORDER: ShortcutCategory[] = ["navigation", "action", "general"];

export function KeyboardShortcutsModal({
  isOpen,
  onClose,
}: KeyboardShortcutsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useModalBehavior(dialogRef, isOpen, onClose);

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      open
      aria-modal="true"
      aria-labelledby="keyboard-shortcuts-modal-title"
      data-testid="keyboard-shortcuts-modal"
      className="fixed inset-0 z-50 m-0 flex h-full w-full max-h-none max-w-none items-center justify-center border-none bg-transparent p-4 animate-[fadeIn_0.15s_ease-out]"
    >
      <button
        type="button"
        aria-label="단축키 안내 모달 배경 닫기"
        aria-hidden="true"
        tabIndex={-1}
        onClick={onClose}
        className="fixed inset-0 h-full w-full bg-slate-900/50 backdrop-blur-sm -z-10 cursor-default border-none"
      />

      <div className="relative z-10 flex w-full max-w-lg max-h-[90vh] flex-col gap-5 overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-2xl animate-[popIn_0.18s_ease-out]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-sm font-bold text-accent-ink">
                ⌨️
              </span>
              <h2
                id="keyboard-shortcuts-modal-title"
                className="text-lg font-bold text-ink"
              >
                키보드 단축키 안내
              </h2>
            </div>
            <p className="mt-1 text-xs text-ink-subtle">
              마우스 없이 키보드만으로 탭 전환, 검색, 카드 비교를 빠르게 실행할 수 있습니다.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="단축키 안내 닫기"
            data-testid="close-shortcuts-modal-btn"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sunken text-ink-subtle transition hover:bg-line hover:text-ink"
          >
            ✕
          </button>
        </div>

        <div className="flex flex-col gap-4">
          {CATEGORY_ORDER.map((category) => {
            const items = SHORTCUT_DEFINITIONS.filter((item) => item.category === category);
            return (
              <section key={category} aria-label={SHORTCUT_CATEGORIES[category]} className="flex flex-col gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-accent-ink">
                  {SHORTCUT_CATEGORIES[category]}
                </h3>
                <div className="divide-y divide-line rounded-xl border border-line/80 bg-sunken/70">
                  {items.map((shortcut) => (
                    <div
                      key={shortcut.id}
                      data-testid={`shortcut-item-${shortcut.id}`}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold text-ink">
                          {shortcut.label}
                        </span>
                        <span className="text-[11px] text-ink-subtle">
                          {shortcut.description}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {shortcut.keys.map((keyLabel) => (
                          <kbd
                            key={keyLabel}
                            className="inline-flex min-w-[26px] items-center justify-center rounded-md border border-line-strong bg-surface px-2 py-1 font-mono text-xs font-bold text-ink-muted shadow-xs"
                          >
                            {keyLabel}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl bg-accent-soft/70 px-3.5 py-2.5 text-[11px] text-indigo-900 dark:text-indigo-200 border border-line">
          <span>
            💡 검색창이나 금액 입력란(input, textarea)에 포커스된 상태에서는 오타 방지를 위해 단축키가 일시 비활성화됩니다.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
          >
            확인
          </button>
        </div>
      </div>
    </dialog>
  );
}
