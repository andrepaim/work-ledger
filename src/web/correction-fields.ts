import { isDay } from "../core/days.ts";
import { collapsed, type ItemValues } from "../core/item-corrections.ts";
import type { Item } from "../core/ledger.ts";
import { type Centavos, centavos } from "../core/money.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { largestAmount } from "../core/reading.ts";
import { formatReais } from "./format.ts";

// The fields of the form that corrects a receipt's item before confirming it, as the owner typed them, and read into
// the values of an item: the job, the amount, the day and the description.

/** A field of the correction's form. */
export type CorrectionField = "job" | "amount" | "day" | "description";

/** Each field of the correction's form as the form names it. */
export const fieldNames: Readonly<Record<CorrectionField, string>> = {
  job: "obra",
  amount: "valor",
  day: "data",
  description: "descricao",
};

/** What the owner typed in each field of the correction's form, as the form sent it. */
export type Typed = Readonly<Record<CorrectionField, string>>;

/** What the owner typed, with the fields that cannot be taken, in the order the form draws them. */
export type Correcting = { readonly typed: Typed; readonly faults: readonly CorrectionField[] };

/** What a correction's form sends in each of its fields, by its first value; nothing when one of them is missing. */
export function typedOf(form: URLSearchParams): Typed | undefined {
  const job = form.get(fieldNames.job);
  const amount = form.get(fieldNames.amount);
  const day = form.get(fieldNames.day);
  const description = form.get(fieldNames.description);
  return job === null || amount === null || day === null || description === null
    ? undefined
    : { job, amount, day, description };
}

/**
 * The values `typed` gives an item: the job as `jobOf` reads it and the description `collapsed`, refused when that
 * leaves nothing; the
 * amount as `amountOf` reads it; the day as `dayOf` reads it. Refused, naming every field that cannot be taken, in the
 * order the form draws them.
 */
export function readCorrection(typed: Typed): Outcome<ItemValues, readonly CorrectionField[]> {
  const job = jobOf(typed.job);
  const amount = amountOf(typed.amount);
  const day = dayOf(typed.day);
  const description = said(typed.description, "description");
  if (job.ok && amount.ok && day.ok && description.ok) {
    return accepted({ job: job.value, amount: amount.value, day: day.value, description: description.value });
  }
  return refused([job, amount, day, description].flatMap((each) => (each.ok ? [] : [each.refusal])));
}

/** A job as typed, `collapsed`, unless that leaves nothing, which is refused as the job. */
export function jobOf(text: string): Outcome<string, CorrectionField> {
  return said(text, "job");
}

/** `text` `collapsed`, unless that leaves nothing, which is refused by the name of its field. */
function said(text: string, field: "job" | "description"): Outcome<string, CorrectionField> {
  const value = collapsed(text);
  return value === "" ? refused(field) : accepted(value);
}

/**
 * An amount written as the pages write it, without its whitespace at the ends: `1.234,56`, `1234,56`, `1234` or `1.234`,
 * a dot followed by exactly three digits being a mark of thousands, maybe after `R$` and whitespace; more than zero and
 * at most the largest amount of a reading, R$ 1 billion. Anything else is refused.
 */
export function amountOf(text: string): Outcome<Centavos, CorrectionField> {
  const match = /^(?:R\$\s*)?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?$/u.exec(text.trim());
  const value = match === null ? 0 : Number(String(match[1]).replaceAll(".", "")) * 100 + Number(match[2] ?? 0);
  return value > 0 && value <= largestAmount ? accepted(centavos(value)) : refused("amount");
}

/**
 * A day as a date field sends it, `yyyy-mm-dd`, or as a person writes it where the browser has no date field,
 * `dd/mm/aaaa`, without its whitespace at the ends, when it is a real day; no day for nothing typed. Anything else is
 * refused.
 */
export function dayOf(text: string): Outcome<string | undefined, CorrectionField> {
  const trimmed = text.trim();
  if (trimmed === "") {
    return accepted(undefined);
  }
  const written = /^(\d{2})\/(\d{2})\/(\d{4})$/u.exec(trimmed);
  const day = written === null ? trimmed : `${written[3]}-${written[2]}-${written[1]}`;
  return isDay(day) ? accepted(day) : refused("day");
}

/** An amount as the field of the correction writes it, as the pages do, without `R$`: `1.234,56`. */
export function writtenAmount(amount: Centavos): string {
  return formatReais(amount).slice("R$ ".length);
}

/** The fields of the correction filled with what `item` says: its job, its amount, its day or nothing, its description. */
export function typedFrom(item: Item): Typed {
  return {
    job: item.job,
    amount: writtenAmount(item.amount),
    day: item.day ?? "",
    description: item.description,
  };
}
