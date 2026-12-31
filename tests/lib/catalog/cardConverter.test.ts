import { describe, it, expect } from "vitest";
import { catalogEntryToCard, isFallbackBenefitCard } from "@/lib/catalog/cardConverter";
import { catalogCards, categories } from "@/lib/catalog/loadCatalog";
import { evaluateCard } from "@/lib/benefits/benefitCalculator";
import type { CatalogEntry } from "@/types/catalog";

describe("catalogEntryToCard", () => {
  it("혜택 요약에서 편의점 및 카페 할인율을 올바르게 추출한다", () => {
    const entry: CatalogEntry = {
      sourceId: 101,
      sourceUrl: "http://example.com/101",
      name: "테스트 신용카드",
      issuer: "테스트카드사",
      category: "신용",
      annualFee: 10000,
      benefitSummary: "GS25 편의점 10% 할인, 스타벅스 20% 적립",
    };

    const card = catalogEntryToCard(entry);
    expect(card.id).toBe("catalog-101");
    expect(card.name).toBe("테스트 신용카드");
    expect(card.cardType).toBe("credit");
    expect(card.annualFee).toBe(10000);
    expect(card.hasFallbackBenefitOnly).toBe(false);
    expect(isFallbackBenefitCard(card)).toBe(false);
    expect(card.tiers).toHaveLength(1);
    expect(card.tiers[0].minSpend).toBe(0);

    const benefits = card.tiers[0].benefits;
    // Should have convenience (10%) and cafe (20%)
    const convenienceBenefit = benefits.find((b) => b.category === "convenience");
    expect(convenienceBenefit).toBeDefined();
    expect(convenienceBenefit?.rate).toBeCloseTo(0.1);
    expect(convenienceBenefit?.type).toBe("discount");

    const cafeBenefit = benefits.find((b) => b.category === "cafe");
    expect(cafeBenefit).toBeDefined();
    expect(cafeBenefit?.rate).toBeCloseTo(0.2);
    expect(cafeBenefit?.type).toBe("point");
  });

  it("주유 L당 할인 정보를 약 4% 할인율로 변환한다", () => {
    const entry: CatalogEntry = {
      sourceId: 102,
      sourceUrl: "http://example.com/102",
      name: "테스트 주유카드",
      issuer: "테스트카드사",
      category: "체크",
      annualFee: 0,
      benefitSummary: "S-OIL 60원/L 할인, 모든 가맹점 0.5% 캐시백",
    };

    const card = catalogEntryToCard(entry);
    expect(card.cardType).toBe("check");
    
    const benefits = card.tiers[0].benefits;
    const gasBenefit = benefits.find((b) => b.category === "gas");
    expect(gasBenefit).toBeDefined();
    expect(gasBenefit?.rate).toBeCloseTo(0.04);
    expect(gasBenefit?.type).toBe("discount");

    const etcBenefit = benefits.find((b) => b.category === "etc");
    expect(etcBenefit).toBeDefined();
    expect(etcBenefit?.rate).toBeCloseTo(0.005);
    expect(etcBenefit?.type).toBe("cashback");
  });

  it("혜택 정보가 없거나 해석할 수 없는 경우 기본 etc 혜택을 부여하고 추정 플래그를 표시한다", () => {
    const entry: CatalogEntry = {
      sourceId: 103,
      sourceUrl: "http://example.com/103",
      name: "정보부족 카드",
      issuer: "테스트카드사",
      category: "신용",
    };

    const card = catalogEntryToCard(entry);
    const benefits = card.tiers[0].benefits;
    expect(benefits).toHaveLength(1);
    expect(benefits[0].category).toBe("etc");
    expect(benefits[0].rate).toBeCloseTo(0.007);
    expect(benefits[0].type).toBe("discount");
    expect(benefits[0].isFallback).toBe(true);
    expect(card.hasFallbackBenefitOnly).toBe(true);
    expect(isFallbackBenefitCard(card)).toBe(true);
  });

  it("한 구절에 여러 카테고리 키워드가 포함된 경우 모든 카테고리에 혜택을 부여한다", () => {
    const entry: CatalogEntry = {
      sourceId: 104,
      sourceUrl: "http://example.com/104",
      name: "다중 카테고리 카드",
      issuer: "테스트카드사",
      category: "신용",
      benefitSummary: "이마트 및 GS25 10% 할인",
    };

    const card = catalogEntryToCard(entry);
    const benefits = card.tiers[0].benefits;
    
    // mart (이마트)와 convenience (GS25) 혜택이 모두 포함되어야 함
    const martBenefit = benefits.find((b) => b.category === "mart");
    expect(martBenefit).toBeDefined();
    expect(martBenefit?.rate).toBeCloseTo(0.1);

    const convenienceBenefit = benefits.find((b) => b.category === "convenience");
    expect(convenienceBenefit).toBeDefined();
    expect(convenienceBenefit?.rate).toBeCloseTo(0.1);
  });

  it("명사가 나열된 쉼표와 혜택 구분자 쉼표를 올바르게 구분하여 분할한다", () => {
    const entry: CatalogEntry = {
      sourceId: 105,
      sourceUrl: "http://example.com/105",
      name: "나열 카드",
      issuer: "테스트카드사",
      category: "신용",
      benefitSummary: "마트,편의점 10% 할인, 스타벅스 20% 적립",
    };

    const card = catalogEntryToCard(entry);
    const benefits = card.tiers[0].benefits;

    // mart (이마트/마트) 10%, convenience (편의점) 10%, cafe (스타벅스) 20%
    const martBenefit = benefits.find((b) => b.category === "mart");
    expect(martBenefit).toBeDefined();
    expect(martBenefit?.rate).toBeCloseTo(0.1);

    const convenienceBenefit = benefits.find((b) => b.category === "convenience");
    expect(convenienceBenefit).toBeDefined();
    expect(convenienceBenefit?.rate).toBeCloseTo(0.1);

    const cafeBenefit = benefits.find((b) => b.category === "cafe");
    expect(cafeBenefit).toBeDefined();
    expect(cafeBenefit?.rate).toBeCloseTo(0.2);
  });

  it("다양한 주유 리터당 할인금액(예: 150원/L)을 1,500원 기준으로 정확한 비율(10%)로 파싱한다", () => {
    const entry: CatalogEntry = {
      sourceId: 106,
      sourceUrl: "http://example.com/106",
      name: "고주유 할인카드",
      issuer: "테스트카드사",
      category: "신용",
      benefitSummary: "S-OIL 리터당 150원 할인",
    };

    const card = catalogEntryToCard(entry);
    const benefits = card.tiers[0].benefits;

    const gasBenefit = benefits.find((b) => b.category === "gas");
    expect(gasBenefit).toBeDefined();
    expect(gasBenefit?.rate).toBeCloseTo(0.1);
  });

  it("마일리지 적립 카드(예: 1,500원당 1마일 적립, 1,000원당 2마일 적립)를 etc 카테고리와 정확한 할인율로 파싱한다", () => {
    const entry1: CatalogEntry = {
      sourceId: 107,
      sourceUrl: "http://example.com/107",
      name: "대한항공 마일리지 카드",
      issuer: "테스트카드사",
      category: "신용",
      benefitSummary: "대한항공 1,500원당 1마일 적립",
    };

    const card1 = catalogEntryToCard(entry1);
    const benefits1 = card1.tiers[0].benefits;
    const mileBenefit1 = benefits1.find((b) => b.category === "etc");
    expect(mileBenefit1).toBeDefined();
    expect(mileBenefit1?.rate).toBeCloseTo(0.01); // (1 * 15) / 1500 = 1%
    expect(mileBenefit1?.type).toBe("point");

    const entry2: CatalogEntry = {
      sourceId: 108,
      sourceUrl: "http://example.com/108",
      name: "아시아나 마일리지 카드",
      issuer: "테스트카드사",
      category: "신용",
      benefitSummary: "아시아나 1,000원당 2마일 적립",
    };

    const card2 = catalogEntryToCard(entry2);
    const benefits2 = card2.tiers[0].benefits;
    const mileBenefit2 = benefits2.find((b) => b.category === "etc");
    expect(mileBenefit2).toBeDefined();
    expect(mileBenefit2?.rate).toBeCloseTo(0.03); // (2 * 15) / 1000 = 3%
    expect(mileBenefit2?.type).toBe("point");
  });

  it("대중교통의 정액 할인 범위(예: 200~600원 할인) 및 이동통신 정액 할인(예: 5,000원 할인)을 동적으로 올바른 할인율로 파싱한다", () => {
    const entry1: CatalogEntry = {
      sourceId: 109,
      sourceUrl: "http://example.com/109",
      name: "교통 할인카드",
      issuer: "테스트카드사",
      category: "신용",
      benefitSummary: "대중교통 200~600원 할인",
    };

    const card1 = catalogEntryToCard(entry1);
    const benefits1 = card1.tiers[0].benefits;
    const transportBenefit = benefits1.find((b) => b.category === "transport");
    expect(transportBenefit).toBeDefined();
    // 평균 400원 / 기준 1,500원 = 26.67% 할인
    expect(transportBenefit?.rate).toBeCloseTo(0.2667);
    expect(transportBenefit?.fixedPerUse).toBe(400);
    expect(transportBenefit?.usesPerMonth).toBe(20);

    const entry2: CatalogEntry = {
      sourceId: 110,
      sourceUrl: "http://example.com/110",
      name: "통신 할인카드",
      issuer: "테스트카드사",
      category: "신용",
      benefitSummary: "이동통신요금 5,000원 할인",
    };

    const card2 = catalogEntryToCard(entry2);
    const benefits2 = card2.tiers[0].benefits;
    const mobileBenefit = benefits2.find((b) => b.category === "mobile");
    expect(mobileBenefit).toBeDefined();
    // 5,000원 / 기준 50,000원 = 10% 할인
    expect(mobileBenefit?.rate).toBeCloseTo(0.1);
    expect(mobileBenefit?.fixedPerUse).toBe(5000);
    expect(mobileBenefit?.usesPerMonth).toBe(1);
  });

  it("정액 할인 환산 혜택은 지출을 넘지 않는다", () => {
    const entry = catalogCards.find((c) => c.sourceId === 59)!;
    const card = catalogEntryToCard(entry);
    for (const b of card.tiers[0].benefits) expect(b.rate).toBeLessThanOrEqual(1);
    expect(card.tiers[0].benefits.some((b) => b.category === "mobile")).toBe(false); // "KTX"≠"KT"
    // 실적 조건과 무관하게 혜택 계산만 확인합니다.
    const r = evaluateCard({ ...card, tiers: [{ ...card.tiers[0], minSpend: 0 }] }, { transport: 3000 }, false);
    expect(r.breakdown.find((b) => b.category === "transport")!.benefitAmount).toBeLessThanOrEqual(3000);
  });

  it("카탈로그 전체 카드에 대해 모든 혜택률은 1 이하이고 혜택 금액은 지출액을 초과하지 않는다", () => {
    const smallSpendProfile = Object.fromEntries(categories.map((c) => [c.id, 3000]));

    for (const entry of catalogCards) {
      const card = catalogEntryToCard(entry);
      for (const tier of card.tiers) {
        for (const benefit of tier.benefits) {
          expect(benefit.rate).toBeGreaterThan(0);
          expect(benefit.rate).toBeLessThanOrEqual(1);
        }
      }

      // 실적 조건과 무관하게 모든 혜택을 계산해 봅니다.
      const evaluation = evaluateCard({ ...card, tiers: card.tiers.map((t) => ({ ...t, minSpend: 0 })) }, smallSpendProfile, false);
      for (const item of evaluation.breakdown) {
        expect(item.benefitAmount).toBeLessThanOrEqual(item.spend);
      }
    }
  });
});

