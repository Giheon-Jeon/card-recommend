import { describe, it, expect } from "vitest";
import { extractCardLimits } from "@/lib/catalog/cardLimitParser";

/**
 * [특성화 테스트] extractCardLimits (src/lib/catalog/cardLimitParser.ts:226-270)
 *
 * 목적: 리팩터링 보고서(1-B) 기준 "단종 플래그, 구간 투표/병합, 실적 문구 생성, 카테고리 한도 집계"
 * 4가지 책임이 한 함수에 섞여 있어 분리를 보류한 함수. 현재 산출값을 있는 그대로 고정한다.
 * 기존 tests/lib/cardLimitParser.test.ts(이동 전 경로)가 이미 다수의 정상 케이스를 다루므로,
 * 여기서는 기존 테스트가 다루지 않은 경계·예외 입력만 추가한다.
 */
describe("extractCardLimits 특성화 테스트 (경계 케이스)", () => {
  it("입력이 빈 객체이면 아무 필드도 만들지 않는다", () => {
    expect(extractCardLimits({})).toEqual({});
  });

  it("key_benefit이 undefined/null이어도 에러 없이 빈 필드를 반환한다", () => {
    expect(extractCardLimits({ key_benefit: null })).toEqual({});
    expect(extractCardLimits({ key_benefit: undefined })).toEqual({});
  });

  it("pre_month_money가 음수이면 실적 기준을 모르는 것으로 취급해 performanceStandard를 만들지 않는다", () => {
    expect(extractCardLimits({ pre_month_money: -1 })).toEqual({});
  });

  it("pre_month_money가 0이 아닌 양수이고 구간 표를 전혀 못 읽으면, 단일 기준 구간(한도 없음)만 만든다", () => {
    // tierSets이 비어 [...tierSets.values()].sort(...)[0]이 undefined가 되어 `?.tiers ?? []`로 빈 배열이 되고,
    // base > 0이므로 `tiers = [{ minSpend: base }]`로 한도 없는 단일 구간을 만든다.
    const fields = extractCardLimits({ pre_month_money: 200000, key_benefit: [] });
    expect(fields).toEqual({
      spendTiers: [{ minSpend: 200000 }],
      performanceStandard: "전월실적 20만원 이상",
    });
  });

  it("is_discon이 false이면 discontinued 필드를 아예 만들지 않는다 (true일 때만 필드 생성)", () => {
    const fields = extractCardLimits({ is_discon: false, pre_month_money: 0, key_benefit: [] });
    expect(fields.discontinued).toBeUndefined();
    expect(fields).toEqual({ performanceStandard: "전월실적 조건 없음" });
  });

  it("같은 통합 한도 표가 여러 혜택에 반복되면, 더 많이 나온(동률이면 구간이 더 많은) 표를 선택한다", () => {
    const repeated = "통합 할인한도 - 전월실적 30만원 이상: 월 1만원 통합할인한도";
    const fields = extractCardLimits({
      pre_month_money: 300000,
      key_benefit: [
        { title: "A", info: repeated },
        { title: "B", info: repeated },
        {
          title: "C",
          info: "통합 할인한도 - 전월실적 50만원 이상: 월 2만원 통합할인한도 - 전월실적 100만원 이상: 월 3만원 통합할인한도",
        },
      ],
    });
    // repeated 표가 2번, C의 표(구간 2개)가 1번 나오지만 count(2>1)가 우선이므로 repeated 표가 선택된다.
    expect(fields.spendTiers).toEqual([{ minSpend: 300000, monthlyCap: 10000 }]);
  });

  it("서로 다른 통합 한도 표가 각각 한 번씩만(동률) 나오면, 구간이 더 많은 표를 선택한다", () => {
    const fields = extractCardLimits({
      pre_month_money: 300000,
      key_benefit: [
        { title: "A", info: "통합 할인한도 - 전월실적 30만원 이상: 월 1만원 통합할인한도" },
        {
          title: "B",
          info: "통합 할인한도 - 전월실적 50만원 이상: 월 2만원 통합할인한도 - 전월실적 100만원 이상: 월 3만원 통합할인한도",
        },
      ],
    });
    expect(fields.spendTiers).toEqual([
      { minSpend: 300000, monthlyCap: 20000 },
      { minSpend: 500000, monthlyCap: 20000 },
      { minSpend: 1000000, monthlyCap: 30000 },
    ]);
  });

  it("유의사항(title에 '유의사항' 포함) 혜택은 카테고리별 한도 집계에서는 제외되지만 통합 한도 탐색 대상에는 포함된다", () => {
    const fields = extractCardLimits({
      pre_month_money: 0,
      key_benefit: [
        { title: "유의사항", info: "통합 할인한도 - 전월실적 30만원 이상: 월 1만원 통합할인한도" },
      ],
    });
    // base(0)가 표의 첫 구간(30만원)보다 낮으므로 0원 구간이 같은 한도로 앞에 추가된다.
    expect(fields.spendTiers).toEqual([
      { minSpend: 0, monthlyCap: 10000 },
      { minSpend: 300000, monthlyCap: 10000 },
    ]);
    // 유의사항 혜택 자체는 혜택별(카테고리) 한도 집계 대상이 아니므로 categoryCaps는 생기지 않는다.
    expect(fields.categoryCaps).toBeUndefined();
  });

  it("여러 혜택이 같은 카테고리에 걸리면 그 카테고리의 한도는 가장 큰 값으로 집계된다", () => {
    const fields = extractCardLimits({
      pre_month_money: 0,
      key_benefit: [
        { title: "카페1", comment: "스타벅스 할인", info: "월 최대 3천원 할인" },
        { title: "카페2", comment: "커피 할인", info: "월 최대 7천원 할인" },
      ],
    });
    expect(fields.categoryCaps).toEqual({ cafe: 7000 });
  });

  it("key_benefit의 title/comment/info가 모두 빈 문자열이거나 없으면 카테고리 매칭 없이 한도도 만들지 않는다", () => {
    const fields = extractCardLimits({
      pre_month_money: 0,
      key_benefit: [{}],
    });
    expect(fields).toEqual({ performanceStandard: "전월실적 조건 없음" });
  });

  it("base(기본 실적)가 통합 한도 표의 첫 구간보다 낮으면 첫 구간의 한도를 그대로 쓰는 0 이상 구간을 앞에 추가한다", () => {
    const fields = extractCardLimits({
      pre_month_money: 100000,
      key_benefit: [{ title: "A", info: "통합 할인한도 - 전월실적 30만원 이상: 월 1만원 통합할인한도" }],
    });
    expect(fields.spendTiers).toEqual([
      { minSpend: 100000, monthlyCap: 10000 },
      { minSpend: 300000, monthlyCap: 10000 },
    ]);
  });

  it("base가 통합 한도 표의 첫 구간보다 크거나 같으면 구간을 추가하지 않는다", () => {
    const fields = extractCardLimits({
      pre_month_money: 500000,
      key_benefit: [{ title: "A", info: "통합 할인한도 - 전월실적 30만원 이상: 월 1만원 통합할인한도" }],
    });
    expect(fields.spendTiers).toEqual([{ minSpend: 300000, monthlyCap: 10000 }]);
  });
});
