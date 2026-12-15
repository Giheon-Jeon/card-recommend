import type { Card, Benefit, BenefitType, CategoryId, PerformanceTier } from "@/types/card";
import type { CatalogEntry } from "@/types/catalog";
import { KEYWORD_MAP, matchesCategoryKeyword } from "@/lib/catalog/categoryKeywords";

/**
 * 카드가 카탈로그 혜택 요약에서 구체적 혜택을 찾지 못해 기본(0.7%) 혜택만 부여된 카드인지 확인합니다.
 */
export function isFallbackBenefitCard(card: Card): boolean {
  if (card.hasFallbackBenefitOnly !== undefined) {
    return card.hasFallbackBenefitOnly;
  }
  const benefits = card.tiers?.[0]?.benefits ?? [];
  return benefits.length > 0 && benefits.every((b) => b.isFallback === true);
}

/**
 * 카탈로그 카드 정보(CatalogEntry)를 혜택 계산기용 카드 객체(Card)로 변환합니다.
 * 혜택 요약 텍스트를 파싱하여 카테고리별 할인/적립률과 유형을 추정합니다.
 */
/**
 * 해외에서만 쓰는 혜택("해외이용 5% 캐시백", "일본 3대 편의점 50% 캐시백")은 국내 지출 기준 계산에서 뺍니다.
 * "국내/해외 택1"이나 "주유/통신/해외"처럼 국내 혜택과 함께 적힌 문구는 그대로 둡니다.
 */
const OVERSEAS_ONLY = /해외|일본|중국|미국|베트남|태국|대만|홍콩|유럽|국외|괌|사이판|싱가포르|필리핀/;
export function isOverseasOnlyClause(clause: string): boolean {
  return OVERSEAS_ONLY.test(clause) && !/국내|\//.test(clause);
}

/** 카드사 한도를 모를 때 카테고리별로 가정하는 월 혜택 한도(원) */
export const DEFAULT_CATEGORY_CAP = 10000;

/**
 * 수집한 전월실적 구간이 있으면 구간마다 같은 혜택과 그 구간의 통합 한도를 씁니다.
 * 실적 정보가 없는 카드는 실적 조건 없이(0원) 혜택이 적용된다고 가정합니다.
 */
function buildTiers(entry: CatalogEntry, benefits: Benefit[]): PerformanceTier[] {
  if (!entry.spendTiers?.length) return [{ minSpend: 0, benefits }];
  return entry.spendTiers.map(({ minSpend, monthlyCap }) => ({
    minSpend,
    ...(monthlyCap !== undefined ? { monthlyCap } : {}),
    benefits,
  }));
}

