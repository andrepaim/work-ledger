import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  compareTimes,
  dayAfter,
  dayIn,
  dayOfWeek,
  daysBetween,
  instantsOf,
  isDay,
  jobTimeZone,
  type Preset,
  presetPeriod,
  timeIn,
  timeOf,
} from "../../src/core/days.ts";

// The core may not use `Date`; these tests may, and hold the core's day arithmetic to it. They also read the rules of
// time zones through `Intl`, as the core does, which is how they can tell its arithmetic right from wrong.

const millisecondsInADay = 86_400_000;

/**
 * The days from 1 January 1970 to a day, by `Date`. `Date.UTC` reads the years 0 to 99 as 1900 to 1999, so the year is
 * set on its own.
 */
const epochDay = (year: number, month: number, day: number) =>
  new Date(0).setUTCFullYear(year, month - 1, day) / millisecondsInADay;

/** The `YYYY-MM-DD` form of the day `epoch` days after 1 January 1970, by `Date`. */
const dayAt = (epoch: number) => new Date(epoch * millisecondsInADay).toISOString().slice(0, 10);

/** The last day of a month, by `Date`. */
const lastDayOf = (year: number, month: number) => new Date(new Date(0).setUTCFullYear(year, month, 0)).getUTCDate();

/** A day from year 0 to 9999, as `YYYY-MM-DD`, with its day counted by `Date`. Ends of months come often. */
const someDay = fc
  .record({ year: fc.integer({ min: 0, max: 9999 }), month: fc.integer({ min: 1, max: 12 }), pick: fc.nat(40) })
  .map(({ year, month, pick }) => {
    const last = lastDayOf(year, month);
    const day = pick < 10 ? last - (pick % 3) : 1 + (pick % last);
    return epochDay(year, month, day);
  });

/** The first and the last day a `YYYY-MM-DD` day can be, as epoch days. */
const [firstDay, lastDay] = [epochDay(0, 1, 1), epochDay(9999, 12, 31)];

/** A pair of days, either anywhere or within forty days of each other, as epoch days. */
const somePair = fc.oneof(
  fc.tuple(someDay, someDay),
  fc
    .tuple(someDay, fc.integer({ min: -40, max: 40 }))
    .map(([from, apart]) => [from, Math.min(Math.max(from + apart, firstDay), lastDay)] as const),
);

describe("counting the days between two days", () => {
  it("agrees with Date on any two days from year 0 to 9999, across month ends, year ends and leap days", () => {
    fc.assert(
      fc.property(somePair, ([from, to]) => {
        expect(daysBetween(dayAt(from), dayAt(to))).toBe(to - from);
      }),
      { numRuns: 2000 },
    );
  });

  it.each([
    ["2026-01-09", "2026-01-09", 0],
    ["2026-01-09", "2026-01-14", 5],
    ["2026-01-14", "2026-01-09", -5],
    ["2026-01-09", "2026-01-15", 6],
    ["2026-01-31", "2026-02-01", 1],
    ["2025-12-31", "2026-01-01", 1],
    ["2026-02-28", "2026-03-01", 1],
    ["2024-02-28", "2024-03-01", 2],
    ["1900-02-28", "1900-03-01", 1],
    ["2000-02-28", "2000-03-01", 2],
    ["2100-02-28", "2100-03-01", 1],
    ["0000-02-28", "0000-03-01", 2],
    ["0000-01-01", "9999-12-31", 3_652_424],
  ])("from %s to %s is %i", (from, to, days) => {
    expect(daysBetween(from, to)).toBe(days);
  });

  it.each([
    ["2026-01-09T17:40:01.051Z", "2026-01-14T23:59:59.999Z", 5],
    ["2026-01-09T17:40:01.051Z", "2026-01-15T00:00:00.000Z", 6],
    ["2026-01-09T17:40:01.051Z", "2026-01-04T00:00:00.000Z", -5],
    ["2026-01-09T23:59:59.999Z", "2026-01-10T00:00:00.000Z", 1],
    ["2026-01-09T17:40:01.051Z", "2026-01-09", 0],
  ])("counts an instant as its UTC day: from %s to %s is %i", (from, to, days) => {
    expect(daysBetween(from, to)).toBe(days);
  });
});

