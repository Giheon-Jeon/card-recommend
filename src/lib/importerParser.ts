import { GoogleGenerativeAI } from "@google/generative-ai";
import categoriesJson from "@data/categories.json";
import type { ParsedSpendingItem } from "@/types/importer";
import { GEMINI_MODEL } from "@/lib/geminiConfig";
import {
  matchCustomMerchantRule,
  getStoredMerchantRules,
  type CustomMerchantRule,
} from "@/lib/merchantRules";

export type { ParsedSpendingItem };

export const VALID_CATEGORY_IDS: ReadonlySet<string> = new Set(
  (categoriesJson as { id: string }[]).map((c) => c.id)
);

// 한국어 지출 카테고리 매핑 규칙
export const KEYWORD_MAP: { [category: string]: string[] } = {
  cafe: ["스타벅스", "스벅", "투썸", "이디야", "커피", "메가커피", "빽다방", "폴바셋", "할리스", "카페", "디저트", "베이커리", "빵집", "설빙"],
  convenience: ["GS25", "CU", "세븐일레븐", "이마트24", "미니스톱", "편의점"],
  transport: ["택시", "버스", "지하철", "철도", "코레일", "SRT", "KTX", "티머니", "캐시비", "카카오T", "카카오택시", "타다", "대중교통"],
  mobile: ["SKT", "KT", "LGU+", "엘지유플러스", "알뜰폰", "통신요금", "통신비", "휴대폰요금"],
  onlineShopping: ["쿠팡", "네이버쇼핑", "네이버페이", "스마트스토어", "네이버스마트스토어", "G마켓", "지마켓", "11번가", "SSG", "옥션", "마켓컬리", "컬리", "위메프", "티몬", "배송", "택배"],
  mart: ["이마트", "홈플러스", "롯데마트", "농협하나로", "하나로마트", "슈퍼마켓", "슈퍼", "마트", "다이소", "노브랜드"],
  dining: ["식당", "맛집", "푸드", "고기집", "갈비", "삼겹살", "국밥", "찌개", "치킨", "피자", "족발", "보쌈", "스시", "초밥", "반점", "짜장면", "파스타", "배달의민족", "배민", "요기요", "쿠팡이츠", "한식", "양식", "중식", "일식"],
  culture: ["넷플릭스", "유튜브", "premium", "디즈니", "티빙", "웨이브", "CGV", "롯데시네마", "메가박스", "영화관", "멜론", "지니", "티켓", "공연", "연극"],
  gas: ["주유소", "GS칼텍스", "칼텍스", "SK에너지", "엔크린", "에쓰오일", "S-OIL", "오일뱅크", "주유", "충전소"],
};

// 일반어 및 복합 브랜드명 부분 문자열 오탐 방지 예외 패턴
const KEYWORD_FALSE_POSITIVE_PATTERNS: Record<string, RegExp> = {
  마트: /스마트/gi,
  버스: /메타버스|유니버스|옴니버스|캔버스/gi,
  지니: /엔지니어/gi,
  KT: /KT&G/gi,
  쿠팡: /쿠팡이츠/gi,
  이마트: /이마트24/gi,
};

const KEYWORD_REGEX_CACHE = new Map<string, RegExp>();

/**
 * 카테고리 키워드 매칭 헬퍼 함수
 * - 영문 약어 키워드(KT, CU, SSG, KTX, SRT 등)에 영문 단어 경계((?<![A-Za-z])...(?![A-Za-z])) 적용
 * - 일반어에 포함되는 키워드(스마트 -> 마트 오탐 등) 예외 제거 후 매칭
 */
