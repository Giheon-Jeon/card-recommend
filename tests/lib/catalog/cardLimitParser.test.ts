import { describe, expect, it } from "vitest";
import {
  extractCardLimits,
  htmlToText,
  parseBenefitMonthlyCap,
  parseIntegratedTiers,
  parseKoreanAmount,
} from "@/lib/catalog/cardLimitParser";

describe("카드 한도 해석", () => {
  it("한국어 금액을 숫자로 바꾼다", () => {
    expect(parseKoreanAmount("1만 5천원")).toBe(15000);
    expect(parseKoreanAmount("1만5천")).toBe(15000);
    expect(parseKoreanAmount("5천원")).toBe(5000);
    expect(parseKoreanAmount("1,500원")).toBe(1500);
    expect(parseKoreanAmount("1.5만원")).toBe(15000);
    expect(parseKoreanAmount("30만")).toBe(300000);
    expect(parseKoreanAmount("만원")).toBeNull();
  });

  it("HTML 조각과 엔티티를 한 줄 텍스트로 바꾼다", () => {
    expect(htmlToText("월 1만원<br>할인&nbsp;한도 &middot; 국내 Powered by Froala Editor")).toBe("월 1만원 할인 한도 · 국내");
  });

  describe("구간별 통합 한도", () => {
    it("한 줄씩 적힌 구간을 읽는다", () => {
      const text =
        "주요 서비스 통합 월 할인한도(해외 · 국내포함) - 전월실적 30만원 이상: 월 1만원 할인한도 - 전월실적 60만원 이상: 월 1만 5천원 할인한도 - 전월실적 100만원 이상: 월 3만원 할인한도";
      expect(parseIntegratedTiers(text)).toEqual([
        { minSpend: 300000, monthlyCap: 10000 },
        { minSpend: 600000, monthlyCap: 15000 },
        { minSpend: 1000000, monthlyCap: 30000 },
      ]);
    });

    it("기준이 먼저, 한도가 나중에 나오는 표를 읽는다", () => {
      const text =
        "전월 실적 30만원 이상 50만원 이상 100만원 이상 월간 할인 한도 5천원 1만원 2만원 - 할인 금액은 월간 통합할인한도 이내에서 적용됩니다.";
      expect(parseIntegratedTiers(text)).toEqual([
        { minSpend: 300000, monthlyCap: 5000 },
        { minSpend: 500000, monthlyCap: 10000 },
        { minSpend: 1000000, monthlyCap: 20000 },
      ]);
    });

    it("한도 말이 앞에 오는 표를 읽는다", () => {
      const text = "전월 이용금액대별 통합 월 할인한도 40만원 이상 80만원 이상 120만원 이상 7,000원 10,000원 15,000원";
      expect(parseIntegratedTiers(text).map((t) => t.monthlyCap)).toEqual([7000, 10000, 15000]);
    });

    it("기준과 한도가 번갈아 나오는 표를 읽는다", () => {
      const text =
        "전월 이용금액대별 통합 월 할인 한도 30만원 이상 60만원 미만 1만원 60만원 이상 100만원 미만 2만원 100만원 이상 3만원";
      expect(parseIntegratedTiers(text)).toEqual([
        { minSpend: 300000, monthlyCap: 10000 },
        { minSpend: 600000, monthlyCap: 20000 },
        { minSpend: 1000000, monthlyCap: 30000 },
      ]);
    });

    it("기준과 통합 한도 행이 떨어져 있는 표를 읽는다", () => {
      const text =
        "통합 월 캐시백 한도 및 유의사항 구분 전월 국내 가맹점 이용실적 20만원 이상 50만원 이상 70만원 이상 해외 2천원 4천원 6천원 푸드 3천원 6천원 9천원 통합 월 캐시백 한도 1만원 2만원 3만원 - 국내외 캐시백";
      expect(parseIntegratedTiers(text)).toEqual([
        { minSpend: 200000, monthlyCap: 10000 },
        { minSpend: 500000, monthlyCap: 20000 },
        { minSpend: 700000, monthlyCap: 30000 },
      ]);
    });

    it("'지난달 실적', '~미만'이 붙은 한 줄 구간을 읽는다", () => {
      const text =
        "매월 할인금액 합계는 월 통합한도를 초과하지 않습니다. - 전월실적 30만원 이상~60만원 미만: 월 1만원 통합할인한도 - 전월실적 60만원 이상~100만원 미만: 월 2만원 통합할인한도 - 전월실적 100만원 이상: 월 4만원 통합할인한도";
      expect(parseIntegratedTiers(text).map((t) => t.monthlyCap)).toEqual([10000, 20000, 40000]);
    });

    it("유의사항에 적힌 통합 한도도 카드 전체 한도로 쓴다", () => {
      const fields = extractCardLimits({
        pre_month_money: 300000,
        key_benefit: [
          { title: "생활", comment: "커피 할인", info: "커피 25% 할인 (월 1만원 할인한도)" },
          { title: "유의사항", info: "통합 할인한도 - 전월실적 30만원 이상: 월 1만원 통합할인한도 - 월 최대 9만원 할인" },
        ],
      });
      expect(fields.spendTiers).toEqual([{ minSpend: 300000, monthlyCap: 10000 }]);
      expect(fields.categoryCaps).toEqual({ cafe: 10000 });
    });

    it("'통합'이 없으면 카드 전체 한도로 보지 않는다", () => {
      expect(parseIntegratedTiers("전월실적 30만원 이상: 월 1만원 할인한도")).toEqual([]);
    });

    it("적립률이나 리터당 금액은 한도로 읽지 않는다", () => {
      expect(parseIntegratedTiers("통합 한도 - 전월실적 20만원 이상: 0.2%적립 - 전월실적 50만원 이상: 0.4%적립")).toEqual([]);
      expect(
        parseIntegratedTiers("전월실적 30만원 이상 70만원 미만 70만원 이상 100만원 미만 100만원 이상 통합한도 80원 100원 120원"),
      ).toEqual([]);
    });

    it("할인 대상 이용 금액 한도, 한도가 먼저 나오는 문장, 건당 금액은 구간으로 읽지 않는다", () => {
      expect(
        parseIntegratedTiers("통합 할인한도: 전월 30만원이상 시 4만원, 전월 50만원이상시 10만원 이용금액까지 할인"),
      ).toEqual([]);
      expect(parseIntegratedTiers("각 홈쇼핑별 월 최대 3만원 한도 통합 18만원 한도(전월 이용실적 10만원 이상시 제공)")).toEqual([]);
      expect(parseIntegratedTiers("통합 적립한도 : 건당 3만원이상 이용 시 적립되며 월 30만원 이용금액까지")).toEqual([]);
    });

    it("실적이 높은데 한도가 줄어드는 구간은 버린다", () => {
      const text =
        "전월실적 30만원 이상: 월 통합 5천원 할인한도 - 전월실적 50만원 이상: 월 통합 7천원 할인한도 - 전월실적 700만원 이상: 월 통합 1천원 할인한도";
      expect(parseIntegratedTiers(text).map((t) => t.minSpend)).toEqual([300000, 500000]);
    });

    it("같은 구간에 한도가 둘이면 작은 값을 쓴다", () => {
      const text =
        "통합 포인트 적립한도 30만원 이상 50만원 미만 월 8천 포인트 50만원 이상 월 1만 포인트 - 포인트 적립한도 50만원 이상 월 10만 포인트";
      expect(parseIntegratedTiers(text)).toEqual([
        { minSpend: 300000, monthlyCap: 8000 },
        { minSpend: 500000, monthlyCap: 10000 },
      ]);
    });

    it("'50만~100만원 미만'의 앞 금액을 한도로 읽지 않는다", () => {
      expect(
        parseIntegratedTiers("통합 적립 한도 전월 이용 금액별 적립 한도 50만~100만원 미만 100만원 이상 시 GS칼텍스 주유"),
      ).toEqual([]);
    });
  });

  describe("혜택별 월 한도", () => {
    it("여러 표현을 읽고 가장 큰 값을 쓴다", () => {
      expect(parseBenefitMonthlyCap("일 1회, 월2회 제공 - 월 최대 5천원 할인 제공 커피 - 월 최대 3천원 할인 제공")).toBe(5000);
      expect(parseBenefitMonthlyCap("전국 시내버스, 지하철 3% 할인 (캐시백) - 월 1,500원 한도")).toBe(1500);
      expect(parseBenefitMonthlyCap("월 적립한도: 5천 NH포인트")).toBe(5000);
      expect(parseBenefitMonthlyCap("병/의원 3% 할인 - 월 2회, 최대 1만5천원 한도")).toBe(15000);
    });

    it("혜택별 구간 표는 가장 낮은 구간의 한도를 쓴다", () => {
      expect(
        parseBenefitMonthlyCap(
          "학원 5% 청구할인 전월실적 40만원 이상 ~80만원 미만 80만원 이상 ~150만원 미만 150만원 이상 할인율 5% 할인한도 1만원 1만5천원 2만원",
        ),
      ).toBe(10000);
    });

    it("이용 금액 기준(이상·미만)이나 너무 큰 금액은 한도로 읽지 않는다", () => {
      expect(parseBenefitMonthlyCap("전월 이용금액(일시불+할부) 월 할인 한도 30만원 이상 60만원 미만")).toBeNull();
      expect(parseBenefitMonthlyCap("대중교통 캐시백은 월 20만원 캐시백 한도에 포함되지 않습니다.")).toBeNull();
      expect(parseBenefitMonthlyCap("1회 10만원, 월 30만원(할인 전 승인금액 기준)")).toBeNull();
      expect(parseBenefitMonthlyCap("통신요금 자동이체 - 결제금액 기준 월 10만원 한도")).toBeNull();
    });

    it("'이용금액 한도(실제 할인 한도)'처럼 괄호 안에 진짜 할인 한도가 따로 있으면 괄호 안 값을 쓴다", () => {
      // IBK hi 카드(id 781) "패밀리레스토랑" 혜택 원문: 10만원은 할인 대상 이용금액 한도이고, 실제 할인 한도는 괄호 안 1만원.
      expect(parseBenefitMonthlyCap("아웃백, 빕스 10% 할인 - 통합 월 1회, 최대 10만원 한도(최대 1만원 할인한도)")).toBe(10000);
      expect(parseBenefitMonthlyCap("월 1만원 한도(월 5천원 적립한도)")).toBe(5000);
    });

    it("머리말의 '월 최대 X 할인' 상한이 뒤따르는 실적 구간표보다 낮은 실제 한도를 덮어쓰지 않는다", () => {
      // 렌탈 카드(id 951) "렌탈" 혜택 원문: 머리말 2만원은 최고 구간(전월실적 100만원 이상)일 때만 받는 상한이고,
      // 실적 30만원 이상인 사용자는 구간표의 가장 낮은 1만원만 받는다.
      expect(
        parseBenefitMonthlyCap(
          "렌탈요금 월 최대 20,000원 할인 - 월 할인횟수는 1회입니다. - 전월실적 30만원 이상 ~ 70만원 미만 시 월 할인한도 10,000원 - 전월실적 70만원 이상 ~ 100만원 미만 시 월 할인한도 15,000원 - 전월실적 100만원 이상 시 월 할인한도 20,000원",
        ),
      ).toBe(10000);
      // 추가 할인 카드(id 2551) "할인" 혜택 원문: 머리말 2만원 역시 최고 구간 한정 상한.
      expect(
        parseBenefitMonthlyCap(
          "전월실적에 따라 매월 최대 2만원 청구할인 전월실적 및 추가 할인 한도 50만원 이상 5,000원 100만원 이상 10,000원 150만원 이상 15,000원 200만원 이상 20,000원",
        ),
      ).toBe(5000);
    });
  });

  describe("API 응답 → 카탈로그 필드", () => {
    it("전월실적, 통합 한도 구간, 혜택별 한도, 단종 여부를 만든다", () => {
      const fields = extractCardLimits({
        pre_month_money: 300000,
        is_discon: true,
        key_benefit: [
          {
            title: "푸드",
            comment: "패밀리레스토랑, 커피 20% 할인",
            info: "VIPS 20% 청구 할인 - 월 최대 5천원 할인 제공 전월 실적 30만원 이상 50만원 이상 월간 할인 한도 5천원 1만원 - 월간 통합할인한도 이내",
          },
          { title: "통신", comment: "이동통신요금 할인", info: "통신요금 자동이체 - 월 최대 3천원 할인 제공" },
          { title: "유의사항", comment: "", info: "월 최대 9만원 할인" },
        ],
      });
      expect(fields).toEqual({
        discontinued: true,
        spendTiers: [
          { minSpend: 300000, monthlyCap: 5000 },
          { minSpend: 500000, monthlyCap: 10000 },
        ],
        performanceStandard: "전월실적 30만원 / 50만원 이상",
        categoryCaps: { dining: 5000, cafe: 5000, mobile: 3000 },
      });
    });

    it("실적 조건이 없으면 조건 없음으로 표시하고 구간을 만들지 않는다", () => {
      expect(extractCardLimits({ pre_month_money: 0, is_discon: false, key_benefit: [] })).toEqual({
        performanceStandard: "전월실적 조건 없음",
      });
    });

    it("기본 혜택은 조건이 없고 추가 혜택만 실적 구간이 있으면 0원 구간을 앞에 둔다", () => {
      const fields = extractCardLimits({
        pre_month_money: 0,
        key_benefit: [{ title: "할인", info: "통합 월 할인한도 - 전월실적 50만원 이상: 월 5만원 할인한도" }],
      });
      expect(fields.spendTiers).toEqual([
        { minSpend: 0, monthlyCap: 50000 },
        { minSpend: 500000, monthlyCap: 50000 },
      ]);
      expect(fields.performanceStandard).toBe("전월실적 조건 없음 (50만원 이상 시 추가 혜택)");
    });

    it("실적 기준을 모르면 실적 필드를 만들지 않는다", () => {
      expect(extractCardLimits({ pre_month_money: null })).toEqual({});
    });
  });
});
