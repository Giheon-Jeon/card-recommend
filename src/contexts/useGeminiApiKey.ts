/** Gemini API Key Context 정의와 이를 읽는 훅. Provider 컴포넌트는 GeminiApiKeyContext.tsx에 있습니다. */
import { createContext, useContext } from "react";

export type StorageType = "session" | "local";

export interface GeminiApiKeyContextType {
  apiKey: string;
  storageType: StorageType;
  saveApiKey: (key: string, type?: StorageType) => void;
  removeApiKey: () => void;
}

export const STORAGE_KEY = "gemini_api_key";

export const GeminiApiKeyContext = createContext<GeminiApiKeyContextType>({
  apiKey: "",
  storageType: "session",
  saveApiKey: () => {},
  removeApiKey: () => {},
});

export function useGeminiApiKey(): GeminiApiKeyContextType {
  return useContext(GeminiApiKeyContext);
}
