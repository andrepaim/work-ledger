import type { Bank, Movement } from "./bank.ts";
import { dayAfter, daysBetween, type Period } from "./days.ts";
import { documentPayment } from "./document-payments.ts";
import { currentLinkTo } from "./evidence.ts";
import type { ReadingRecord } from "./kept-readings.ts";
import type { Ledger } from "./ledger.ts";
import { asRead, lookedFor } from "./looked-for.ts";
import type { Centavos } from "./money.ts";
import { bankReach, type MoneyRow, moneyMoved, type OwnerSaid } from "./money-moved.ts";
import { nameKey } from "./people.ts";
import type { DocumentKind } from "./reading.ts";
import { inside } from "./who-is-who.ts";

// The bank's movements that may be what a document read says was paid, for the owner to look at: candidates, never
// called the payment; and, the other way round, the documents a movement may be the payment of, worked out from the
// first so that the two never disagree, leaving out what a payment the ledger holds already settles. A document is
// looked for by what was registered from it, when an item of the ledger has it in its evidence, else by what was read
// (`lookedFor`). Nothing is linked or decided here.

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
 * What a document is looked for by that is not what was read from it: the amount or the day, with the total or the
 * date read, none when not read.
 */
export type UnlikeReading =
  | { readonly field: "amount"; readonly read: Centavos | undefined }
  | { readonly field: "day"; readonly read: string | undefined };

/**
 * The movements near a document: the amount it is looked for by, `total`; the day it is looked for by, `date`; the
 * window, the days `nearDays` before and after that day; the candidates in their order; how much of the window the
 * imports covered; the last day any import covered, as `bankReach` gives it, when any did; and, in that order, the
 * amount and the day when each is not what was read.
 */
export type NearMovements = {
  readonly total: Centavos;
  readonly date: string;
  readonly window: Period;
  readonly candidates: readonly Candidate[];
  readonly covered: Coverage;
  readonly importedTo: string | undefined;
  readonly unlikeReading: readonly UnlikeReading[];
};

/**
 * The bank's movements that may be what the document `record` says was paid. Only a file read as a receipt or a proof
 * of payment, with an amount and a day to look for it by (`lookedFor`, on `ledger`), has them; any other, a quote, a
 * document of another kind or of a kind not read, one with no amount or no day to look for it by, or a file not read,
 * gives `undefined`.
 *
 * The candidates are the movements the bank still brings, as `moneyMoved` gives them in `zone` with what the owner
 * said (`ownerSaid`), so each row with why it is between the owner's own accounts when it is, of exactly that
 * amount, in or out, between the owner's own accounts or not, whose day in `zone` is at most `nearDays` days before or
 * after that day, the window being held within the calendar. Those whose counterparty's name is the same as the name
 * read of the receiver or of the payer come first, then the nearest day first, the same day before any other, then as
 * `moneyMoved` orders them, newest first. Two names are the same when their keys (`nameKey`) are equal or one is inside
 * the other (`inside`); a name not read, or with no key, is the same as none.
 *
 * A day of the window is covered when it is within the days of an import, as the source counts them; the window is
 * covered when all its days are, in part when some are, and not when none is.
 */
export function nearMovements(
  bank: Bank,
  ledger: Ledger,
  record: ReadingRecord,
  zone: string,
  ownerSaid: OwnerSaid,
): NearMovements | undefined {
  if (record.state !== "read") {
    return undefined;
  }
  const { kind, receiver, payer } = record.reading;
  const { amount, day } = lookedFor(ledger, record.hash, record.reading);
  if (kind.state !== "read" || !paying.includes(kind.value) || amount === undefined || day === undefined) {
    return undefined;
  }
  const window = { from: dayAfter(day, -nearDays), to: dayAfter(day, nearDays) };
  const names = [receiver.name, payer.name].map((name) => (name.state === "read" ? nameKey(name.value) : undefined));
  const candidates = moneyMoved(bank, window, zone, ownerSaid)
    .rows.filter((row) => row.movement.amount === amount)
    .map((row) => ({
      row,
      daysAfter: daysBetween(day, row.day),
      sameName: sameName(row.movement.counterparty, names),
    }))
    .toSorted(
      (left, right) =>
        Number(right.sameName) - Number(left.sameName) || Math.abs(left.daysAfter) - Math.abs(right.daysAfter),
    );
  const read = asRead(record.reading);
  return {
    total: amount,
    date: day,
    window,
    candidates,
    covered: coverageOf(bank, window),
    importedTo: bankReach(bank).importedTo,
    unlikeReading: [
      ...(read.amount === amount ? [] : [{ field: "amount", read: read.amount } as const]),
      ...(read.day === day ? [] : [{ field: "day", read: read.day } as const]),
    ],
  };
}

/** A document a movement is near: the record of its reading, and the day it is looked for by (`lookedFor`). */
export type NearDocument = { readonly record: ReadingRecord; readonly date: string };

/** The documents a movement, named by its source and its transaction, is near, in the order the readings are kept. */
export type NearDocuments = (movement: Pick<Movement, "source" | "transaction">) => readonly NearDocument[];

/**
 * The documents near each movement of `bank`, for a page to ask of each of its rows: a movement's documents are exactly
 * those of `readings` among whose candidates (`nearMovements`, on `ledger`, in `zone`, with `ownerSaid`) it is, in the order of
 * `readings`, but that the likeness gives way to the fact: a document a payment of `ledger` names (`documentPayment`)
 * is near no movement, and a movement that is the current evidence of a payment of `ledger` (`currentLinkTo`) is near
 * no document. A movement no document is near, or that the bank does not bring, has none.
 */
export function nearDocuments(
  bank: Bank,
  ledger: Ledger,
  readings: readonly ReadingRecord[],
  zone: string,
  ownerSaid: OwnerSaid,
): NearDocuments {
  const pairs = readings.flatMap((record) => {
    const near =
      documentPayment(ledger, record.hash) === undefined
        ? nearMovements(bank, ledger, record, zone, ownerSaid)
        : undefined;
    if (near === undefined) {
      return [];
    }
    return near.candidates
      .filter(({ row }) => currentLinkTo(ledger, row.movement) === undefined)
      .map(({ row }) => ({ movement: keyOf(row.movement), document: { record, date: near.date } }));
  });
  return (movement) => {
    const key = keyOf(movement);
    return pairs.filter((pair) => pair.movement === key).map(({ document }) => document);
  };
}

/** What names a movement among the bank's: its source and its transaction, as one text. */
function keyOf({ source, transaction }: Pick<Movement, "source" | "transaction">): string {
  return JSON.stringify([source, transaction]);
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
