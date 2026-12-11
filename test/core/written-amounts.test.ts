import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { largestAmount } from "../../src/core/reading.ts";
import { amountsWrittenIn, writtenAmountOf } from "../../src/core/written-amounts.ts";

// Amounts as people write them in Brazilian Portuguese, alone in a field or among the words of a message. Every amount
// and text is invented.

/** An amount as the pages write it, with the dots of its thousands and its comma: 123456 is `1.234,56`. */
const withThousands = (value: number) =>
  `${Math.floor(value / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${String(value % 100).padStart(2, "0")}`;

/** The same amount without the dots: `1234,56`. */
const plain = (value: number) => `${Math.floor(value / 100)},${String(value % 100).padStart(2, "0")}`;

describe("accept-asks-checked: an amount is read where it is written whole, as the pages and people write it", () => {
  it.each([
    ["1.234,56", 123456],
    ["1234,56", 123456],
    ["1234", 123400],
    ["1.234", 123400],
    ["6000,00", 600000],
    ["6000", 600000],
    ["R$ 480,00", 48000],
    ["R$480", 48000],
    ["  R$   1.000.000,01 ", 100000001],
    ["0,01", 1],
    ["1.000.000.000,00", largestAmount],
  ])("reads %s as %i centavos", (text, value) => {
    expect(writtenAmountOf(text)).toBe(value);
  });

  it.each([
    ["nothing", ""],
    ["zero", "0,00"],
    ["more than the largest amount", "1.000.000.000,01"],
    ["one decimal", "480,5"],
    ["three decimals", "480,500"],
    ["a decimal point", "480.50"],
    ["a dot not followed by three digits", "1.23"],
    ["dots apart from thousands", "12.34.567"],
    ["words around it", "R$ 480,00 de areia"],
    ["reais spelled out", "quatrocentos e oitenta"],
    ["a sign", "-480,00"],
    ["R$ after it", "480,00 R$"],
  ])("reads no amount from %s", (_what, text) => {
    expect(writtenAmountOf(text)).toBeUndefined();
  });
});

describe("accept-asks-checked: the amounts written in a text are found among its words", () => {
  it.each([
    ["paguei R$ 480,00 na areia", [48000]],
    ["Segue: areia 300, cimento 1.250,50 e frete 45", [30000, 125050, 4500]],
    ["fechado em 6000", [600000]],
    ["6000,00 pela etapa.", [600000]],
    ["R$1.234 até sexta", [123400]],
    ["3 x 120,00", [300, 12000]],
    ["foram 480.", [48000]],
    ["foram 480, mais 20,50.", [48000, 2050]],
    [".480 e ,20", [48000, 2000]],
    ["0 e 1.000.000.000,01", [0, 100000000001]],
    ["sem valor", []],
    ["um decimal 480,5 não é", []],
    ["três decimais 480,500 não é", []],
    ["um ponto decimal 480.50 não é", []],
    ["1234.567 também não", []],
    ["o número 12.34 não é", []],
  ])("finds in %j the amounts %j", (text, values) => {
    expect(amountsWrittenIn(text)).toEqual(values);
  });

  it("finds an amount written in any of the ways it is read alone, among words", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: largestAmount }), fc.boolean(), (value, dotted) => {
        const written = dotted ? withThousands(value) : plain(value);

        expect(writtenAmountOf(written)).toBe(value);
        expect(amountsWrittenIn(`total de R$ ${written}, pago.`)).toEqual([value]);
        expect(amountsWrittenIn(`${written}`)).toEqual([value]);
      }),
    );
  });
});
