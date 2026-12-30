import { describe, it, expect } from "vitest";
import { parseTextLocally } from "@/lib/importer/importerParser";

/**
 * [특성화 테스트] parseTextLocally (src/lib/importer/importerParser.ts:31-223)
 *
 * 목적: 리팩터링 보고서(1-B) 기준 "줄 분리 → 금액 추출 → 가맹점 정제 → 카테고리 분류"
 * 4가지 책임이 한 함수에 섞여 있어 분리를 보류한 함수. 현재 동작을 있는 그대로 고정해
 * 추후 내부 변수/클로저를 재배치하는 리팩터링이 동작을 바꾸지 않았음을 검증할 수 있게 한다.
 * 옳고 그름을 판단하지 않고, 현재 산출값을 그대로 단언한다.
 */
describe("parseTextLocally 특성화 테스트", () => {
  describe("입력 자체의 경계값", () => {
    it("빈 문자열 입력 시 빈 배열을 반환한다", () => {
      expect(parseTextLocally("")).toEqual([]);
    });

    it("공백/개행만 있는 입력은 빈 배열을 반환한다", () => {
      expect(parseTextLocally("   \n\n   \t  \n")).toEqual([]);
    });

    it("100원 미만 금액은 날짜/시간 오인 방지를 위해 금액으로 인정하지 않아 결과에서 제외된다", () => {
      expect(parseTextLocally("스타벅스 99원")).toEqual([]);
      // 99원은 제외되지만 100원은 금액으로 인정되어 결과에 포함된다 (경계값)
      expect(parseTextLocally("스타벅스 100원")).toHaveLength(1);
    });

    it("customRules를 명시적으로 빈 배열로 넘기면 getStoredMerchantRules()를 호출하지 않고 빈 규칙으로 동작한다", () => {
      const result = parseTextLocally("GS25강남역점 4,500원", []);
      expect(result).toEqual([{ merchant: "GS25강남역점", amount: 4500, category: "convenience" }]);
    });
  });

  describe("금액 후보가 여럿일 때 승인 키워드 근접도로 선택 (현재 동작 고정)", () => {
    it("승인 키워드가 첫 번째 금액에 바로 붙어 있으면, 기본값(마지막 후보)이 아닌 키워드에 더 가까운 금액을 선택한다", () => {
      // 두 금액 모두 '원' 접미사가 있어 wonAmounts 후보군에 포함되고, candidateAmounts.length > 1 분기로 진입한다.
      // '결제' 키워드가 11,000원 바로 뒤에 붙어 있어 거리 0, 3,000원과는 거리가 더 크므로 11,000원이 선택된다.
      // (분기 없이 마지막 후보를 그대로 썼다면 3,000원이 선택되었을 것 — 이 테스트가 그 분기를 고정한다)
      const [item] = parseTextLocally("11,000원 결제 스타벅스 나머지 3,000원");
      expect(item.amount).toBe(11000);
    });

    it("승인 키워드가 없으면(approvalSpans가 비어 있으면) 후보 중 마지막 금액을 그대로 선택한다", () => {
      const [item] = parseTextLocally("11,000원 스타벅스 나머지 3,000원");
      expect(item.amount).toBe(3000);
    });

    it("'원' 접미사가 없는 숫자만 있을 때도 승인 키워드 근접 금액을 선택한다 (wonAmounts가 비어 전체 amounts가 후보)", () => {
      const [item] = parseTextLocally("11000 결제 스타벅스 나머지 3000");
      expect(item.amount).toBe(11000);
    });

    it("승인 키워드가 두 번째 금액에 더 가까우면 두 번째 금액을 선택한다", () => {
      const [item] = parseTextLocally("11,000원 스타벅스 나머지 결제 3,000원");
      expect(item.amount).toBe(3000);
    });
  });

  describe("금액 제외 규칙", () => {
    it("'(1234)'처럼 괄호 안에 '원' 접미사 없는 숫자(카드 뒷자리 등)는 금액 후보에서 제외된다", () => {
      const [item] = parseTextLocally("신한카드(1234) 스타벅스 5,500원");
      expect(item.amount).toBe(5500);
      expect(item.merchant).toBe("스타벅스");
    });

    it("괄호 안이어도 '원' 접미사가 있으면 금액 후보에서 제외되지 않는다", () => {
      const result = parseTextLocally("스타벅스 (5500원) 결제");
      expect(result).toHaveLength(1);
      expect(result[0].amount).toBe(5500);
    });
  });

  describe("가맹점명 추정: beforeTokens/afterTokens 우선순위 (현재 동작 고정)", () => {
    it("afterTokens 중 커스텀 룰/KEYWORD_MAP에 매칭되는 토큰이 있으면 beforeTokens보다 우선한다", () => {
      const [item] = parseTextLocally("전기헌 12,000원 스타벅스");
      expect(item.merchant).toBe("스타벅스");
    });

    it("beforeTokens 후보가 '카드'로 끝나 카드/승인 헤더로 판단되면, 매칭 실패 시 afterTokens의 첫 토큰을 가맹점으로 쓴다", () => {
      const result = parseTextLocally("신한카드 5,000원 영수증내역");
      expect(result).toHaveLength(1);
      expect(result[0].merchant).toBe("영수증내역");
    });

    it("beforeTokens 후보가 '*'를 포함하면(마스킹된 카드번호 등) 카드/사람 헤더로 간주해 afterTokens를 우선한다", () => {
      const result = parseTextLocally("1234-56**-****-7890 5,000원 모르는가게");
      expect(result).toHaveLength(1);
      expect(result[0].merchant).toBe("모르는가게");
    });

    it("beforeTokens도 afterTokens도 모두 없으면 '기타 가맹점'으로 남는다", () => {
      const [item] = parseTextLocally("5,000원");
      expect(item.merchant).toBe("기타 가맹점");
    });

    it("beforeTokens가 비어 있고(금액이 줄 맨 앞) afterTokens에 매칭되는 키워드가 없으면 afterTokens의 첫 토큰을 가맹점으로 쓴다", () => {
      const [item] = parseTextLocally("5,000원 생수");
      expect(item.merchant).toBe("생수");
      expect(item.category).toBe("etc");
    });

    it("beforeTokens만 있고 카드/사람 헤더 패턴이 아니면 beforeTokens의 마지막 토큰을 가맹점으로 쓴다", () => {
      const [item] = parseTextLocally("전기헌 스타벅스 12,000원");
      expect(item.merchant).toBe("스타벅스");
    });

    it("이름 뒤 '님/고객님/회원님'으로 끝나는 beforeTokens 후보도 카드/사람 헤더로 간주해 afterTokens를 우선한다", () => {
      const result = parseTextLocally("홍길동님 5,000원 모르는가게");
      expect(result).toHaveLength(1);
      expect(result[0].merchant).toBe("모르는가게");
    });
  });

  describe("카테고리 매칭: merchant 매칭 실패 시 line 전체로 재시도 (현재 동작 고정)", () => {
    it("추정된 merchant 문자열 자체는 카테고리 키워드와 매칭되지 않아도, 원본 line 전체에 키워드가 있으면 그 카테고리로 분류한다", () => {
      // beforeTokens의 마지막 토큰("들러서")이 merchant로 선택되어 그 자체로는 어떤 카테고리와도 매칭되지 않지만,
      // line 전체에는 '스타벅스'가 포함되어 있어 2순위 매칭(line 전체 재시도)에서 cafe로 분류된다.
      const [item] = parseTextLocally("스타벅스 들러서 결제 5,000원 영수증");
      expect(item.merchant).toBe("들러서");
      expect(item.category).toBe("cafe");
    });

    it("merchant와 line 어느 쪽에도 매칭되는 키워드가 없으면 'etc'로 분류한다", () => {
      const [item] = parseTextLocally("알수없는상점 5,000원");
      expect(item.category).toBe("etc");
    });
  });

  describe("커스텀 가맹점 룰 우선순위 (Issue #85)", () => {
    it("커스텀 룰이 merchant에 매칭되면 KEYWORD_MAP보다 우선 적용된다", () => {
      const result = parseTextLocally("스타벅스 5,000원", [
        { id: "r1", keyword: "스타벅스", category: "dining", priority: 1, createdAt: Date.now() },
      ]);
      expect(result[0].category).toBe("dining");
    });

    it("커스텀 룰이 merchant에는 매칭되지 않지만 line 전체에는 매칭되면 그 규칙이 적용된다", () => {
      const result = parseTextLocally("특이한상점명 야식 주문 5,000원", [
        { id: "r1", keyword: "야식", category: "dining", priority: 1, createdAt: Date.now() },
      ]);
      expect(result[0].category).toBe("dining");
    });
  });

  describe("여러 줄 및 혼합 처리", () => {
    it("빈 줄과 공백 줄은 건너뛰고 유효한 줄만 파싱한다", () => {
      const text = "\n\n   \nGS25강남역점 4,500원\n   \n쿠팡 42,900원\n";
      const result = parseTextLocally(text);
      expect(result).toHaveLength(2);
    });
  });
});
