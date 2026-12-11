import { type Centavos, centavos } from "./money.ts";
import { largestAmount } from "./reading.ts";

// Amounts in reais as people write them in Brazil: `1.234,56`, `1234,56`, `1234` or `1.234`, a dot followed by
// exactly three digits being a mark of thousands and a comma followed by two digits the centavos, maybe after `R$`.

/** The digits of the reais, with or without the dots of their thousands, then maybe a comma and two digits. */
const written = String.raw`(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?`;

/**
 * The amount `text` writes whole, without its whitespace at the ends, maybe after `R$` and whitespace, in centavos:
 * more than zero and at most the largest amount of a reading, R$ 1 billion. Nothing for anything else.
 */
export function writtenAmountOf(text: string): Centavos | undefined {
  const match = new RegExp(String.raw`^(?:R\$\s*)?${written}$`).exec(text.trim());
  const value = match === null ? 0 : centavosOf(match);
  return value > 0 && value <= largestAmount ? centavos(value) : undefined;
}

/**
 * Every amount written among the words of `text`, in centavos, in its order: each written as `writtenAmountOf` reads
 * one, neither preceded by a digit, alone or before a dot or a comma, nor followed by a digit, alone or after a dot or a
 * comma, so that no part of a longer number is taken for one while a comma or a full stop that ends a phrase is left
 * out. Zero and amounts beyond the largest are among them.
 */
export function amountsWrittenIn(text: string): readonly number[] {
  return [...text.matchAll(new RegExp(String.raw`(?<!\d|\d[.,])${written}(?!\d|[.,]\d)`, "g"))].map(centavosOf);
}

/** The amount in centavos of a match of `written`: its reais without their dots, and its centavos when written. */
function centavosOf(match: RegExpMatchArray): number {
  return Number(String(match[1]).replaceAll(".", "")) * 100 + Number(match[2] ?? 0);
}
