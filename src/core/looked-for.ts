import type { Ledger } from "./ledger.ts";
import type { Centavos } from "./money.ts";
import type { Reading } from "./reading.ts";

// What a document is looked for by at the bank, and named by wherever a line of the money table names it: what was
// registered from it, when an item of the ledger has it in its evidence, else what was read.

/** An amount and a day a document is looked for by at the bank, each none when not known. */
export type LookedFor = { readonly amount: Centavos | undefined; readonly day: string | undefined };

/**
 * What a document is looked for by at the bank: when `ledger` holds an item that has the document `hash` in its
 * evidence, the first such in the ledger's order, the item's amount and its day, none when the item has none; otherwise
 * what was read (`asRead`).
 */
export function lookedFor(ledger: Ledger, hash: string, reading: Reading): LookedFor {
  const item = ledger.items.find(({ evidence }) => evidence.includes(hash));
  return item === undefined ? asRead(reading) : { amount: item.amount, day: item.day };
}

/** The total and the date read in `reading`, each none when not read. */
export function asRead({ total, date }: Reading): LookedFor {
  return {
    amount: total.state === "read" ? total.value : undefined,
    day: date.state === "read" ? date.value : undefined,
  };
}