export function catalogEntryToCard(entry: CatalogEntry): Card {
  const benefits: Benefit[] = [];

  if (entry.benefitSummary) {
    // 혜택 유형 키워드가 끝나는 시점의 쉼표 혹은 플러스 기호로 혜택 구분 분석
    // Lookbehind를 사용하여 '마트,편의점' 등 명사 나열에 사용된 쉼표에서 분할되는 것을 방지합니다.
    const clauses = entry.benefitSummary.split(/(?<=(?:할인|적립|캐시백|포인트|마일|원|%|L))\s*[,+]\s*/);

    for (const clause of clauses) {
      if (isOverseasOnlyClause(clause)) continue;
      const matchedCategories: CategoryId[] = [];

      // KEYWORD_MAP을 기반으로 단어 경계 및 오탐 예외가 적용된 카테고리 찾기
      for (const [catId, keywords] of Object.entries(KEYWORD_MAP)) {
        for (const keyword of keywords) {
          if (matchesCategoryKeyword(clause, keyword)) {
            matchedCategories.push(catId as CategoryId);
            break;
          }
        }
      }

      // 매칭되지 않았을 때 "모든/전/국내외 가맹점" 키워드가 있거나, 마일리지 혜택인 경우 etc로 설정
      if (matchedCategories.length === 0) {
        if (
          clause.includes("가맹점") ||
          clause.includes("전국") ||
          clause.includes("국내외") ||
          clause.includes("모든") ||
          clause.includes("마일")
        ) {
          matchedCategories.push("etc");
        }
      }

      for (const matchedCategory of matchedCategories) {
        // 퍼센트 할인/적립률 파싱 (예: 5%, 0.2~2.0%, 10%)
        const percentMatch = clause.match(/(\d+(?:\.\d+)?)\s*%/);
        const normalizedClause = clause.replace(/,/g, "");
        const perAmountMatch = normalizedClause.match(
          /(\d+)\s*원당\s*(\d+(?:\.\d+)?)\s*(?:원|포인트|P|점)/i
        );
        let rate = 0;
        let type: BenefitType = "discount";
        let fixedPerUse: number | undefined;
        let usesPerMonth: number | undefined;

        if (percentMatch) {
          rate = parseFloat(percentMatch[1]) / 100;
        } else if (clause.includes("마일")) {
          // 마일리지 적립 파싱 (예: 1,500원당 1마일 -> (1 * 15) / 1500 = 1% 적립)
          const wonMatch = normalizedClause.match(/(\d+)\s*원당/);
          const mileMatch = clause.match(/(\d+(?:\.\d+)?)\s*마일/);
          if (wonMatch && mileMatch) {
            const wonVal = parseFloat(wonMatch[1]);
            const mileVal = parseFloat(mileMatch[1]);
            if (wonVal > 0) {
              rate = (mileVal * 15) / wonVal;
              type = "point";
            }
          }
        } else if (perAmountMatch) {
          // X원당 Y원/포인트 할인·적립 파싱 (예: 1,500원당 200원 할인 -> 13.33%)
          const baseUnitWon = parseFloat(perAmountMatch[1]);
          const rewardWon = parseFloat(perAmountMatch[2]);
          if (baseUnitWon > 0) {
            rate = rewardWon / baseUnitWon;
          }
        } else {
          // 리터당 할인 혹은 금액 정액 할인 파싱
          // 범위 금액 매칭 (예: 200~600원, 5000원 등)
          const wonMatch = normalizedClause.match(/(\d+)\s*(?:~\s*(\d+))?\s*원/);
          if (wonMatch) {
            const minWon = parseInt(wonMatch[1], 10);
            const maxWon = wonMatch[2] ? parseInt(wonMatch[2], 10) : minWon;
            const avgWon = (minWon + maxWon) / 2;

            if (clause.includes("/L") || clause.includes("L당") || clause.includes("리터당")) {
              // 리터당 할인은 1,500원/L 기준 동적 할인율로 계산 (예: 60원 -> 4%)
              rate = avgWon / 1500;
            } else {
              // 정액 할인 메타 정보(1회당 할인액 및 월 예상 횟수) 모델링
              fixedPerUse = avgWon;
              usesPerMonth =
                matchedCategory === "mobile"
                  ? 1
                  : matchedCategory === "transport" && avgWon <= 1000
                  ? 20
                  : 2;

              // 카테고리별 기준 금액 설정
              let baseAmount = Math.max(10000, avgWon * 2);
              if (matchedCategory === "transport") {
                // 시내버스/지하철 건당 소액 정액 할인(1,000원 이하)은 기본요금 1,500원 기준,
                // KTX/SRT 등 고액 정액 할인(예: 5,000원 할인)은 50,000원 기준 적용
                baseAmount = avgWon <= 1000 ? 1500 : Math.max(50000, avgWon * 2);
              } else if (matchedCategory === "mobile") {
                baseAmount = Math.max(50000, avgWon * 2); // 이동통신 평균요금 50,000원 기준
              }
              rate = avgWon / baseAmount;
            }
          }
        }

        // 모든 환산 비율의 상한을 1(100%) 이하로 제한
        rate = Math.min(rate, 1);

        if (clause.includes("적립") || clause.includes("포인트")) {
          type = "point";
        } else if (clause.includes("캐시백")) {
          type = "cashback";
        }

        if (rate > 0) {
          const existing = benefits.find((b) => b.category === matchedCategory);
          if (existing) {
            // 동일 카테고리에 여러 혜택 정보가 있을 경우 가장 높은 할인율만 보존
            if (rate > existing.rate) {
              existing.rate = rate;
              existing.type = type;
              existing.fixedPerUse = fixedPerUse;
              existing.usesPerMonth = usesPerMonth;
            }
          } else {
            const benefitItem: Benefit = {
              category: matchedCategory,
              type,
              rate,
              // 카드사 설명에서 찾은 월 한도, 없으면 기본 한도
              capPerMonth: entry.categoryCaps?.[matchedCategory] ?? DEFAULT_CATEGORY_CAP,
              description: clause.trim(),
            };
            if (fixedPerUse !== undefined) {
              benefitItem.fixedPerUse = fixedPerUse;
            }
            if (usesPerMonth !== undefined) {
              benefitItem.usesPerMonth = usesPerMonth;
            }
            benefits.push(benefitItem);
          }
        }
      }
    }
  }

  // 매칭된 혜택이 전혀 없을 때 기본 baseline 혜택(0.7% 일반 할인) 부여 및 추정 플래그 표시
  let hasFallbackBenefitOnly = false;
  if (benefits.length === 0) {
    hasFallbackBenefitOnly = true;
    benefits.push({
      category: "etc",
      type: "discount",
      rate: 0.007,
      capPerMonth: 5000,
      isFallback: true,
      description: entry.benefitSummary || "기본 혜택",
    });
  }

  return {
    id: `catalog-${entry.sourceId}`,
    name: entry.name,
    issuer: entry.issuer,
    cardType: entry.category === "체크" ? "check" : "credit",
    annualFee: entry.annualFee || 0,
    excludedCategories: [],
    hasFallbackBenefitOnly,
    tiers: buildTiers(entry, benefits),
  };
}
