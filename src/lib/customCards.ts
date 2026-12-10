import { useCallback, useEffect, useState } from "react";
import type { Benefit, BenefitType, Card, CardType, PerformanceTier } from "@/types/card";

/**
 * [Issue #142] 카탈로그에 없는 카드나 전월실적 구간을 정확히 아는 카드를
 * 사용자가 직접 등록·편집하는 커스텀 카드 저장소 (브라우저 LocalStorage).
 */

export const CUSTOM_CARDS_STORAGE_KEY = "card-recommend:custom-cards";
export const CUSTOM_CARD_ID_PREFIX = "custom-";

export const CUSTOM_CARD_LIMITS = {
  maxCards: 30,
  nameMaxLength: 60,
  issuerMaxLength: 40,
  maxAnnualFee: 10_000_000,
  maxTiers: 5,
  maxBenefitsPerTier: 20,
  maxMinSpend: 10_000_000,
  maxCap: 10_000_000,
} as const;

const BENEFIT_TYPES: BenefitType[] = ["discount", "point", "cashback"];
const CARD_TYPES: CardType[] = ["credit", "check"];

export interface CustomCard extends Card {
  isCustom: true;
  updatedAt: string;
}

/** 폼에서 넘어오는 입력 (id·isCustom·updatedAt 제외) */
export type CustomCardInput = Pick<Card, "name" | "issuer" | "cardType" | "annualFee" | "tiers"> & {
  excludedCategories?: string[];
};

export type CustomCardValidation =
  | { ok: true; value: CustomCardInput }
  | { ok: false; errors: string[] };

export function isCustomCardId(id: string): boolean {
  return id.startsWith(CUSTOM_CARD_ID_PREFIX);
}