describe("counting days from a day", () => {
  it("agrees with Date on any day from year 0 to 9999 and any count that stays within them", () => {
    fc.assert(
      fc.property(somePair, ([from, to]) => {
        expect(dayAfter(dayAt(from), to - from)).toBe(dayAt(to));
      }),
      { numRuns: 2000 },
    );
  });

  it.each([
    ["2026-01-21", -3, "2026-01-18"],
    ["2026-01-21", 3, "2026-01-24"],
    ["2026-01-21", 0, "2026-01-21"],
    ["2026-02-27", 3, "2026-03-02"],
    ["2024-02-27", 3, "2024-03-01"],
    ["2026-01-02", -3, "2025-12-30"],
  ])("from %s, %i days on is %s", (day, count, after) => {
    expect(dayAfter(day, count)).toBe(after);
  });

  it("stops at the first and the last day of the calendar", () => {
    expect(dayAfter("0000-01-02", -3)).toBe("0000-01-01");
    expect(dayAfter("0000-01-04", -3)).toBe("0000-01-01");
    expect(dayAfter("9999-12-30", 3)).toBe("9999-12-31");
    expect(dayAfter("9999-12-28", 3)).toBe("9999-12-31");
  });
});

describe("telling a day of the calendar", () => {
  it("agrees with Date on every day from year 0 to 9999, and on the days that follow the last of a month", () => {
    fc.assert(
      fc.property(
        fc.record({ year: fc.integer({ min: 0, max: 9999 }), month: fc.integer({ min: 1, max: 12 }), day: fc.nat(32) }),
        ({ year, month, day }) => {
          const text = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          expect(isDay(text)).toBe(day >= 1 && day <= lastDayOf(year, month));
        },
      ),
      { numRuns: 2000 },
    );
  });

  it.each([
    "2026-01-01",
    "2026-01-31",
    "2026-02-28",
    "2024-02-29",
    "2000-02-29",
    "2026-03-31",
    "2026-04-30",
    "2026-05-31",
    "2026-06-30",
    "2026-07-31",
    "2026-08-31",
    "2026-09-30",
    "2026-10-31",
    "2026-11-30",
    "2026-12-31",
    "0000-01-01",
    "9999-12-31",
  ])("%s is a day", (text) => {
    expect(isDay(text)).toBe(true);
  });

  it.each([
    "2026-02-29",
    "1900-02-29",
    "2100-02-29",
    "2026-02-30",
    "2026-04-31",
    "2026-06-31",
    "2026-09-31",
    "2026-11-31",
    "2026-01-32",
    "2026-01-00",
    "2026-00-10",
    "2026-13-01",
    "2026-1-14",
    "26-01-14",
    "2026-01-14T00:00:00.000Z",
    "x2026-01-14",
    "2026-01-14 or 2026-01-15",
    "2026/01/14",
    "14/01/2026",
    "２０２６-01-14",
    "",
  ])("%s is not a day", (text) => {
    expect(isDay(text)).toBe(false);
  });
});

/** The day of `zone` that the instant `time`, in milliseconds, falls on, by `Intl`. */
const localDay = (time: number, zone: string) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(time);
  const part = (type: string) => parts.find((each) => each.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
};

/** A day from 1900 to 2100, as `YYYY-MM-DD`, with the day before and the day after it, by `Date`. */
const someRecentDay = fc
  .integer({ min: epochDay(1900, 1, 1), max: epochDay(2100, 12, 31) })
  .map((epoch) => ({ before: dayAt(epoch - 1), day: dayAt(epoch), after: dayAt(epoch + 1) }));

const second = 1000;

