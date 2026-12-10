import type { Bank } from "./bank.ts";
import { dayAfter, daysBetween, type Period } from "./days.ts";
import type { ReadingRecord } from "./kept-readings.ts";
import type { Centavos } from "./money.ts";
import { bankReach, type MoneyRow, moneyMoved } from "./money-moved.ts";
import { nameKey } from "./people.ts";
import type { DocumentKind } from "./reading.ts";
import { inside } from "./who-is-who.ts";

// The bank's movements that may be what a document read says was paid, for the owner to look at: candidates, never
// called the payment. Nothing is linked or decided here.

/** How many days before and after a document's date a movement of its total is looked for. */
export const nearDays = 3;

/** The kinds of document that say money was paid: a receipt and a proof of a transfer made. */
const paying: readonly DocumentKind[] = ["receipt", "payment-proof"];

/**
 * A movement of a document's total near its date: its row, as `moneyMoved` gives it; how many days after the
 * document's date its day is, negative when before; and whether its counterparty's name is the same as the name of the
 * document's receiver or payer.
 */
export type Candidate = { readonly row: MoneyRow; readonly daysAfter: number; readonly sameName: boolean };

/** How much of the days near a document the imports of the bank covered: all of them, some, or none. */
export type Coverage = "all" | "part" | "none";

/**
 * The movements near a document: its total; the window, the days `nearDays` before and after its date; the candidates
 * in their order; how much of the window the imports covered; and the last day any import covered, as `bankReach`
 * gives it, when any did.
 */
export type NearMovements = {
  readonly total: Centavos;
  readonly window: Period;
  readonly candidates: readonly Candidate[];
  readonly covered: Coverage;
  readonly importedTo: string | undefined;
};

/**
 * The bank's movements that may be what the document `record` says was paid. Only a file read as a receipt or a proof
 * of payment, with its total and its date read, has them; any other, a quote, a document of another kind or of a kind
 * not read, one with no total or no date, or a file not read, gives `undefined`.
 *
 * The candidates are the movements the bank still brings, as `moneyMoved` gives them in `zone`, of exactly the
 * document's total, in or out, between the owner's own accounts or not, whose day in `zone` is at most `nearDays` days
 * before or after the document's date, the window being held within the calendar. Those whose counterparty's name is
 * the same as the name of the receiver or of the payer come first, then the nearest day first, the same day before any
 * other, then as `moneyMoved` orders them, newest first. Two names are the same when their keys (`nameKey`) are equal
 * or one is inside the other (`inside`); a name not read, or with no key, is the same as none.
 *
 * A day of the window is covered when it is within the days of an import, as the source counts them; the window is
 * covered when all its days are, in part when some are, and not when none is.
 */
export function nearMovements(bank: Bank, record: ReadingRecord, zone: string): NearMovements | undefined {
  if (record.state !== "read") {
    return undefined;
  }
  const { kind, total, date, receiver, payer } = record.reading;
  if (kind.state !== "read" || !paying.includes(kind.value) || total.state !== "read" || date.state !== "read") {
    return undefined;
  }
  const window = { from: dayAfter(date.value, -nearDays), to: dayAfter(date.value, nearDays) };
  const names = [receiver.name, payer.name].map((name) => (name.state === "read" ? nameKey(name.value) : undefined));
  const candidates = moneyMoved(bank, window, zone)
    .rows.filter((row) => row.movement.amount === total.value)
    .map((row) => ({
      row,
      daysAfter: daysBetween(date.value, row.day),
      sameName: sameName(row.movement.counterparty, names),
    }))
    .toSorted(
      (left, right) =>
        Number(right.sameName) - Number(left.sameName) || Math.abs(left.daysAfter) - Math.abs(right.daysAfter),
    );
  return {
    total: total.value,
    window,
    candidates,
    covered: coverageOf(bank, window),
    importedTo: bankReach(bank).importedTo,
  };
}

/**
 * Whether the counterparty's name, when there is one with a key, is the same as one of the keys `names`, of which those
 * that are not there are the same as none.
 */
function sameName(counterparty: string | undefined, names: readonly (string | undefined)[]): boolean {
  const key = counterparty === undefined ? undefined : nameKey(counterparty);
  return (
    key !== undefined &&
    names.some((name) => name !== undefined && (name === key || inside(name, key) || inside(key, name)))
  );
}

/** How much of the days of `window` are within the days of an import of `bank`. */
function coverageOf(bank: Bank, window: Period): Coverage {
  const days = Array.from({ length: daysBetween(window.from, window.to) + 1 }, (_, index) =>
    dayAfter(window.from, index),
  );
  const covered = days.filter((day) => bank.imports.some(({ from, to }) => from <= day && day <= to)).length;
  if (covered === days.length) {
    return "all";
  }
  return covered === 0 ? "none" : "part";
}
