import { describe, expect, it } from "vitest";
import type { CatalogEntry } from "@/types/catalog";
import type { MyCardMeta } from "@/lib/my-cards/myCardMeta";
import { buildCalendarEvents, buildIcs, type CalendarEvent } from "@/lib/my-cards/calendarExport";
import { summarizeMyCards } from "@/lib/my-cards/myCardsSummary";
import { getPerformanceDdayInfo } from "@/lib/my-cards/performanceDday";

const entry = (sourceId: number, patch: Partial<CatalogEntry> = {}): CatalogEntry => ({
  sourceId,
  sourceUrl: "",
  name: `카드${sourceId}`,
  issuer: "테스트",
  category: "신용",
  annualFee: 30000,
  performanceStandard: "전월 30만원 이상",
  ...patch,
});

/** 화면과 같은 계산(summarizeMyCards)으로 상태를 만든 뒤 일정을 모읍니다. */
function eventsFor(
  entries: CatalogEntry[],
  now: Date,
  { meta = {}, spend = 100000 }: { meta?: Record<number, MyCardMeta>; spend?: number } = {},
) {
  const { statusById } = summarizeMyCards(entries, {
    spendOf: () => undefined,
    defaultSpend: spend,
    metaOf: (id) => meta[id] ?? {},
    currentDate: now,
  });
  return { statusById, events: buildCalendarEvents(entries, statusById, now) };
}

const event = (patch: Partial<CalendarEvent> = {}): CalendarEvent => ({
  kind: "annualFee",
  uid: "annual-fee-1@card-recommend",
  date: "2027-03-01",
  summary: "카드 연회비 청구일",
  description: "설명",
  rrule: "FREQ=YEARLY",
  alarms: [],
  ...patch,
});

const unfold = (ics: string) => ics.replaceAll("\r\n ", "");
const now = new Date(2027, 0, 15, 9, 0);

describe("buildCalendarEvents - 화면과 같은 날짜", () => {
  it("연회비 청구일은 화면의 D-Day와 같은 날짜로 매년 반복하고, 미리 알림을 넣는다", () => {
    const { statusById, events } = eventsFor([entry(1)], now, { meta: { 1: { annualFeeMonth: 3 } }, spend: 500000 });
    const dday = statusById.get(1)!.renewal.annualFeeDday!;

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: "annualFee", date: "2027-03-01", rrule: "FREQ=YEARLY" });
    expect(events[0].date).toBe(dday.nextBillingDate);
    expect(events[0].alarms).toEqual(["-P29DT15H", "-P6DT15H"]);
    expect(events[0].description).toContain("연회비 30,000원");
  });

  it.each([
    ["월초", new Date(2027, 0, 1, 0, 30), "2027-01-31"],
    ["말일 당일 밤", new Date(2027, 0, 31, 23, 30), "2027-01-31"],
    ["30일까지인 달", new Date(2027, 3, 30), "2027-04-30"],
    ["평년 2월", new Date(2027, 1, 10), "2027-02-28"],
    ["윤년 2월", new Date(2028, 1, 10), "2028-02-29"],
    ["윤년 2월 29일 당일", new Date(2028, 1, 29, 0, 10), "2028-02-29"],
    ["연말", new Date(2027, 11, 31, 23, 59), "2027-12-31"],
  ])("실적 마감일은 화면의 말일 D-Day와 같은 날이다: %s", (_, date, expected) => {
    const { events } = eventsFor([entry(1)], date);

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: "performance", date: expected, rrule: "FREQ=MONTHLY;BYMONTHDAY=-1" });
    const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    expect((Date.parse(events[0].date) - today) / 86_400_000).toBe(getPerformanceDdayInfo(1, undefined, date).dDay);
  });

  it.each([
    ["청구월 1일 당일", new Date(2027, 2, 1, 23, 30), 3, "2027-03-01"],
    ["청구월이 지난 뒤", new Date(2027, 2, 2, 0, 10), 3, "2028-03-01"],
    ["연말에 1월 청구", new Date(2027, 11, 31, 23, 59), 1, "2028-01-01"],
    ["윤년 2월 29일에 3월 청구", new Date(2028, 1, 29), 3, "2028-03-01"],
  ])("연회비 청구일 경계: %s", (_, date, annualFeeMonth, expected) => {
    const { events } = eventsFor([entry(1)], date, { meta: { 1: { annualFeeMonth } }, spend: 500000 });
    expect(events.map((e) => e.date)).toEqual([expected]);
  });
});

