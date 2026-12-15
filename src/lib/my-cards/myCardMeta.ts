/**
 * 내 카드 메타데이터(발급월, 연회비 청구월, 유효기간)의 검증·정규화와 저장 형식 마이그레이션.
 */

export interface MyCardMeta {
  /** 카드 발급월 (YYYY-MM 형식, 예: "2024-05") */
  issuedMonth?: string;
  /** 연회비 청구월 (1 ~ 12) */
  annualFeeMonth?: number;
  /** 카드 유효기간 (MM/YY 형식, 예: "05/29") */
  expiryDate?: string;
}

export interface MyCardItem extends MyCardMeta {
  /** 카탈로그 카드 고유 ID */
  sourceId: number;
}

/**
 * 발급월(YYYY-MM) 문자열을 검증하고 정규화합니다.
 */
export function normalizeIssuedMonth(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;

  const match = trimmed.match(/^(\d{4})[-./](0?[1-9]|1[0-2])$/);
  if (!match) return undefined;

  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  if (year < 1990 || year > 2100) return undefined;

  return `${year}-${String(month).padStart(2, "0")}`;
}

/**
 * 연회비 청구월(1~12)을 검증하고 정규화합니다.
 */
export function normalizeAnnualFeeMonth(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const num = typeof value === "number" ? value : parseInt(String(value).trim(), 10);
  if (!Number.isInteger(num) || num < 1 || num > 12) return undefined;
  return num;
}

/**
 * 카드 유효기간을 MM/YY 형식으로 검증하고 정규화합니다.
 * 지원 입력: "MM/YY", "M/YY", "YYYY-MM", "MMYY"
 */
export function normalizeExpiryDate(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;

  // 1. MM/YY 또는 M/YY 또는 MM-YY
  const mmyyMatch = trimmed.match(/^(0?[1-9]|1[0-2])\s*[/.-]\s*(\d{2})$/);
  if (mmyyMatch) {
    const month = String(parseInt(mmyyMatch[1], 10)).padStart(2, "0");
    const year = mmyyMatch[2];
    return `${month}/${year}`;
  }

  // 2. YYYY-MM 또는 YYYY/MM
  const yyyymmMatch = trimmed.match(/^(\d{4})\s*[/.-]\s*(0?[1-9]|1[0-2])$/);
  if (yyyymmMatch) {
    const year = yyyymmMatch[1].slice(-2);
    const month = String(parseInt(yyyymmMatch[2], 10)).padStart(2, "0");
    return `${month}/${year}`;
  }

  // 3. MMYY 4자리 숫자
  const compactMatch = trimmed.match(/^(0[1-9]|1[0-2])(\d{2})$/);
  if (compactMatch) {
    return `${compactMatch[1]}/${compactMatch[2]}`;
  }

  return undefined;
}

/** 카드에 저장할 만한 메타(발급월·연회비 청구월·유효기간)가 하나라도 있는지 */
export function hasAnyMeta(meta: MyCardMeta): boolean {
  return meta.issuedMonth !== undefined || meta.annualFeeMonth !== undefined || meta.expiryDate !== undefined;
}

/**
 * 카드 메타데이터 객체를 정제합니다.
 */
export function sanitizeCardMeta(meta?: Partial<MyCardMeta> | null): MyCardMeta {
  if (!meta || typeof meta !== "object") return {};

  const issuedMonth = normalizeIssuedMonth(meta.issuedMonth);
  const annualFeeMonth = normalizeAnnualFeeMonth(meta.annualFeeMonth);
  const expiryDate = normalizeExpiryDate(meta.expiryDate);

  const sanitized: MyCardMeta = {};
  if (issuedMonth !== undefined) sanitized.issuedMonth = issuedMonth;
  if (annualFeeMonth !== undefined) sanitized.annualFeeMonth = annualFeeMonth;
  if (expiryDate !== undefined) sanitized.expiryDate = expiryDate;
  return sanitized;
}

/**
 * 레거시 number[] 또는 확장된 MyCardItem[] / 백업 데이터를 MyCardItem[] 배열로 안전하게 마이그레이션합니다.
 */
export function migrateMyCardsData(
  raw: unknown,
  rawMetaMap?: unknown,
): MyCardItem[] {
  const itemMap = new Map<number, MyCardItem>();

  // 보조 메타데이터 맵 파싱
  const externalMeta = new Map<number, MyCardMeta>();
  if (rawMetaMap && typeof rawMetaMap === "object" && !Array.isArray(rawMetaMap)) {
    for (const [key, val] of Object.entries(rawMetaMap as Record<string, unknown>)) {
      const id = parseInt(key, 10);
      if (Number.isInteger(id) && id > 0 && val && typeof val === "object") {
        externalMeta.set(id, sanitizeCardMeta(val as Partial<MyCardMeta>));
      }
    }
  }

  const processEntry = (entry: unknown) => {
    if (typeof entry === "number" && Number.isInteger(entry) && entry > 0) {
      const existing = itemMap.get(entry);
      const ext = externalMeta.get(entry);
      itemMap.set(entry, {
        sourceId: entry,
        ...ext,
        ...existing,
      });
    } else if (entry && typeof entry === "object" && "sourceId" in entry) {
      const obj = entry as Record<string, unknown>;
      const id = obj.sourceId;
      if (typeof id === "number" && Number.isInteger(id) && id > 0) {
        const ext = externalMeta.get(id);
        const inlineMeta = sanitizeCardMeta({
          issuedMonth: obj.issuedMonth as string | undefined,
          annualFeeMonth: obj.annualFeeMonth as number | undefined,
          expiryDate: obj.expiryDate as string | undefined,
        });
        const existing = itemMap.get(id);
        itemMap.set(id, {
          sourceId: id,
          ...ext,
          ...existing,
          ...inlineMeta,
        });
      }
    }
  };

  if (Array.isArray(raw)) {
    raw.forEach(processEntry);
  } else if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.cardIds)) {
      obj.cardIds.forEach(processEntry);
    }
    if (Array.isArray(obj.items)) {
      obj.items.forEach(processEntry);
    }
  }

  return Array.from(itemMap.values());
}
