import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { daysBetween, isDay } from "../../src/core/days.ts";

// The core may not use `Date`; these tests may, and hold the core's day arithmetic to it.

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
