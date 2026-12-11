/** 테마(라이트/다크/시스템) 상태 Context 정의와 이를 읽는 훅. Provider 컴포넌트는 ThemeContext.tsx에 있습니다. */
import { createContext, useContext } from "react";

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export interface ThemeContextType {
  theme: ThemeMode;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: ThemeMode) => void;
}

const fallbackThemeContext: ThemeContextType = {
  theme: "system",
  resolvedTheme: "light",
  setTheme: () => {},
};

export const ThemeContext = createContext<ThemeContextType>(fallbackThemeContext);

export function useTheme(): ThemeContextType {
  return useContext(ThemeContext);
}