export function matchesCategoryKeyword(text: string, keyword: string): boolean {
  if (!text || !keyword) return false;

  const exclusionPattern = KEYWORD_FALSE_POSITIVE_PATTERNS[keyword];
  const targetText = exclusionPattern ? text.replace(exclusionPattern, " ") : text;

  // 영문/숫자 경계가 필요 없는 순수 한글 키워드는 includes 패스트패스 사용
  if (!/[A-Za-z0-9]/.test(keyword)) {
    return targetText.includes(keyword);
  }

  let regex = KEYWORD_REGEX_CACHE.get(keyword);
  if (!regex) {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const startsWithAlpha = /^[A-Za-z]/.test(keyword);
    const endsWithAlpha = /[A-Za-z]$/.test(keyword);
    const endsWithDigit = /\d$/.test(keyword);

    const prefix = startsWithAlpha ? "(?<![A-Za-z])" : "";
    const suffix = endsWithAlpha ? "(?![A-Za-z])" : endsWithDigit ? "(?!\\d)" : "";

    regex = new RegExp(`${prefix}${escaped}${suffix}`, "i");
    KEYWORD_REGEX_CACHE.set(keyword, regex);
  }

  return regex.test(targetText);
}

const EXCLUDED_AMOUNT_PREFIX_REGEX =
  /(?:누적|총누적|누계|잔액|잔여|한도|가능액)\s*(?:금액|한도)?\s*[:：]?\s*$/;
const APPROVAL_KEYWORD_REGEX = /(?:승인취소|결제취소|취소완료|승인|결제|취소|환불|일시불)/g;
const CUMULATIVE_OR_BALANCE_CLAUSE_REGEX =
  /(?:누적|총누적|누계|잔액|잔여|한도|가능액)\s*(?:금액|한도)?\s*[:：]?\s*[-\u25B2]?\s*(?:\d{1,3}(?:,\d{3})+|\d+)\s*원?/g;

/**
 * 로컬 정규식 & 키워드 휴리스틱 파서
 * SMS 결제 문자, 카카오톡 알림톡, 텍스트 형태의 지출 기록을 한 줄씩 분석합니다.
 * [Issue #85] 사용자 커스텀 가맹점 분류 룰을 1순위로 우선 적용합니다.
 */
