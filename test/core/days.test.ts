import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { dayIn, daysBetween, instantsOf, isDay, jobTimeZone } from "../../src/core/days.ts";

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
