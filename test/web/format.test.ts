import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { centavos } from "../../src/core/money.ts";
import { formatDay, formatInstant, formatReais } from "../../src/web/format.ts";

describe("writing an amount in reais", () => {
  it.each([
    [0, "R$ 0,00"],
    [5, "R$ 0,05"],
    [50, "R$ 0,50"],
    [100, "R$ 1,00"],
    [999_99, "R$ 999,99"],
    [1_000_00, "R$ 1.000,00"],
    [5_800_00, "R$ 5.800,00"],
    [12_345_67, "R$ 12.345,67"],
    [123_456_78, "R$ 123.456,78"],
    [1_234_567_89, "R$ 1.234.567,89"],
    [-50_00, "-R$ 50,00"],
    [-1_234_56, "-R$ 1.234,56"],
  ])("writes %i centavos as %s", (amount, written) => {
    expect(formatReais(centavos(amount))).toBe(written);
  });

  it("groups thousands with dots and keeps every digit of any amount", () => {
    fc.assert(
      fc.property(fc.integer({ min: -9_999_999_999_99, max: 9_999_999_999_99 }), (amount) => {
        const written = formatReais(centavos(amount));

        expect(written).toMatch(/^-?R\$ (0|[1-9]\d{0,2}(\.\d{3})*),\d{2}$/);
        expect(Number(written.replace(/[^\d]/g, ""))).toBe(Math.abs(amount));
        expect(written.startsWith("-")).toBe(amount < 0);
      }),
    );
  });
});

describe("writing a day and an instant", () => {
  it.each([
    ["2026-01-14", "14/01/2026"],
    ["0001-12-31", "31/12/0001"],
  ])("writes the day %s as %s", (day, written) => {
    expect(formatDay(day)).toBe(written);
  });

  it.each([
    ["2026-01-09T15:05:10Z", "09/01/2026 às 12:05"],
    ["2026-01-10T13:30:00.000Z", "10/01/2026 às 10:30"],
    ["2026-01-10T02:59:59Z", "09/01/2026 às 23:59"],
    ["2026-01-10T03:00:00Z", "10/01/2026 às 00:00"],
    ["2018-11-10T02:00:00Z", "10/11/2018 às 00:00"],
  ])("writes the instant %s as its day and time in São Paulo, %s", (instant, written) => {
    expect(formatInstant(instant)).toBe(written);
  });
});