export function parseTextLocally(text: string, customRules?: CustomMerchantRule[]): ParsedSpendingItem[] {
  const lines = text.split("\n");
  const results: ParsedSpendingItem[] = [];
  const REFUND_KEYWORD_REGEX = /(?:승인취소|결제취소|취소완료|취소|환불)/i;
  const effectiveRules = customRules !== undefined ? customRules : getStoredMerchantRules();

  for (let line of lines) {
    line = line.trim();
    if (!line) continue;

    // 라인 전체에 취소/환불 관련 키워드가 있는지 확인
    const hasRefundKeyword = REFUND_KEYWORD_REGEX.test(line);

    // 금액 패턴 검색 (예: 12,000원, -5,500원, ▲5500, 45000 등)
    // 부호(-, ▲) 및 뒤에 원이 붙거나 숫자 형태인 경우를 찾습니다.
    const amountRegex = /([-\u25B2]?\s*)(\d{1,3}(?:,\d{3})+|\d+)(\s*원)?/g;
    let match;
    const amounts: {
      value: number;
      hasNegativeSign: boolean;
      hasWonSuffix: boolean;
      index: number;
      text: string;
    }[] = [];

    while ((match = amountRegex.exec(line)) !== null) {
      const signPart = match[1].trim();
      const valStr = match[2].replace(/,/g, "");
      const val = parseInt(valStr, 10);
      const hasWonSuffix = Boolean(match[3] && match[3].includes("원"));

      if (val < 100) continue; // 최소 100원 이상만 금액으로 인정 (날짜/시간 예외 처리)

      // 누적, 잔액, 한도, 잔여 바로 뒤에 오는 금액은 결제금액 후보에서 제외
      const prefixText = line.substring(0, match.index);
      if (EXCLUDED_AMOUNT_PREFIX_REGEX.test(prefixText)) {
        continue;
      }

      // '원' 접미사가 없는 소괄호 안 카드번호(예: (1234))는 금액 후보에서 제외
      const afterIndex = match.index + match[0].length;
      if (!hasWonSuffix && prefixText.endsWith("(") && line[afterIndex] === ")") {
        continue;
      }

      const hasNegativeSign = signPart === "-" || signPart === "▲";
      amounts.push({
        value: val,
        hasNegativeSign,
        hasWonSuffix,
        index: match.index,
        text: match[0],
      });
    }

    if (amounts.length === 0) continue;

    // 1) '원' 접미사가 있는 금액 후보를 우선 선택
    const wonAmounts = amounts.filter((a) => a.hasWonSuffix);
    const candidateAmounts = wonAmounts.length > 0 ? wonAmounts : amounts;

    // 2) 후보가 여럿이면 승인 키워드(승인, 결제, 취소, 환불, 일시불)에 가장 가까운 금액 선택
    let selectedAmountObj = candidateAmounts[candidateAmounts.length - 1];
    if (candidateAmounts.length > 1) {
      const approvalSpans: { start: number; end: number }[] = [];
      let kwMatch;
      APPROVAL_KEYWORD_REGEX.lastIndex = 0;
      while ((kwMatch = APPROVAL_KEYWORD_REGEX.exec(line)) !== null) {
        approvalSpans.push({
          start: kwMatch.index,
          end: kwMatch.index + kwMatch[0].length,
        });
      }

      if (approvalSpans.length > 0) {
        let minDistance = Infinity;
        for (const cand of candidateAmounts) {
          const candStart = cand.index;
          const candEnd = cand.index + cand.text.length;
          const distance = Math.min(
            ...approvalSpans.map((span) => {
              if (candEnd < span.start) return span.start - candEnd;
              if (candStart > span.end) return candStart - span.end;
              return 0;
            })
          );
          if (distance < minDistance) {
            minDistance = distance;
            selectedAmountObj = cand;
          }
        }
      }
    }

    const isRefund = selectedAmountObj.hasNegativeSign || hasRefundKeyword;
    const amount = isRefund ? -Math.abs(selectedAmountObj.value) : selectedAmountObj.value;

    const ignoredKeywords = [
      "결제", "승인", "완료", "일시불", "금액", "이용", "건", "님", "고객님",
      "회원님", "체크", "신용", "원", "타사", "취소", "환불", "승인취소", "결제취소", "취소완료",
      "누적", "총누적", "누계", "잔액", "잔여", "한도", "가능액", "잔여한도", "누적금액",
    ];

    // 상호명(Merchant) 추정
    const beforeText = line.substring(0, selectedAmountObj.index).trim();
    const afterText = line.substring(selectedAmountObj.index + selectedAmountObj.text.length).trim();

    const cleanTokens = (str: string) => {
      const cleaned = str
        .replace(CUMULATIVE_OR_BALANCE_CLAUSE_REGEX, " ") // 누적/잔액/한도 금액 구문 제거
        .replace(/\[[^\]]+\]/g, " ") // 대괄호 제거
        .replace(/\([^)]+\)/g, " ") // 소괄호 제거
        .replace(/\b\d{2}[/-]\d{2}\s+\d{2}:\d{2}\b/g, " ") // MM/DD HH:MM 제거
        .replace(/\b\d{4}[/-]\d{2}[/-]\d{2}\b/g, " ") // YYYY-MM-DD 제거
        .trim();
      return cleaned
        .split(/\s+/)
        .filter(t => t.length > 0 && !ignoredKeywords.includes(t));
    };

    const beforeTokens = beforeText ? cleanTokens(beforeText) : [];
    const afterTokens = afterText ? cleanTokens(afterText) : [];

    let merchant = "기타 가맹점";

    // 1) afterTokens 중 커스텀 룰 또는 KEYWORD_MAP에 직접 매칭되는 브랜드/상호명이 있다면 우선 선택
    const matchedAfter = afterTokens.find(token =>
      matchCustomMerchantRule(token, undefined, effectiveRules) ||
      Object.values(KEYWORD_MAP).some(kws => kws.some(kw => matchesCategoryKeyword(token, kw)))
    );

    // 2) beforeTokens 중 가장 마지막 토큰 우선 (예: "전기헌 스타벅스" -> "스타벅스", "티머니 대중교통" -> "대중교통")
    const candidateBefore = beforeTokens.length > 0 ? beforeTokens[beforeTokens.length - 1] : null;
    const isBeforeCardOrPersonHeader =
      candidateBefore !== null &&
      (candidateBefore.includes("*") || /(?:카드|승인|취소|발신|체크|[가-힣]{2,4}님)$/.test(candidateBefore));

    if (matchedAfter) {
      merchant = matchedAfter;
    } else if (afterTokens.length > 0 && isBeforeCardOrPersonHeader) {
      merchant = afterTokens[0];
    } else if (candidateBefore) {
      merchant = candidateBefore;
    } else if (afterTokens.length > 0) {
      merchant = afterTokens[0];
    }

    // 카테고리 매칭: [Issue #85] 1순위 커스텀 룰 매칭 -> 2순위 기본 KEYWORD_MAP 매칭
    let category = "etc";
    let matched = false;

    const customMatch =
      matchCustomMerchantRule(merchant, undefined, effectiveRules) ||
      matchCustomMerchantRule(line, undefined, effectiveRules);

    if (customMatch) {
      category = customMatch.category;
      matched = true;
    } else {
      for (const [catId, keywords] of Object.entries(KEYWORD_MAP)) {
        for (const keyword of keywords) {
          if (matchesCategoryKeyword(merchant, keyword)) {
            category = catId;
            matched = true;
            break;
          }
        }
        if (matched) break;
      }

      if (!matched) {
        for (const [catId, keywords] of Object.entries(KEYWORD_MAP)) {
          for (const keyword of keywords) {
            if (matchesCategoryKeyword(line, keyword)) {
              category = catId;
              matched = true;
              break;
            }
          }
          if (matched) break;
        }
      }
    }

    results.push({
      merchant,
      amount,
      category,
    });
  }

  return results;
}

