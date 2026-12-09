import { Sun, Moon, Monitor } from "lucide-react";
import { useTheme } from "@/hooks/useTheme";
import type { ThemeMode } from "@/contexts/themeContextDef";

interface ThemeOption {
  value: ThemeMode;
  label: string;
  icon: typeof Sun;
}

const THEME_OPTIONS: ThemeOption[] = [
  { value: "light", label: "라이트 모드", icon: Sun },
  { value: "dark", label: "다크 모드", icon: Moon },
  { value: "system", label: "시스템 설정 동기화", icon: Monitor },
];

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();

  return (
    <div
      aria-label="테마 선택"
      className="inline-flex items-center gap-0.5 rounded-lg bg-sunken p-0.5"
    >
      {THEME_OPTIONS.map((option) => {
        const Icon = option.icon;
        const isSelected = theme === option.value;

        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isSelected}
            aria-label={option.label}
            title={option.label}
            onClick={() => setTheme(option.value)}
            className={`relative flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
              isSelected
                ? "bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08)]"
                : "text-ink-subtle hover:text-ink"
            }`}
          >
            <Icon className="h-[15px] w-[15px]" aria-hidden="true" />
            <span className="sr-only">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
