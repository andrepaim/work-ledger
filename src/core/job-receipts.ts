import type { Bank } from "./bank.ts";
import { documentPayment, movementDay } from "./document-payments.ts";
import { type Item, type Ledger, ownSide, type Payment } from "./ledger.ts";
import { type Centavos, sum } from "./money.ts";
import { jobItems } from "./totals.ts";

// A job's receipts beside who paid them: each item recorded for the job with the payment the owner said, from the
// document's page, paid a document of its evidence, and what the business's own side so paid. Nothing is decided here.

/**
 * The payment of an item: the payment, the document of the item's evidence it names, and the day in the zone of the
 * bank movement that is its current evidence, when the bank keeps one.
 */
export type ItemPayment = { readonly payment: Payment; readonly document: string; readonly day: string | undefined };

/** An item of a job and its payment, when one names a document of its evidence. */
export type JobReceipt = { readonly item: Item; readonly paid: ItemPayment | undefined };

/** How much of a job's items the business's own side paid, and how many items. */
export type PaidByOwnSide = { readonly total: Centavos; readonly count: number };

/** A job's receipts, in the order of `jobItems`, with their total, and what of them the business's own side paid. */
export type JobReceipts = {
  readonly receipts: readonly JobReceipt[];
  readonly total: Centavos;
  readonly paidByOwnSide: PaidByOwnSide;
};

/**
 * The items of `job` in `ledger`, as `jobItems` orders and adds them up, each with its payment: of the documents of its
 * evidence, in order, the first a payment names, with that payment (`documentPayment`) and the day in `zone` of its
 * current evidence's movement as `bank` keeps it (`movementDay`); none when no payment names any. Then the sum of the
 * amounts of the items whose payment is by the business's own side (`ownSide`), and how many they are.
 */
export function jobReceipts(ledger: Ledger, bank: Bank, job: string, zone: string): JobReceipts {
  const { items, total } = jobItems(ledger, job);
  const receipts = items.map((item) => ({ item, paid: itemPayment(ledger, bank, item, zone) }));
  const own = receipts.filter(({ paid }) => paid?.payment.payer === ownSide).map(({ item }) => item.amount);
  return { receipts, total, paidByOwnSide: { total: sum(own), count: own.length } };
}

/** The payment of `item`, as `jobReceipts` finds it, if any. */
function itemPayment(ledger: Ledger, bank: Bank, item: Item, zone: string): ItemPayment | undefined {
  for (const document of item.evidence) {
    const found = documentPayment(ledger, document);
    if (found !== undefined) {
      return { payment: found.payment, document, day: movementDay(bank, found.evidence, zone) };
    }
  }
  return undefined;
}