/**
 * [Issue #62] 업로드 허용 이미지 파일 크기 및 포맷 보안 검증 정의
 * - 기본 5MB(Issue #62 명세) 및 확장 10MB 상한 지원
 * - Gemini API 권장 포맷(JPG, PNG, WebP, HEIC) 화이트리스트 검증
 */
export const ISSUE_62_MAX_IMAGE_FILE_SIZE = 5 * 1024 * 1024; // 5MB
export const MAX_IMAGE_FILE_SIZE = 10 * 1024 * 1024; // 10MB
export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
] as const;

export const ALLOWED_IMAGE_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".heic",
] as const;

export interface FileValidationResult {
  isValid: boolean;
  error?: string;
}

/**
 * 영수증 이미지 파일 크기 및 포맷 검증
 * - 파일 크기 상한 검증 (기본 10MB, 이슈 명세에 따른 커스텀 크기 지원)
 * - Gemini API 권장 포맷 (JPG, PNG, WebP, HEIC) 화이트리스트 검증
 */
export function validateImageFile(file: File, maxSizeBytes: number = MAX_IMAGE_FILE_SIZE): FileValidationResult {
  if (file.size > maxSizeBytes) {
    const sizeMb = Math.round(maxSizeBytes / (1024 * 1024));
    return {
      isValid: false,
      error: `파일 크기는 최대 ${sizeMb}MB 이하만 업로드 가능합니다.`,
    };
  }

  const fileExt = "." + (file.name.split(".").pop() || "").toLowerCase();
  const isMimeAllowed = ALLOWED_IMAGE_MIME_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number]);
  const isExtAllowed = ALLOWED_IMAGE_EXTENSIONS.includes(fileExt as (typeof ALLOWED_IMAGE_EXTENSIONS)[number]);

  if (!isMimeAllowed && !isExtAllowed) {
    return {
      isValid: false,
      error: "지원하지 않는 이미지 형식입니다. JPG, PNG, WebP, HEIC 파일만 지원합니다.",
    };
  }

  return { isValid: true };
}

/**
 * File 객체를 Base64 및 MIME 타입 정보가 담긴 Part 객체로 변환합니다.
 */
async function fileToGenerativePart(file: File): Promise<{ inlineData: { data: string; mimeType: string } }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64Data = (reader.result as string).split(",")[1];
      resolve({
        inlineData: {
          data: base64Data,
          mimeType: file.type,
        },
      });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Gemini API(GEMINI_MODEL)를 사용해 지출 정보(텍스트 또는 이미지)를 분석합니다.
 */
