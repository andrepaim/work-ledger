import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { centavos } from "../../src/core/money.ts";
import { formatReais } from "../../src/web/format.ts";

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
