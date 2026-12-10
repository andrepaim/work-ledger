import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { centavos } from "../../src/core/money.ts";
import { formatReais } from "../../src/web/format.ts";
import { amount } from "../../src/web/markup.ts";

/** The text a page shows of `markup`: its content without its tags. */
const textOf = (markup: string) => markup.replace(/<[^>]*>/g, "");

describe("writing an amount on a page", () => {
  it.each([
    [0, '<span class="amt"><span class="cur">R$ </span>0,00</span>'],
    [123_456, '<span class="amt"><span class="cur">R$ </span>1.234,56</span>'],
    [-50_00, '<span class="amt">-<span class="cur">R$ </span>50,00</span>'],
  ])("writes %i centavos with R$ apart from the number", (value, written) => {
    expect(amount(centavos(value))).toBe(written);
  });

  it("shows the same text as the amount written plainly, for any amount", () => {
    fc.assert(
      fc.property(fc.integer({ min: -9_999_999_999_99, max: 9_999_999_999_99 }), (value) => {
        expect(textOf(amount(centavos(value)))).toBe(formatReais(centavos(value)));
      }),
    );
  });
});