export async function parseWithGemini(
  apiKey: string,
  text?: string,
  imageFile?: File
): Promise<ParsedSpendingItem[]> {
  if (!apiKey) {
    throw new Error("Gemini API Key가 필요합니다.");
  }

  // GoogleGenerativeAI 초기화
  const genAI = new GoogleGenerativeAI(apiKey);

  const systemInstruction = `
당신은 개인 금융 및 지출 내역 분석 전문가입니다.
사용자가 제공한 텍스트 결제 내역 혹은 영수증/명세서 캡처 이미지 내의 지출 내역을 분석하여, 각 결제 건별로 상호명(merchant), 금액(amount, 숫자형), 카테고리(category)를 추출해 주십시오.

중요 규칙:
- 결제 취소, 승인취소, 환불 건이거나 마이너스 금액(예: -15,000원, ▲5,500원)인 경우 금액(amount)을 반드시 음수(예: -5500)로 반환해야 합니다.

반드시 아래에 명시된 10가지 카테고리 중 가장 적절한 하나로 분류해 주세요:
1. convenience: 편의점 (GS25, CU, 세븐일레븐 등)
2. cafe: 카페/디저트 (커피숍, 제과점, 디저트 가게 등)
3. transport: 대중교통 (버스, 지하철, 택시, 열차 등)
4. mobile: 통신비 (휴대폰 요금, 알뜰폰, 인터넷 요금 등)
5. onlineShopping: 온라인쇼핑 (쿠팡, 네이버쇼핑, G마켓 등)
6. mart: 대형마트/슈퍼 (이마트, 홈플러스, 동네 마트, 다이소 등)
7. dining: 외식 (일반 음식점, 고기집, 배달음식 등)
8. culture: 영화/공연/OTT (넷플릭스, 영화관, 티켓 예매 등)
9. gas: 주유 (주유소, 충전소 등)
10. etc: 그 외 일반가맹점 (병원, 약국, 학원, 미용실 등 위의 카테고리에 명확히 속하지 않는 경우)

반드시 아래 예시와 같은 순수 JSON 배열 형식으로만 응답해야 합니다. 마크다운 기호(\`\`\`json 등)나 추가적인 한국어 설명 없이 순수한 JSON 배열 문자열만 반환해야 합니다:
[
  { "merchant": "스타벅스 강남역점", "amount": 4500, "category": "cafe" },
  { "merchant": "스타벅스 승인취소", "amount": -4500, "category": "cafe" },
  { "merchant": "이마트 역삼점", "amount": 45200, "category": "mart" }
]
`;

  const prompt = text
    ? `아래 텍스트 지출 내역을 분석해 주세요:\n\n${text}`
    : "업로드된 영수증/이용내역 이미지 내의 모든 결제 항목을 분석해 주세요.";

  const contents: (string | { inlineData: { data: string; mimeType: string } })[] = [prompt];

  if (imageFile) {
    const validation = validateImageFile(imageFile);
    if (!validation.isValid) {
      throw new Error(validation.error);
    }
    const imagePart = await fileToGenerativePart(imageFile);
    contents.push(imagePart);
  }

  // @google/generative-ai getGenerativeModel 셋팅
  const model = genAI.getGenerativeModel({
    model: GEMINI_MODEL,
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.1,
    },
    systemInstruction: systemInstruction
  });

  const result = await model.generateContent(contents);
  const responseText = result.response.text() || "";
  
  try {
    // 백틱 또는 불필요 문자 정제 후 JSON 파싱
    const jsonStr = responseText.replace(/```json/g, "").replace(/```/g, "").trim();
    const parsed = JSON.parse(jsonStr);
    
    if (Array.isArray(parsed)) {
      return (parsed as Record<string, unknown>[]).map((item) => {
        const rawAmount = Number(item.amount);
        const validAmount = Number.isFinite(rawAmount) ? Math.trunc(rawAmount) : 0;
        const rawCategory = String(item.category || "etc").trim();
        const validCategory = VALID_CATEGORY_IDS.has(rawCategory) ? rawCategory : "etc";

        return {
          merchant: String(item.merchant || "알 수 없음"),
          amount: validAmount,
          category: validCategory,
        };
      });
    }
    return [];
  } catch (error) {
    console.error(`Gemini Response parsing failed (length: ${responseText.length}):`, error);
    throw new Error("Gemini 분석 결과 형식이 올바르지 않습니다.");
  }
}
