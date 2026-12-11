import { type Centavos, centavos } from "./money.ts";
import { largestAmount } from "./reading.ts";

// Amounts in reais as people write them in Brazil: `1.234,56`, `1234,56`, `1234` or `1.234`, a dot followed by
// exactly three digits being a mark of thousands and a comma followed by two digits the centavos, maybe after `R$`.
// Among the words of a message, also a number of thousands written with the word `mil`: `10 mil`, `1,5 mil`, `2 mil e
// 500`.

/** The digits of the reais, with or without the dots of their thousands, then maybe a comma and two digits. */
const written = String.raw`(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?`;

/**
 * A number of thousands written with the word `mil`, in any case, maybe apart from it by whitespace and not followed by
 * a letter or a digit: its whole thousands, with or without the dots of their thousands, then maybe a comma or a dot
 * and one or two digits of a thousand; and then maybe `e` and up to three digits of reais, maybe with a comma and two
 * digits of centavos.
 */
const thousands = String.raw`(\d{1,3}(?:\.\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*mil(?![\p{L}\d])(?:\s+e\s+(\d{1,3})(?:,(\d{2}))?)?`;

/** Neither preceded by a digit, alone or before a dot or a comma, nor followed by one, alone or after either. */
const alone = (inside: string) => String.raw`(?<!\d|\d[.,])${inside}(?!\d|[.,]\d)`;

/**
 * The amount `text` writes whole, without its whitespace at the ends, maybe after `R$` and whitespace, in centavos:
 * more than zero and at most the largest amount of a reading, R$ 1 billion. Nothing for anything else.
 */
export function writtenAmountOf(text: string): Centavos | undefined {
  const match = new RegExp(String.raw`^(?:R\$\s*)?${written}$`).exec(text.trim());
  const value = match === null ? 0 : centavosOf(match[1], match[2]);
  return value > 0 && value <= largestAmount ? centavos(value) : undefined;
}

/**
 * Every amount written among the words of `text`, in centavos, in its order: each written as `writtenAmountOf` reads
 * one, or as a number of thousands with the word `mil`, `10 mil` being 10.000,00, `1,5 mil` and `1.5 mil` 1.500,00 and
 * `2 mil e 500` 2.500,00, read whole and never as its parts apart; neither preceded by a digit, alone or before a dot
 * or a comma, nor followed by a digit, alone or after a dot or a comma, so that no part of a longer number is taken
 * for one while a comma or a full stop that ends a phrase is left out. Zero and amounts beyond the largest are among
 * them.
 */
export function amountsWrittenIn(text: string): readonly number[] {
  const either = new RegExp(`${alone(thousands)}|${alone(written)}`, "giu");
  return [...text.matchAll(either)].map(([, whole, fraction = "", more, moreCents, reais, cents]) =>
    whole === undefined
      ? centavosOf(reais, cents)
      : centavosOf(whole, undefined) * 1000 +
        Number(fraction.padEnd(3, "0")) * 100 +
        (more === undefined ? 0 : centavosOf(more, moreCents)),
  );
}

/** The amount in centavos of reais written as `reais`, without their dots, and of `cents`, when they are written. */
function centavosOf(reais: string | undefined, cents: string | undefined): number {
  return Number(String(reais).replaceAll(".", "")) * 100 + Number(cents ?? 0);
}
