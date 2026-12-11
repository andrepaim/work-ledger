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

  it.each([
    ["10 mil", [1000000]],
    ["fechado em 10 mil pela etapa", [1000000]],
    ["1,5 mil", [150000]],
    ["1.5 mil", [150000]],
    ["1,25 mil", [125000]],
    ["1.500 mil", [150000000]],
    ["2 mil e 500", [250000]],
    ["2 mil e 500,50 de areia", [250050]],
    ["2 mil e 1500", [200000, 150000]],
    ["2 mil e areia", [200000]],
    ["10 MIL", [1000000]],
    ["10 Mil reais", [1000000]],
    ["10mil", [1000000]],
    ["10  mil", [1000000]],
    ["10\nmil", [1000000]],
    ["foram 10 mil.", [1000000]],
    ["foram 10 mil, mais 20,50.", [1000000, 2050]],
    ["0 mil", [0]],
    ["2.000.000 mil", [200000000000]],
    ["mil reais", []],
    ["uns mil", []],
    ["10 milhões", [1000]],
    ["10 mil2", [1000, 200]],
    ["1,555 mil", []],
    ["1.5555 mil", []],
  ])("finds in %j, written with mil, the amounts %j", (text, values) => {
    expect(amountsWrittenIn(text)).toEqual(values);
  });

  it("finds a number of thousands written with mil, never its parts apart", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 999_999 }),
        fc.integer({ min: 0, max: 99 }),
        fc.option(fc.integer({ min: 1, max: 999 }), { nil: undefined }),
        fc.constantFrom(" ", "", "  "),
        fc.constantFrom("mil", "MIL", "Mil"),
        (whole, fraction, more, apart, word) => {
          const tenths = fraction % 10 === 0;
          const written = `${whole}${fraction === 0 ? "" : `,${tenths ? fraction / 10 : String(fraction).padStart(2, "0")}`}`;
          const after = more === undefined ? "" : ` e ${more}`;
          const value = whole * 100_000 + fraction * 1000 + (more ?? 0) * 100;

          expect(amountsWrittenIn(`paguei ${written}${apart}${word}${after} de areia`)).toEqual([value]);
        },
      ),
    );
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