describe("accept-period-in-job-time-zone: a period of days of the job's time zone becomes a range of instants", () => {
  it("is in São Paulo, the job's time zone", () => {
    expect(jobTimeZone).toBe("America/Sao_Paulo");
  });

  it.each([
    ["an ordinary day", "2026-01-09", "2026-01-09", "2026-01-09T03:00:00Z", "2026-01-10T03:00:00Z"],
    ["a week", "2026-01-05", "2026-01-11", "2026-01-05T03:00:00Z", "2026-01-12T03:00:00Z"],
    ["a day of summer time, at UTC−2", "2018-11-10", "2018-11-10", "2018-11-10T02:00:00Z", "2018-11-11T02:00:00Z"],
    [
      "the day summer time began, whose midnight never came",
      "2018-11-04",
      "2018-11-04",
      "2018-11-04T03:00:00Z",
      "2018-11-05T02:00:00Z",
    ],
    [
      "the day summer time ended, of 25 hours",
      "2019-02-16",
      "2019-02-16",
      "2019-02-16T02:00:00Z",
      "2019-02-17T03:00:00Z",
    ],
    ["the day after it ended", "2019-02-17", "2019-02-17", "2019-02-17T03:00:00Z", "2019-02-18T03:00:00Z"],
    [
      "a period across the start of summer time",
      "2018-11-01",
      "2018-11-30",
      "2018-11-01T03:00:00Z",
      "2018-12-01T02:00:00Z",
    ],
    [
      "a day of local mean time, at UTC−3:06:28",
      "1900-01-01",
      "1900-01-01",
      "1900-01-01T03:06:28Z",
      "1900-01-02T03:06:28Z",
    ],
    [
      "a period that ends on the last day of a year",
      "2025-12-31",
      "2025-12-31",
      "2025-12-31T03:00:00Z",
      "2026-01-01T03:00:00Z",
    ],
  ])("gives %s in São Paulo, from its first instant to the first of the next day", (_what, from, to, start, end) => {
    expect(instantsOf({ from, to }, jobTimeZone)).toEqual({ ok: true, value: { from: start, to: end } });
  });

  it("starts at the first instant of the first day and ends at the first instant after the last, for any day from 1900 to 2100", () => {
    fc.assert(
      fc.property(someRecentDay, ({ before, day, after }) => {
        const range = instantsOf({ from: day, to: day }, jobTimeZone);
        expect(range.ok).toBe(true);
        const { from, to } = range.ok ? range.value : { from: "", to: "" };
        expect(localDay(Date.parse(from), jobTimeZone)).toBe(day);
        expect(localDay(Date.parse(from) - second, jobTimeZone)).toBe(before);
        expect(localDay(Date.parse(to) - second, jobTimeZone)).toBe(day);
        expect(localDay(Date.parse(to), jobTimeZone)).toBe(after);
        expect(from).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
      }),
      { numRuns: 200 },
    );
  });

  it.each([
    [
      "a midnight that comes twice, taking the first",
      "America/Havana",
      "2018-11-04",
      "2018-11-04T04:00:00Z",
      "2018-11-05T05:00:00Z",
    ],
    [
      "a midnight that never comes, taking the first instant after it",
      "America/Havana",
      "2018-03-11",
      "2018-03-11T05:00:00Z",
      "2018-03-12T04:00:00Z",
    ],
    [
      "a zone ahead of UTC, whose day starts on the UTC day before",
      "Asia/Kolkata",
      "2026-01-09",
      "2026-01-08T18:30:00Z",
      "2026-01-09T18:30:00Z",
    ],
    ["UTC itself", "UTC", "2026-01-09", "2026-01-09T00:00:00Z", "2026-01-10T00:00:00Z"],
  ])("follows the rules of any zone: %s", (_what, zone, day, start, end) => {
    expect(instantsOf({ from: day, to: day }, zone)).toEqual({ ok: true, value: { from: start, to: end } });
  });

  it("writes every day from year 0 to 9999 as its UTC instants, across month ends, year ends and leap days", () => {
    fc.assert(
      fc.property(someDay, (epoch) => {
        fc.pre(epoch < lastDay);
        expect(instantsOf({ from: dayAt(epoch), to: dayAt(epoch) }, "UTC")).toEqual({
          ok: true,
          value: { from: `${dayAt(epoch)}T00:00:00Z`, to: `${dayAt(epoch + 1)}T00:00:00Z` },
        });
      }),
      { numRuns: 300 },
    );
  });

  it.each([
    "0000-01-01",
    "0000-02-29",
    "0000-03-01",
    "0399-12-31",
    "0400-02-29",
    "1600-02-29",
    "1900-02-28",
    "2000-02-29",
    "2000-03-01",
    "2024-02-29",
    "9999-12-30",
  ])("writes %s and the day after it as their UTC instants", (day) => {
    const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    expect(instantsOf({ from: day, to: day }, "UTC")).toEqual({
      ok: true,
      value: { from: `${day}T00:00:00Z`, to: `${next}T00:00:00Z` },
    });
  });

  it.each([
    ["the first", { from: "2026-02-30", to: "2026-03-01" }, "from"],
    ["the last", { from: "2026-03-01", to: "2026-3-02" }, "to"],
    ["either, naming the first", { from: "09/01/2026", to: "" }, "from"],
  ])("refuses a period whose %s day is not one, by its name", (_which, period, field) => {
    expect(instantsOf(period, jobTimeZone)).toEqual({ ok: false, refusal: { reason: "not-a-day", field } });
  });

  it("refuses a period that ends before it starts, and takes one of a single day", () => {
    expect(instantsOf({ from: "2026-01-10", to: "2026-01-09" }, jobTimeZone)).toEqual({
      ok: false,
      refusal: { reason: "period-reversed" },
    });
    expect(instantsOf({ from: "2026-01-10", to: "2026-01-10" }, jobTimeZone).ok).toBe(true);
  });

  it.each([
    ["ends after 9999", { from: "9999-12-31", to: "9999-12-31" }, "America/Sao_Paulo", "to"],
    ["ends at the end of 9999", { from: "9999-12-30", to: "9999-12-31" }, "UTC", "to"],
    ["starts before year 0", { from: "0000-01-01", to: "0000-01-01" }, "Asia/Kolkata", "from"],
  ])("refuses a period whose range %s, which no instant of the calendar can write", (_what, period, zone, field) => {
    expect(instantsOf(period, zone)).toEqual({ ok: false, refusal: { reason: "beyond-the-calendar", field } });
  });
});

