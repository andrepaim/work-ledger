import type { Bank, Observation } from "./bank.ts";
import { daysBetween } from "./days.ts";
import { bankEvidenceOf, currentLinkTo, type Key, observationOf } from "./evidence.ts";
import type { BankEvidence, Ledger, Payment } from "./ledger.ts";
import { type Books, type Change, suggest } from "./proposals.ts";

/**
 * A payment whose bank confirmation is to re-link: its current evidence, and the observation of that evidence, which
 * the bank no longer brings.
 */
export type ToRelink = {
  readonly payment: Payment;
  readonly evidence: BankEvidence;
  readonly gone: Observation;
};

/** How many days before or after the day of the missing transaction a transaction to replace it may be dated. */
const daysApart = 5;

type Likeness = (candidate: Observation, missing: ToRelink, ledger: Ledger) => boolean;

/**
 * What a kept transaction must hold to replace the missing evidence of a payment: the bank still brings it; it has the
 * same source, account, direction and bank's own text as the missing one, and the payment's own amount; its day is
 * within five days of the missing one's; and it is not the current evidence of any payment. The description its owner
 * may have renamed is not compared.
 */
const alike: readonly Likeness[] = [
  (candidate) => candidate.missingSince === undefined,
  ({ movement }, { gone }) => movement.source === gone.movement.source,
  ({ movement }, { gone }) => movement.account === gone.movement.account,
  ({ movement }, { payment }) => movement.amount === payment.amount,
  ({ movement }, { gone }) => movement.direction === gone.movement.direction,
  ({ movement }, { gone }) => movement.bankDescription === gone.movement.bankDescription,
  ({ movement }, { gone }) => Math.abs(daysBetween(gone.movement.date, movement.date)) <= daysApart,
  ({ movement }, _missing, ledger) => currentLinkTo(ledger, movement) === undefined,
];

/** The payments whose bank confirmation is to re-link, in the ledger's order, each with its current evidence. */
export function toRelink(ledger: Ledger, bank: Bank): readonly ToRelink[] {
  return ledger.payments.flatMap((payment) => {
    const evidence = bankEvidenceOf(ledger, payment.id).at(-1);
    if (evidence === undefined) {
      return [];
    }
    const gone = observationOf(bank, evidence);
    return gone?.missingSince === undefined ? [] : [{ payment, evidence, gone }];
  });
}

/**
 * The transactions that could replace the missing evidence of a payment, in the order the bank keeps them. A payment
 * whose bank confirmation is not to re-link has none.
 */
export function relinkCandidates(ledger: Ledger, bank: Bank, payment: string): readonly Observation[] {
  const missing = toRelink(ledger, bank).find((each) => each.payment.id === payment);
  return missing === undefined ? [] : candidatesFor(ledger, bank, missing);
}

/**
 * Suggests replacing the missing evidence of every payment to re-link by each of its candidates: one proposal for each,
 * holding that single change. A replacement already proposed, in whatever state its proposal is, is not proposed again
 * and its proposal is left as it is. The ledger, the bank and the people stay as they are.
 */
export function proposeRelinks(books: Books): Books {
  const { ledger, bank } = books;
  return toRelink(ledger, bank)
    .flatMap((missing) => candidatesFor(ledger, bank, missing).map((candidate) => replacing(missing, candidate)))
    .reduce((current, suggestion) => {
      const outcome = suggest(current, suggestion);
      return outcome.ok ? outcome.value : current;
    }, books);
}

function candidatesFor(ledger: Ledger, bank: Bank, missing: ToRelink): readonly Observation[] {
  return bank.observations.filter((candidate) => alike.every((holds) => holds(candidate, missing, ledger)));
}

/** The suggestion to replace the missing evidence by the candidate. */
function replacing(
  { payment, evidence }: ToRelink,
  { movement }: Observation,
): { readonly id: string; readonly changes: readonly Change[] } {
  const id = relinkId(evidence, movement);
  const replacement: BankEvidence = {
    id,
    payment: payment.id,
    source: movement.source,
    transaction: movement.transaction,
  };
  return { id, changes: [{ kind: "relink-bank-evidence", evidence: replacement, replaces: evidence.id }] };
}

/**
 * The identifier of the proposal to replace the link `replaced` by the transaction, which is also the identifier of
 * the link it would add: the same replacement always gets the same one, and different replacements never share one.
 */
function relinkId(replaced: BankEvidence, transaction: Key): string {
  return `relink:${JSON.stringify([replaced.id, transaction.source, transaction.transaction])}`;
}