describe("혜택 문구 해석 범위", () => {
  const convert = (benefitSummary: string) =>
    catalogEntryToCard({
      sourceId: 900,
      sourceUrl: "http://example.com/900",
      name: "테스트카드",
      issuer: "테스트카드사",
      category: "신용",
      annualFee: 0,
      benefitSummary,
    });
  const benefitsOf = (summary: string) => {
    const card = convert(summary);
    return card.hasFallbackBenefitOnly ? [] : card.tiers[0].benefits;
  };
  const rateOf = (summary: string, category: string) =>
    benefitsOf(summary).find((b) => b.category === category && !b.merchants)?.rate;

  it("브랜드 이름 없이 업종 일반어로 적은 혜택을 카테고리로 읽는다", () => {
    expect(rateOf("온라인쇼핑 5% 할인", "onlineShopping")).toBeCloseTo(0.05);
    expect(rateOf("소셜커머스 10% 할인", "onlineShopping")).toBeCloseTo(0.1);
    expect(rateOf("영화예매 10% 할인", "culture")).toBeCloseTo(0.1);
    expect(rateOf("OTT/스트리밍 15% 할인", "culture")).toBeCloseTo(0.15);
    expect(rateOf("음식점/배달앱 10% 할인", "dining")).toBeCloseTo(0.1);
    expect(rateOf("이동통신 5% 할인", "mobile")).toBeCloseTo(0.05);
    expect(rateOf("교통 7% 할인", "transport")).toBeCloseTo(0.07);
    expect(rateOf("대형할인점 최대 20% 적립", "mart")).toBeCloseTo(0.2);
  });

  it("'만'·'천'으로 적은 정액 금액을 읽는다", () => {
    const mobile = benefitsOf("통신요금 최대 1만 5천원 할인").find((b) => b.category === "mobile");
    expect(mobile?.fixedPerUse).toBe(15000);
    expect(mobile?.rate).toBeCloseTo(0.3);

    // 범위의 앞 숫자는 뒤 숫자의 단위를 따릅니다 (2~4천원 → 평균 3천원)
    const starbucks = benefitsOf("스타벅스 2~4천원 할인").find((b) => b.category === "cafe");
    expect(starbucks?.fixedPerUse).toBe(3000);
    expect(starbucks?.merchants).toEqual(["스타벅스"]);

    expect(benefitsOf("편의점 1천원 캐시백").find((b) => b.category === "convenience")?.fixedPerUse).toBe(1000);
  });

  it("실적 기준이나 'X원당' 금액은 혜택 금액으로 읽지 않는다", () => {
    expect(benefitsOf("(30만원 이상) 편의점 2천원 캐시백").find((b) => b.category === "convenience")?.fixedPerUse).toBe(2000);
    expect(benefitsOf("영화 1만원 이상 5,000원 할인").find((b) => b.category === "culture")?.fixedPerUse).toBe(5000);
    expect(rateOf("온라인쇼핑 합산 10만원당 5천 적립", "onlineShopping")).toBeCloseTo(0.05);
    expect(rateOf("전가맹점 2만원당 100하나머니 적립", "etc")).toBeCloseTo(0.005);
  });

  it("마일리지 기준 금액을 여러 표기로 읽는다", () => {
    expect(rateOf("1천원당 최대 2 마일리지 적립", "etc")).toBeCloseTo(0.03);
    expect(rateOf("스카이패스 1마일/1,500원 적립", "etc")).toBeCloseTo(0.01);
    expect(rateOf("기본 리워드 1,500원 당 1마일 적립(스카이패스형)", "etc")).toBeCloseTo(0.01);
  });

  it("카테고리 없이 어디서나 쓰는 혜택은 기타로 읽되, 특정 결제 수단·고른 업종 혜택은 빼고 적립 수단 이름은 허용한다", () => {
    expect(rateOf("국내 이용금액 0.7% 적립", "etc")).toBeCloseTo(0.007);
    expect(rateOf("그 외 가맹점 1% 적립", "etc")).toBeCloseTo(0.01);
    expect(rateOf("국내외 가맹점 0.5% Npay 포인트 적립", "etc")).toBeCloseTo(0.005);
    expect(convert("Apple Pay 이용 금액 10% 캐시백").hasFallbackBenefitOnly).toBe(true);
    expect(convert("카카오페이 가맹점 15% 할인").hasFallbackBenefitOnly).toBe(true);
    expect(convert("이용금액 1위 최대 8% 캐시백").hasFallbackBenefitOnly).toBe(true);
    expect(convert("전국 동물병원 30% 할인").hasFallbackBenefitOnly).toBe(true);
  });

  it("해마다·한 번만 받는 혜택과 카테고리 없는 정액 혜택은 월 혜택으로 보지 않는다", () => {
    expect(convert("연간 이용금액에 따라 최대 70만원 캐시백").hasFallbackBenefitOnly).toBe(true);
    expect(convert("카드이용금액 연 최대 5% 캐시백").hasFallbackBenefitOnly).toBe(true);
    expect(convert("마트/병원/주유 3만원 웰컴 캐시백").hasFallbackBenefitOnly).toBe(true);
    expect(convert("정액캐시백 모든 가맹점 5,000원 지급").hasFallbackBenefitOnly).toBe(true);
  });

  it("환율 우대·소득공제처럼 지출에 붙지 않는 혜택의 비율을 다른 혜택에 쓰지 않는다", () => {
    const benefits = benefitsOf("환율 30% 우대, 국제브랜드 수수료 면제 서비스, 편의점, 배달앱 5% 캐시백");
    expect(benefits.find((b) => b.category === "convenience")?.rate).toBeCloseTo(0.05);
    expect(benefits.find((b) => b.category === "dining")?.rate).toBeCloseTo(0.05);
    expect(convert("대중교통 이용 가능, 소득공제 30% 혜택").hasFallbackBenefitOnly).toBe(true);
  });

  it("괄호나 '캐쉬백'으로 끝나는 혜택도 따로 나눠 비율이 섞이지 않는다", () => {
    const pet = benefitsOf("버스/지하철/택시 10% 할인(캐시백), 커피전문점 20% 할인(캐시백)");
    expect(pet.find((b) => b.category === "transport")?.rate).toBeCloseTo(0.1);
    expect(pet.find((b) => b.category === "cafe")?.rate).toBeCloseTo(0.2);

    const nexon = benefitsOf("넥슨캐시 온라인충전 15% 캐쉬백, 대중교통,택시 5% 캐쉬백");
    expect(nexon.find((b) => b.category === "transport")?.rate).toBeCloseTo(0.05);
  });

  it("일본 가맹점 혜택은 '/'로 나열해도 해외 혜택으로 뺀다", () => {
    expect(convert("일본 돈키호테/편의점 50% 할인").hasFallbackBenefitOnly).toBe(true);
    expect(rateOf("주유/통신/해외 5% 할인", "gas")).toBeCloseTo(0.05);
  });

  it("멤버십 요금 할인은 쇼핑 지출 혜택으로 보지 않는다", () => {
    expect(convert("온라인쇼핑몰 멤버십 50% 할인").hasFallbackBenefitOnly).toBe(true);
    // 멤버십 회원에게 주는 쇼핑 적립은 쇼핑 혜택입니다.
    expect(benefitsOf("네이버플러스 멤버십 최대 5% 네이버페이 포인트 적립").some((b) => b.category === "onlineShopping")).toBe(true);
  });

  it("다른 낱말 속의 키워드로 카테고리를 잘못 고르지 않는다", () => {
    expect(convert("하이마트 1~2만원 할인").hasFallbackBenefitOnly).toBe(true);
    expect(benefitsOf("컬리멤버스 구독료 1,900원 할인").some((b) => b.category === "transport")).toBe(false);
  });

  it("새로 알아본 브랜드는 브랜드 한정 혜택으로 남긴다", () => {
    expect(benefitsOf("EDIYA 30% 할인").find((b) => b.category === "cafe")?.merchants).toEqual(["이디야"]);
    expect(benefitsOf("KFC 10% 할인").find((b) => b.category === "dining")?.merchants).toEqual(["KFC"]);
  });

  // 카탈로그 청크 분할(4단계): annualFeeText는 비동기 상세 청크로 뺐지만 categoryCaps는
  // 혜택 금액 계산(capPerMonth)에 쓰여 core에 그대로 남겼다. catalogCards(core)가 이미
  // categoryCaps를 가지고 있어, catalogEntryToCard는 await 없이 한 번의 동기 호출로 월
  // 한도를 정확히 계산해야 한다 — 로딩 전/후로 시뮬레이터·추천 금액이 바뀌는 일이 없어야 한다.
  it("categoryCaps는 catalogCards(core)에서 비동기 로드 없이 바로 capPerMonth에 반영된다", () => {
    const entryWithCaps = catalogCards.find((c) => c.categoryCaps && Object.keys(c.categoryCaps).length > 0);
    expect(entryWithCaps).toBeDefined();
    // 비동기 상세 필드(annualFeeText)는 core에서 빠져 있어야 한다.
    expect(entryWithCaps).not.toHaveProperty("annualFeeText");

    const card = catalogEntryToCard(entryWithCaps!);
    const cappedCategory = Object.keys(entryWithCaps!.categoryCaps!)[0];
    const benefit = card.tiers[0].benefits.find((b) => b.category === cappedCategory);
    if (benefit) {
      expect(benefit.capPerMonth).toBe(entryWithCaps!.categoryCaps![cappedCategory]);
    }
  });
});
