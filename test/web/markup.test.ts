import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { centavos } from "../../src/core/money.ts";
import { formatReais } from "../../src/web/format.ts";
import { amount, bankBadge, signedAmount } from "../../src/web/markup.ts";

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

describe("writing an amount with its direction", () => {
  it.each([
    [80_000, "in", '<span class="amt">+<span class="cur">R$ </span>800,00</span>'],
    [8_990, "out", '<span class="amt">\u2212<span class="cur">R$ </span>89,90</span>'],
    [0, "in", '<span class="amt">+<span class="cur">R$ </span>0,00</span>'],
  ] as const)("writes %i centavos %s with its sign before R$", (value, direction, written) => {
    expect(signedAmount(centavos(value), direction)).toBe(written);
  });

  it("shows the amount written plainly after a plus for money in and a minus sign for money out", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 9_999_999_999_99 }), (value) => {
        expect(textOf(signedAmount(centavos(value), "in"))).toBe(`+${formatReais(centavos(value))}`);
        expect(textOf(signedAmount(centavos(value), "out"))).toBe(`\u2212${formatReais(centavos(value))}`);
      }),
    );
  });
});

describe("the truth badge of what the bank shows", () => {
  it("draws a solid check and the words No banco", () => {
    expect(bankBadge()).toBe(
      '<span class="badge bank"><svg viewBox="0 0 12 12" aria-hidden="true" focusable="false">' +
        '<circle cx="6" cy="6" r="6"/><path d="M3.4 6.2 5.1 7.9 8.7 4.3"/></svg>No banco</span>',
    );
  });
});