describe("telling the day of the job's time zone that an instant falls on", () => {
  it.each([
    ["2026-01-09T16:03:10Z", "2026-01-09"],
    ["2026-01-10T02:59:59Z", "2026-01-09"],
    ["2026-01-10T03:00:00Z", "2026-01-10"],
    ["2026-01-01T01:30:00Z", "2025-12-31"],
    ["2018-11-10T02:00:00Z", "2018-11-10"],
    ["2018-11-10T01:59:59Z", "2018-11-09"],
    ["1900-01-01T03:06:28Z", "1900-01-01"],
    ["1900-01-01T03:06:27Z", "1899-12-31"],
  ])("puts %s on %s in São Paulo", (instant, day) => {
    expect(dayIn(instant, jobTimeZone)).toBe(day);
  });

  it("puts an instant on the UTC day before or after where the zone is behind or ahead of UTC", () => {
    expect(dayIn("2026-01-09T20:00:00Z", "Asia/Kolkata")).toBe("2026-01-10");
    expect(dayIn("2026-01-09T20:00:00Z", "UTC")).toBe("2026-01-09");
  });

  it("agrees with Intl on any whole second from 1900 to 2100", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: Date.UTC(1900, 0, 1) / second, max: Date.UTC(2100, 11, 31) / second }),
        (seconds) => {
          const instant = new Date(seconds * second).toISOString().replace(".000Z", "Z");
          expect(dayIn(instant, jobTimeZone)).toBe(localDay(seconds * second, jobTimeZone));
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe("telling the day of an instant written with milliseconds, as the bank writes it", () => {
  it.each([
    ["2026-01-09T17:40:01.051Z", "2026-01-09"],
    ["2026-01-10T02:59:59.999Z", "2026-01-09"],
    ["2026-01-10T03:00:00.000Z", "2026-01-10"],
    ["2018-11-10T01:59:59.999Z", "2018-11-09"],
  ])("puts %s on %s in São Paulo, the milliseconds never moving it to the next day", (instant, day) => {
    expect(dayIn(instant, jobTimeZone)).toBe(day);
  });

  it("agrees with Intl on any millisecond from 1900 to 2100", () => {
    fc.assert(
      fc.property(fc.integer({ min: Date.UTC(1900, 0, 1), max: Date.UTC(2100, 11, 31) }), (time) => {
        expect(dayIn(new Date(time).toISOString(), jobTimeZone)).toBe(localDay(time, jobTimeZone));
      }),
      { numRuns: 300 },
    );
  });
});

/** The time of day on the wall clock of `zone` at `time`, by `Intl`, as `HH:MM`. */
const localTime = (time: number, zone: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
    time,
  );

describe("telling the time of day of an instant in a time zone", () => {
  it.each([
    ["2026-01-09T15:05:10Z", "12:05"],
    ["2026-01-10T02:59:59Z", "23:59"],
    ["2026-01-10T03:00:00Z", "00:00"],
    ["2026-01-09T13:09:00.999Z", "10:09"],
    ["2018-11-10T02:00:00Z", "00:00"],
    ["1900-01-01T03:06:28Z", "00:00"],
    ["1900-01-01T03:06:27Z", "23:59"],
    ["1900-01-01T04:06:27Z", "00:59"],
  ])("tells %s as %s in São Paulo", (instant, time) => {
    expect(timeIn(instant, jobTimeZone)).toBe(time);
  });

  it("tells the time of an instant where the zone is ahead of UTC, and in UTC", () => {
    expect(timeIn("2026-01-09T20:00:00Z", "Asia/Kolkata")).toBe("01:30");
    expect(timeIn("2026-01-09T20:00:00Z", "UTC")).toBe("20:00");
  });

  it("agrees with Intl on any whole second from 1900 to 2100", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: Date.UTC(1900, 0, 1) / second, max: Date.UTC(2100, 11, 31) / second }),
        (seconds) => {
          const instant = new Date(seconds * second).toISOString().replace(".000Z", "Z");
          expect(timeIn(instant, jobTimeZone)).toBe(localTime(seconds * second, jobTimeZone));
        },
      ),
      { numRuns: 300 },
    );
  });
});

