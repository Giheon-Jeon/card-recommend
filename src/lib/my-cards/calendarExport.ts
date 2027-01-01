import type { CatalogEntry } from "@/types/catalog";
import type { MyCardStatus } from "@/lib/my-cards/myCardsSummary";
import { hasConfirmedPerformanceStandard, needsMoreSpend } from "@/lib/catalog/performanceTracker";
import { calculateRemainingDaysInMonth } from "@/lib/my-cards/performanceDday";
import { downloadTextFile, toDateKey } from "@/lib/download";
import { formatWon } from "@/lib/format";

/**
 * 내 카드의 연회비 청구일과 실적 마감일을 캘린더 파일(.ics, RFC 5545)로 만듭니다.
 * 날짜는 화면의 D-Day와 같은 계산 결과를 쓰고, 시간대에 따라 하루 밀리지 않도록 종일 일정(VALUE=DATE)으로 만듭니다.
 */

export type CalendarEventKind = "annualFee" | "performance";

export interface CalendarEvent {
  kind: CalendarEventKind;
  /** 카드와 일정 종류로 정하는 고정 ID. 다시 가져오면 새로 생기지 않고 갱신됩니다. */
  uid: string;
  /** 첫 일정 날짜 (YYYY-MM-DD) */
  date: string;
  summary: string;
  description: string;
  rrule: string;
  /** 일정 시작(0시) 기준 미리 알림 시점 */
  alarms: string[];
}

/**
 * 연회비 청구 전 미리 알림: 30일 전(화면이 청구 임박으로 표시하기 시작하는 날)과 7일 전.
 * 종일 일정은 0시에 시작하므로, 자정이 아니라 그날 오전 9시에 울리도록 15시간을 덜 뺍니다.
 */
const ANNUAL_FEE_ALARMS = ["-P29DT15H", "-P6DT15H"];

const MS_PER_DAY = 86_400_000;
const addDays = (dateKey: string, days: number) =>
  new Date(Date.parse(dateKey) + days * MS_PER_DAY).toISOString().slice(0, 10);

/**
 * 내 카드에서 내보낼 일정을 모읍니다. 화면에 D-Day가 보이는 카드만 넣습니다.
 * - 연회비: 연회비가 있고 청구월을 정한 카드. 청구월은 해마다 돌아오므로 매년 반복합니다.
 * - 실적: 월 사용액으로 다음 실적 구간을 못 채우는 카드. 실적은 달마다 말일에 마감되므로 매월 말일(BYMONTHDAY=-1)에 반복합니다.
 */
export function buildCalendarEvents(
  entries: CatalogEntry[],
  statusById: ReadonlyMap<number, MyCardStatus>,
  now: Date,
): CalendarEvent[] {
  const deadline = addDays(toDateKey(now), calculateRemainingDaysInMonth(now).dDay);
  const annualFees: CalendarEvent[] = [];
  const performances: CalendarEvent[] = [];

  for (const entry of entries) {
    const status = statusById.get(entry.sourceId);
    if (!status) continue;
    const { renewal, progress } = status;

    if (renewal.annualFeeDday && renewal.annualFee > 0) {
      const { annualFeeMonth, nextBillingDate } = renewal.annualFeeDday;
      annualFees.push({
        kind: "annualFee",
        uid: `annual-fee-${entry.sourceId}@card-recommend`,
        date: nextBillingDate,
        summary: `${entry.name} 연회비 청구일`,
        description: [
          `연회비 ${formatWon(renewal.annualFee)}`,
          `청구월(${annualFeeMonth}월) 1일 기준이며, 실제 청구일은 카드사에서 확인하세요.`,
          "청구 전에 카드를 유지할지 해지할지 확인하세요.",
        ].join("\n"),
        rrule: "FREQ=YEARLY",
        alarms: ANNUAL_FEE_ALARMS,
      });
    }

    if (needsMoreSpend(progress)) {
      performances.push({
        kind: "performance",
        uid: `performance-${entry.sourceId}@card-recommend`,
        date: deadline,
        summary: `${entry.name} 실적 마감일`,
        description: [
          `실적 구간 ${progress.tiers.filter((tier) => tier > 0).map(formatWon).join(" / ")}`,
          ...(hasConfirmedPerformanceStandard(entry.performanceStandard) ? [] : ["카드사 기준 미확인 · 일반 구간 예시"]),
          "매월 말일 기준이며, 실적 집계 기간은 카드사에서 확인하세요.",
        ].join("\n"),
        rrule: "FREQ=MONTHLY;BYMONTHDAY=-1",
        alarms: [],
      });
    }
  }
  return [...annualFees, ...performances];
}

/** TEXT 값에서 역슬래시·세미콜론·쉼표·줄바꿈을 이스케이프합니다. */
function escapeText(text: string): string {
  return text.replace(/[\\;,]/g, "\\$&").replace(/\r\n|\r|\n/g, "\\n");
}

const MAX_LINE_OCTETS = 75;
const encoder = new TextEncoder();

/** 한 줄이 75옥텟을 넘으면 접습니다. 글자 단위로 세어 한글 같은 여러 바이트 글자가 중간에 끊기지 않습니다. */
function foldLine(line: string): string {
  let folded = "";
  let octets = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (octets + size > MAX_LINE_OCTETS) {
      folded += "\r\n ";
      octets = 1; // 이어지는 줄 맨 앞의 공백도 길이에 들어갑니다.
    }
    folded += char;
    octets += size;
  }
  return folded;
}

const toIcsDate = (dateKey: string) => dateKey.replaceAll("-", "");
const toIcsTimestamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d+/g, "");

/** 일정 목록을 iCalendar 문서로 만듭니다. */
export function buildIcs(events: CalendarEvent[], now: Date): string {
  const dtstamp = toIcsTimestamp(now);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//card-recommend//my-cards//KO",
    "CALSCALE:GREGORIAN",
    ...events.flatMap((event) => [
      "BEGIN:VEVENT",
      `UID:${event.uid}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${toIcsDate(event.date)}`,
      `DTEND;VALUE=DATE:${toIcsDate(addDays(event.date, 1))}`,
      `RRULE:${event.rrule}`,
      `SUMMARY:${escapeText(event.summary)}`,
      `DESCRIPTION:${escapeText(event.description)}`,
      "TRANSP:TRANSPARENT",
      ...event.alarms.flatMap((trigger) => [
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `TRIGGER:${trigger}`,
        `DESCRIPTION:${escapeText(event.summary)}`,
        "END:VALARM",
      ]),
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return lines.map((line) => `${foldLine(line)}\r\n`).join("");
}

export function downloadCalendar(events: CalendarEvent[], now: Date) {
  downloadTextFile(`my-cards-calendar-${toDateKey(now)}.ics`, buildIcs(events, now), "text/calendar;charset=utf-8;");
}