function createCustomCardId(): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${CUSTOM_CARD_ID_PREFIX}${Date.now().toString(36)}-${random}`;
}

const isFiniteInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/**
 * 커스텀 카드 입력을 검증하고 정규화합니다.
 * @param categoryIds 허용되는 혜택 카테고리 ID 목록
 */
export function validateCustomCardInput(raw: unknown, categoryIds: readonly string[]): CustomCardValidation {
  const errors: string[] = [];
  if (!raw || typeof raw !== "object") {
    return { ok: false, errors: ["카드 정보가 올바르지 않습니다."] };
  }
  const input = raw as Record<string, unknown>;
  const allowed = new Set(categoryIds);

  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name) errors.push("카드 이름을 입력해 주세요.");
  else if (name.length > CUSTOM_CARD_LIMITS.nameMaxLength)
    errors.push(`카드 이름은 ${CUSTOM_CARD_LIMITS.nameMaxLength}자 이내로 입력해 주세요.`);

  const issuer = typeof input.issuer === "string" ? input.issuer.trim() : "";
  if (issuer.length > CUSTOM_CARD_LIMITS.issuerMaxLength)
    errors.push(`카드사는 ${CUSTOM_CARD_LIMITS.issuerMaxLength}자 이내로 입력해 주세요.`);

  const cardType = CARD_TYPES.includes(input.cardType as CardType) ? (input.cardType as CardType) : null;
  if (!cardType) errors.push("카드 유형(신용/체크)을 선택해 주세요.");

  if (!isFiniteInt(input.annualFee, 0, CUSTOM_CARD_LIMITS.maxAnnualFee))
    errors.push("연회비는 0원 이상의 정수로 입력해 주세요.");

  const tiers: PerformanceTier[] = [];
  if (!Array.isArray(input.tiers) || input.tiers.length === 0) {
    errors.push("전월실적 구간을 1개 이상 입력해 주세요.");
  } else if (input.tiers.length > CUSTOM_CARD_LIMITS.maxTiers) {
    errors.push(`전월실적 구간은 최대 ${CUSTOM_CARD_LIMITS.maxTiers}개까지 등록할 수 있습니다.`);
  } else {
    input.tiers.forEach((rawTier, tierIdx) => {
      const tier = (rawTier ?? {}) as Record<string, unknown>;
      const label = `${tierIdx + 1}구간`;
      if (!isFiniteInt(tier.minSpend, 0, CUSTOM_CARD_LIMITS.maxMinSpend)) {
        errors.push(`${label}: 전월실적 금액은 0원 이상의 정수로 입력해 주세요.`);
        return;
      }
      const rawBenefits = Array.isArray(tier.benefits) ? tier.benefits : [];
      if (rawBenefits.length === 0) {
        errors.push(`${label}: 혜택을 1개 이상 입력해 주세요.`);
        return;
      }
      if (rawBenefits.length > CUSTOM_CARD_LIMITS.maxBenefitsPerTier) {
        errors.push(`${label}: 혜택은 최대 ${CUSTOM_CARD_LIMITS.maxBenefitsPerTier}개까지 입력할 수 있습니다.`);
        return;
      }
      const benefits: Benefit[] = [];
      const seen = new Set<string>();
      rawBenefits.forEach((rawBenefit, bIdx) => {
        const b = (rawBenefit ?? {}) as Record<string, unknown>;
        const bLabel = `${label} 혜택 ${bIdx + 1}`;
        if (typeof b.category !== "string" || !allowed.has(b.category)) {
          errors.push(`${bLabel}: 카테고리를 선택해 주세요.`);
          return;
        }
        if (seen.has(b.category)) {
          errors.push(`${bLabel}: 같은 구간에 같은 카테고리가 중복되었습니다.`);
          return;
        }
        seen.add(b.category);
        const type = BENEFIT_TYPES.includes(b.type as BenefitType) ? (b.type as BenefitType) : "discount";
        if (typeof b.rate !== "number" || !Number.isFinite(b.rate) || b.rate <= 0 || b.rate > 1) {
          errors.push(`${bLabel}: 할인·적립률은 0% 초과 100% 이하로 입력해 주세요.`);
          return;
        }
        let capPerMonth: number | undefined;
        if (b.capPerMonth !== undefined && b.capPerMonth !== null) {
          if (!isFiniteInt(b.capPerMonth, 0, CUSTOM_CARD_LIMITS.maxCap)) {
            errors.push(`${bLabel}: 월 한도는 0원 이상의 정수로 입력해 주세요.`);
            return;
          }
          capPerMonth = b.capPerMonth;
        }
        benefits.push({
          category: b.category,
          type,
          rate: Math.round(b.rate * 10000) / 10000,
          ...(capPerMonth !== undefined ? { capPerMonth } : {}),
        });
      });
      tiers.push({ minSpend: tier.minSpend, benefits });
    });

    const minSpends = tiers.map((t) => t.minSpend);
    if (new Set(minSpends).size !== minSpends.length) {
      errors.push("전월실적 구간 금액이 중복되었습니다.");
    }
  }

  if (errors.length > 0) return { ok: false, errors };

  const excludedCategories = Array.isArray(input.excludedCategories)
    ? input.excludedCategories.filter((c): c is string => typeof c === "string" && allowed.has(c))
    : [];

  return {
    ok: true,
    value: {
      name,
      issuer: issuer || "직접 등록",
      cardType: cardType!,
      annualFee: input.annualFee as number,
      tiers: [...tiers].sort((a, b) => a.minSpend - b.minSpend),
      ...(excludedCategories.length > 0 ? { excludedCategories } : {}),
    },
  };
}

function toCustomCard(id: string, value: CustomCardInput, updatedAt = new Date().toISOString()): CustomCard {
  return { id, ...value, isCustom: true, updatedAt };
}

/** 저장소나 백업 파일의 원시 데이터를 검증된 커스텀 카드 배열로 변환합니다. 잘못된 항목은 버립니다. */
export function sanitizeCustomCards(raw: unknown, categoryIds: readonly string[]): CustomCard[] {
  if (!Array.isArray(raw)) return [];
  const result: CustomCard[] = [];
  const ids = new Set<string>();
  for (const item of raw.slice(0, CUSTOM_CARD_LIMITS.maxCards)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === "string" && /^custom-[a-z0-9-]{1,40}$/.test(obj.id) ? obj.id : null;
    if (!id || ids.has(id)) continue;
    const validation = validateCustomCardInput(obj, categoryIds);
    if (!validation.ok) continue;
    const updatedAt = typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString();
    result.push(toCustomCard(id, validation.value, updatedAt));
    ids.add(id);
  }
  return result;
}

export function readStoredCustomCards(categoryIds: readonly string[]): CustomCard[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CARDS_STORAGE_KEY);
    return raw ? sanitizeCustomCards(JSON.parse(raw), categoryIds) : [];
  } catch {
    return [];
  }
}

function writeStoredCustomCards(cards: CustomCard[]): boolean {
  try {
    if (cards.length === 0) localStorage.removeItem(CUSTOM_CARDS_STORAGE_KEY);
    else localStorage.setItem(CUSTOM_CARDS_STORAGE_KEY, JSON.stringify(cards));
    return true;
  } catch (error) {
    console.warn("커스텀 카드를 저장하지 못했습니다:", error);
    return false;
  }
}

export type CustomCardMutation = { ok: true; card: CustomCard } | { ok: false; errors: string[] };

/** 커스텀 카드 목록 상태 + LocalStorage 동기화 훅 */
export function useCustomCards(categoryIds: readonly string[]) {
  const [cards, setCards] = useState<CustomCard[]>(() => readStoredCustomCards(categoryIds));

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === CUSTOM_CARDS_STORAGE_KEY) setCards(readStoredCustomCards(categoryIds));
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [categoryIds]);

  const commit = useCallback((next: CustomCard[]) => {
    writeStoredCustomCards(next);
    setCards(next);
  }, []);

  const addCard = useCallback(
    (input: unknown): CustomCardMutation => {
      if (cards.length >= CUSTOM_CARD_LIMITS.maxCards) {
        return { ok: false, errors: [`직접 등록한 카드는 최대 ${CUSTOM_CARD_LIMITS.maxCards}장까지 저장할 수 있습니다.`] };
      }
      const validation = validateCustomCardInput(input, categoryIds);
      if (!validation.ok) return validation;
      const card = toCustomCard(createCustomCardId(), validation.value);
      commit([...cards, card]);
      return { ok: true, card };
    },
    [cards, categoryIds, commit],
  );

  const updateCard = useCallback(
    (id: string, input: unknown): CustomCardMutation => {
      if (!cards.some((c) => c.id === id)) return { ok: false, errors: ["수정할 카드를 찾을 수 없습니다."] };
      const validation = validateCustomCardInput(input, categoryIds);
      if (!validation.ok) return validation;
      const card = toCustomCard(id, validation.value);
      commit(cards.map((c) => (c.id === id ? card : c)));
      return { ok: true, card };
    },
    [cards, categoryIds, commit],
  );

  const removeCard = useCallback(
    (id: string) => {
      commit(cards.filter((c) => c.id !== id));
    },
    [cards, commit],
  );

  /** 백업 복원: merge는 같은 id를 덮어쓰고 새 카드를 추가, overwrite는 전체 교체 */
  const importCards = useCallback(
    (incoming: CustomCard[], mode: "merge" | "overwrite" = "merge"): number => {
      if (mode === "overwrite") {
        commit(incoming.slice(0, CUSTOM_CARD_LIMITS.maxCards));
        return incoming.length;
      }
      const byId = new Map(cards.map((c) => [c.id, c]));
      for (const card of incoming) byId.set(card.id, card);
      commit(Array.from(byId.values()).slice(0, CUSTOM_CARD_LIMITS.maxCards));
      return incoming.length;
    },
    [cards, commit],
  );

  return { cards, addCard, updateCard, removeCard, importCards };
}
