import type { Centavos } from "./money.ts";

// What one day of a conversation asks, as the model reads it and the engine checks it: the asks about money its
// messages make, each citing the messages of the day that say it by their numbers, and the words of each that say
// what was read, as a document's reading cites its excerpts.

/**
 * What an ask is: someone says they paid for something and are to be paid back; someone asks for a payment to be made,
 * to themselves or to a third party, for goods or a service; someone says a payment was made, and maybe what for; or
 * the two sides settle an amount for work, a stage of it or a price.
 */
export type AskKind = "reimbursement" | "payment-request" | "payment-notice" | "agreed-amount";

/** Where a message of the day says something: the message's number, and its words that say it, as they are written. */
export type Cited = { readonly message: number; readonly excerpt: string };

/** One part a payment notice lists: its amount, and where it is written. */
export type Part<Amount = Centavos> = { readonly amount: Amount } & Cited;

/**
 * One ask of the day: its kind; the numbers of the messages of the day that say it, each once, in order; the numbers of
 * those whose attachment it is about, possibly none; its amount, read with where it is written, or absent when no
 * message states it; what it is for, read with the words that say it, or absent; and for a payment notice the parts it
 * lists, possibly none, and none for another kind.
 */
export type Ask<Amount = Centavos> = {
  readonly kind: AskKind;
  readonly saidIn: readonly number[];
  readonly about: readonly number[];
  readonly amount: ({ readonly state: "read"; readonly value: Amount } & Cited) | { readonly state: "absent" };
  readonly what: ({ readonly state: "read" } & Cited) | { readonly state: "absent" };
  readonly parts: readonly Part<Amount>[];
};

/** What a day asks, checked: its asks, none when it asks nothing. */
export type DayReading<Amount = Centavos> = { readonly asks: readonly Ask<Amount>[] };

/** What a reader says a day asks, before it is checked: amounts as numbers. */
export type DayDraft = DayReading<number>;