/** The day of the week of a `YYYY-MM-DD` day by `Date`: 0 on Sunday, 1 on Monday. */
const weekdayOf = (day: string) =>
  new Date(
    new Date(0).setUTCFullYear(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))),
  ).getUTCDay();

const presets: readonly Preset[] = ["day", "week", "fortnight", "month"];

describe("telling the day of the week of a day", () => {
  it.each([
    ["2026-01-05", 0],
    ["2026-01-09", 4],
    ["2026-01-11", 6],
    ["2026-12-10", 3],
    ["1970-01-01", 3],
    ["1969-12-29", 0],
    ["1969-12-28", 6],
    ["0000-01-01", 5],
    ["9999-12-31", 4],
  ])("counts %s as %i days after its Monday", (day, count) => {
    expect(dayOfWeek(day)).toBe(count);
  });

  it("counts every day from its Monday, as Date does", () => {
    fc.assert(
      fc.property(someDay, (epoch) => {
        const day = dayAt(epoch);

        expect(dayOfWeek(day)).toBe((weekdayOf(day) + 6) % 7);
      }),
      { numRuns: 1000 },
    );
  });
});

describe("accept-period-presets: the periods the owner picks end today", () => {
  it.each([
    ["day", "2026-01-09", "2026-01-09"],
    ["week", "2026-01-09", "2026-01-05"],
    ["fortnight", "2026-01-09", "2025-12-26"],
    ["month", "2026-01-09", "2026-01-01"],
  ] as const)("on Friday 9 January 2026, the %s starts on %s", (preset, today, from) => {
    expect(presetPeriod(preset, today)).toEqual({ from, to: today });
  });

  it.each([
    ["a Monday, which starts its own week", "2026-01-05", "2026-01-05"],
    ["a Sunday, which ends the week that began six days before", "2026-01-11", "2026-01-05"],
    ["a Tuesday whose Monday is the first of the month", "2026-06-02", "2026-06-01"],
    ["a Sunday whose Monday is in the month before", "2026-03-01", "2026-02-23"],
    ["the Friday that is a year's first day", "2027-01-01", "2026-12-28"],
    ["a Friday after a leap day", "2024-03-01", "2024-02-26"],
    ["a day before 1970, a Wednesday", "1969-12-31", "1969-12-29"],
    ["a Monday before 1970", "1969-12-29", "1969-12-29"],
    ["a Sunday before 1970", "1969-12-28", "1969-12-22"],
  ])("the week of %s starts on its Monday", (_what, today, from) => {
    expect(presetPeriod("week", today)).toEqual({ from, to: today });
  });

  it.each([
    ["into the month before", "2026-02-10", "2026-01-27"],
    ["into the year before", "2026-01-01", "2025-12-18"],
    ["across a leap day", "2024-03-01", "2024-02-16"],
    ["across the end of a February of 28 days", "2026-03-01", "2026-02-15"],
  ])("the fortnight reaches fourteen days back, %s", (_what, today, from) => {
    expect(presetPeriod("fortnight", today)).toEqual({ from, to: today });
  });

  it.each([
    ["the first of a month, alone", "2026-03-01", "2026-03-01"],
    ["a leap day", "2024-02-29", "2024-02-01"],
    ["the last day of a year", "2026-12-31", "2026-12-01"],
  ])("the month of %s starts on its first", (_what, today, from) => {
    expect(presetPeriod("month", today)).toEqual({ from, to: today });
  });

  it.each([
    ["week", "0000-01-01", "0000-01-01"],
    ["week", "0000-01-02", "0000-01-01"],
    ["week", "0000-01-03", "0000-01-03"],
    ["fortnight", "0000-01-14", "0000-01-01"],
    ["fortnight", "0000-01-15", "0000-01-01"],
    ["fortnight", "0000-01-16", "0000-01-02"],
  ] as const)("a %s that would start before year 0 starts on its first day: on %s, from %s", (preset, today, from) => {
    expect(presetPeriod(preset, today)).toEqual({ from, to: today });
  });

  it.each(["2026-02-30", "2026-1-09", "", "today"])(
    "gives %j alone, for every preset, when today is not a day",
    (today) => {
      for (const preset of presets) {
        expect(presetPeriod(preset, today)).toEqual({ from: today, to: today });
      }
    },
  );

  it("always ends today and starts on a real day no later than today: the same day, its Monday, fourteen days back or the first of its month", () => {
    fc.assert(
      fc.property(someDay, fc.constantFrom(...presets), (epoch, preset) => {
        const today = dayAt(epoch);
        const { from, to } = presetPeriod(preset, today);
        const back = daysBetween(from, today);

        expect(to).toBe(today);
        expect(isDay(from)).toBe(true);
        expect(back).toBeGreaterThanOrEqual(0);
        const reach = { day: 0, week: (weekdayOf(today) + 6) % 7, fortnight: 14, month: Number(today.slice(8)) - 1 };
        expect(back).toBe(Math.min(reach[preset], epoch - firstDay));
        if (preset === "week" && back < epoch - firstDay) {
          expect(weekdayOf(from)).toBe(1);
        }
        if (preset === "month") {
          expect(from).toBe(`${today.slice(0, 8)}01`);
        }
      }),
      { numRuns: 1000 },
    );
  });
});

