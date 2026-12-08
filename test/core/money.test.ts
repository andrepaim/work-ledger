import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { centavos, sum } from "../../src/core/money.ts";

const amount = fc.integer({ min: -1_000_000_00, max: 1_000_000_00 });

describe("accept-money-exact: money is whole centavos", () => {
  it("keeps a whole number of centavos as it is", () => {
    fc.assert(fc.property(fc.maxSafeInteger(), (n) => centavos(n) === n));
  });

  it("admits both ends of the exact range", () => {
    expect(centavos(Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER);
    expect(centavos(Number.MIN_SAFE_INTEGER)).toBe(Number.MIN_SAFE_INTEGER);
  });

  it("refuses a fraction of a centavo", () => {
    const fraction = fc.double({ noNaN: true, noDefaultInfinity: true }).filter((n) => !Number.isInteger(n));
    fc.assert(
      fc.property(fraction, (n) => {
        expect(() => centavos(n)).toThrow(RangeError);
      }),
    );
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])("refuses %s", (n) => {
    expect(() => centavos(n)).toThrow(RangeError);
  });

  it("refuses the first whole number past each end of the exact range", () => {
    expect(() => centavos(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
    expect(() => centavos(Number.MIN_SAFE_INTEGER - 1)).toThrow(RangeError);
  });

  it("names the refused value", () => {
    expect(() => centavos(0.5)).toThrow("0.5 is not a whole number of centavos");
  });

  it("sums nothing to zero", () => {
    expect(sum([])).toBe(0);
  });

  it("sums to the same total as exact integer arithmetic", () => {
    fc.assert(
      fc.property(fc.array(amount), (values) => {
        const exact = values.reduce((total, value) => total + BigInt(value), 0n);
        expect(BigInt(sum(values.map(centavos)))).toBe(exact);
      }),
    );
  });

  it("sums to the same total in any order", () => {
    const shuffled = fc
      .array(amount)
      .chain((values) => fc.tuple(fc.constant(values), fc.shuffledSubarray(values, { minLength: values.length })));
    fc.assert(
      fc.property(shuffled, ([values, reordered]) => {
        expect(sum(reordered.map(centavos))).toBe(sum(values.map(centavos)));
      }),
    );
  });

  it("refuses a total past the exact range rather than rounding it", () => {
    expect(() => sum([centavos(Number.MAX_SAFE_INTEGER), centavos(1)])).toThrow(RangeError);
  });
});