describe("buildCalendarEvents - 내보낼 카드 고르기", () => {
  it("청구월이 없거나 연회비가 없는 카드는 연회비 일정에서 뺀다", () => {
    const { events } = eventsFor([entry(1), entry(2, { annualFee: 0 }), entry(3)], now, {
      meta: { 2: { annualFeeMonth: 5 }, 3: { annualFeeMonth: 5 } },
      spend: 500000,
    });
    expect(events.map((e) => e.uid)).toEqual(["annual-fee-3@card-recommend"]);
  });

  it("화면에 말일 D-Day가 없는 카드(실적 조건 없음, 최고 구간 달성)는 실적 일정에서 뺀다", () => {
    const cards = [
      entry(1, { performanceStandard: "조건없음" }),
      entry(2, { performanceStandard: "전월 30만원 이상" }),
      entry(3, { performanceStandard: "30만/70만" }),
    ];
    const { events } = eventsFor(cards, now, { spend: 500000 });
    expect(events.map((e) => e.uid)).toEqual(["performance-3@card-recommend"]);
    expect(events[0].description).toContain("실적 구간 300,000원 / 700,000원");
  });

  it("실적 기준을 확인하지 못한 카드는 화면과 같은 안내를 설명에 넣는다", () => {
    const { events } = eventsFor([entry(1, { performanceStandard: undefined }), entry(2)], now);
    expect(events[0].description).toContain("카드사 기준 미확인 · 일반 구간 예시");
    expect(events[1].description).not.toContain("카드사 기준 미확인");
  });

  it("내보낼 일정이 없으면 빈 목록이다", () => {
    expect(eventsFor([entry(1)], now, { spend: 500000 }).events).toEqual([]);
    expect(eventsFor([], now).events).toEqual([]);
  });

  it("다음 달이나 이듬해에 다시 내보내도 UID는 그대로이고 겹치지 않는다", () => {
    const meta = { 1: { annualFeeMonth: 3 }, 2: { annualFeeMonth: 3 } };
    const uids = (date: Date) => eventsFor([entry(1), entry(2)], date, { meta }).events.map((e) => e.uid);
    const first = uids(now);
    expect(new Set(first).size).toBe(4);
    expect(uids(new Date(2028, 5, 1))).toEqual(first);
  });
});

describe("buildIcs - RFC 5545 형식", () => {
  it("종일 일정, DTSTAMP, 반복, 알림을 정해진 순서로 쓴다", () => {
    const ics = buildIcs([event({ alarms: ["-P6DT15H"] })], new Date(Date.UTC(2027, 0, 15, 0, 5, 9, 123)));
    expect(ics).toBe(
      [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//card-recommend//my-cards//KO",
        "CALSCALE:GREGORIAN",
        "BEGIN:VEVENT",
        "UID:annual-fee-1@card-recommend",
        "DTSTAMP:20270115T000509Z",
        "DTSTART;VALUE=DATE:20270301",
        "DTEND;VALUE=DATE:20270302",
        "RRULE:FREQ=YEARLY",
        "SUMMARY:카드 연회비 청구일",
        "DESCRIPTION:설명",
        "TRANSP:TRANSPARENT",
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        "TRIGGER:-P6DT15H",
        "DESCRIPTION:카드 연회비 청구일",
        "END:VALARM",
        "END:VEVENT",
        "END:VCALENDAR",
        "",
      ].join("\r\n"),
    );
  });

  it.each([
    ["2027-01-31", "20270201"],
    ["2027-02-28", "20270301"],
    ["2028-02-28", "20280229"],
    ["2028-02-29", "20280301"],
    ["2027-12-31", "20280101"],
  ])("종료일은 다음 날이다: %s", (date, dtend) => {
    expect(buildIcs([event({ date })], now)).toContain(`DTEND;VALUE=DATE:${dtend}\r\n`);
  });

  it("쉼표, 세미콜론, 역슬래시, 줄바꿈을 이스케이프한다", () => {
    const ics = buildIcs([event({ summary: "Dear, Shopper; A\\B", description: "첫 줄\n둘째 줄\r\n셋째 줄" })], now);
    expect(ics).toContain("SUMMARY:Dear\\, Shopper\\; A\\\\B\r\n");
    expect(ics).toContain("DESCRIPTION:첫 줄\\n둘째 줄\\n셋째 줄\r\n");
  });

  it("모든 줄을 75옥텟 이하로 접고, 펼치면 한글과 이모지가 그대로다", () => {
    // 앞 글자 수를 바꿔 가며 여러 바이트 글자가 75옥텟 경계에 걸리는 모든 경우를 만듭니다.
    for (let pad = 0; pad < 8; pad++) {
      const summary = `${"a".repeat(pad)}${"가나다💳".repeat(20)}`;
      const ics = buildIcs([event({ summary })], now);

      for (const line of ics.split("\r\n")) {
        expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
        expect(line.isWellFormed()).toBe(true);
      }
      expect(unfold(ics)).toContain(`SUMMARY:${summary}\r\n`);
    }
  });

  it("줄바꿈은 CRLF만 쓴다", () => {
    const ics = buildIcs([event({ description: "긴 설명 ".repeat(30) })], now);
    expect(ics.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
});