describe("reading the time of an instant written with its offset", () => {
  it.each([
    ["2026-01-10T11:58:41.507112+00:00", 1_768_046_321, "507112"],
    ["2026-01-10T11:58:41.507112Z", 1_768_046_321, "507112"],
    ["2026-01-10T08:58:41.500-03:00", 1_768_046_321, "5"],
    ["2026-01-10T17:28:41+05:30", 1_768_046_321, ""],
    ["2026-01-10T11:58:41.000000+00:00", 1_768_046_321, ""],
    ["2026-01-10T11:58:41.0Z", 1_768_046_321, ""],
    ["2026-01-10T11:58:41.000100Z", 1_768_046_321, "0001"],
    ["1969-12-31T23:59:59.999Z", -1, "999"],
    ["0000-01-01T00:00:00Z", -62_167_219_200, ""],
    ["9999-12-31T23:59:59Z", 253_402_300_799, ""],
    ["2026-01-10T23:59:59+23:59", 1_768_003_259, ""],
    ["2026-01-10T00:00:00-23:59", 1_768_089_540, ""],
  ])("reads %s as %i seconds since 1970 began and the fraction %j", (instant, seconds, fraction) => {
    expect(timeOf(instant)).toEqual({ seconds, fraction });
  });

  it.each([
    "2026-01-10T24:00:00Z",
    "2026-01-10T11:60:00Z",
    "2026-01-10T11:58:60Z",
    "2026-01-10T11:58:41+24:00",
    "2026-01-10T11:58:41-00:60",
    "2026-02-30T11:58:41Z",
    "2026-01-10T11:58:41",
    "2026-01-10T11:58Z",
    "2026-01-10T11:58:41.Z",
    "2026-01-10T11:58:41+0000",
    "2026-01-10 11:58:41+00:00",
    "2026-01-10t11:58:41z",
    "2026-01-10",
    "x2026-01-10T11:58:41Z",
    "2026-01-10T11:58:41Zx",
    "Sat Jan 10 2026",
    "",
  ])("reads %j as no time: not in the form, or a field beyond its range", (instant) => {
    expect(timeOf(instant)).toBeUndefined();
  });

  it("agrees with Date on any millisecond of the wall clock from year 1 to 9998, at any offset", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: new Date(0).setUTCFullYear(1, 0, 1), max: new Date(0).setUTCFullYear(9998, 11, 31) }),
        fc.integer({ min: -(23 * 60 + 59), max: 23 * 60 + 59 }),
        (wall, offset) => {
          const time = wall - offset * 60_000;
          const [hours, minutes] = [Math.floor(Math.abs(offset) / 60), Math.abs(offset) % 60];
          const zone = `${offset < 0 ? "-" : "+"}${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
          const milliseconds = time - Math.floor(time / 1000) * 1000;

          expect(timeOf(`${new Date(wall).toISOString().slice(0, 23)}${zone}`)).toEqual({
            seconds: Math.floor(time / 1000),
            fraction: String(milliseconds).padStart(3, "0").replace(/0+$/, ""),
          });
        },
      ),
      { numRuns: 1000 },
    );
  });

  it.each([
    ["2026-01-10T11:58:41.507112+00:00", "2026-01-10T09:00:00.000-03:00", -1],
    ["2026-01-10T12:00:00.000Z", "2026-01-10T09:00:00-03:00", 0],
    ["2026-01-10T11:58:41.5Z", "2026-01-10T11:58:41.50+00:00", 0],
    ["2026-01-10T11:58:41.5Z", "2026-01-10T11:58:41.507112Z", -1],
    ["2026-01-10T11:58:41.51Z", "2026-01-10T11:58:41.507112Z", 1],
    ["2026-01-10T11:58:41Z", "2026-01-10T11:58:41.000001Z", -1],
    ["2026-01-10T11:58:42Z", "2026-01-10T11:58:41.999999Z", 1],
    ["1969-12-31T23:59:59.9Z", "1970-01-01T00:00:00Z", -1],
  ])("puts %s before, with or after %s: %i", (left, right, order) => {
    const [one, other] = [timeOf(left), timeOf(right)];
    if (one === undefined || other === undefined) {
      throw new Error("both are times");
    }
    expect(Math.sign(compareTimes(one, other))).toBe(order);
    expect(Math.sign(compareTimes(other, one))).toBe(-order || 0);
  });

  it("orders any two times as Date does, to the millisecond", () => {
    const someTime = fc.integer({ min: Date.UTC(1900, 0, 1), max: Date.UTC(2100, 11, 31) });
    fc.assert(
      fc.property(someTime, someTime, (left, right) => {
        const [one, other] = [timeOf(new Date(left).toISOString()), timeOf(new Date(right).toISOString())];
        if (one === undefined || other === undefined) {
          throw new Error("both are times");
        }
        expect(Math.sign(compareTimes(one, other))).toBe(Math.sign(left - right));
      }),
      { numRuns: 500 },
    );
  });
});
