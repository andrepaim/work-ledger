import type { Bank } from "./bank.ts";
import { dayIn } from "./days.ts";
import { bankEvidenceOf, currentLinkTo, type Key, observationOf } from "./evidence.ts";
import type { ReadingRecord } from "./kept-readings.ts";
import { type BankEvidence, type Ledger, ownSide, type Payment } from "./ledger.ts";
import { lookedFor } from "./looked-for.ts";
import type { Person } from "./people.ts";
import type { Proposal } from "./proposals.ts";

// A payment of a document that a bank movement made, as the owner says it from the document's page (`pay.ts`): the ids
// its proposal and its records take, how a proposal is told to be one and what it paid, and the payment of a document
// the ledger holds. Nothing is decided here.

/** What the id of the proposal of a payment of a document begins with. */
const prefix = "paid:";

/** The id of the proposal of a payment of a document made under the request `request`: `paid:` and the request's id. */
export function paymentProposalId(request: string): string {
  return `${prefix}${request}`;
}

/** The text that names a movement among the bank's: the JSON of its source and its transaction. */
function movementText({ source, transaction }: Key): string {
  return JSON.stringify([source, transaction]);
}

/**
 * The id of the payment the movement `key` made: `bank-payment:` and the JSON of its source and its transaction, so
 * that the same movement always gives the same id, and two movements two ids.
 */
export function bankPaymentId(key: Key): string {
  return `bank-payment:${movementText(key)}`;
}

/** The id of the link that gives the movement `key` as the evidence of its payment: `bank-evidence:` and the same JSON. */
export function bankEvidenceId(key: Key): string {
  return `bank-evidence:${movementText(key)}`;
}

/**
 * What a proposal of a payment of a document records: the person it records first, the other side, when it records
 * one; the payment; the link to the bank movement that confirms it; and the document, the payment's one document.
 */
export type PaymentAsked = {
  readonly registers: Person | undefined;
  readonly payment: Payment;
  readonly evidence: BankEvidence;
  readonly document: string;
};

/**
 * What `proposal` paid, when it is the proposal of a payment of a document: its id of the form `paymentProposalId`
 * gives, told from its start only, and its changes, in order, maybe a person recorded, then a payment that names a
 * document, then a link of a payment's bank evidence. Nothing for any other proposal.
 */
export function paymentAsked(proposal: Proposal): PaymentAsked | undefined {
  if (!proposal.id.startsWith(prefix)) {
    return undefined;
  }
  const [first, ...others] = proposal.changes;
  const registers = first?.kind === "record-person" ? first.person : undefined;
  const [recording, linking] = registers === undefined ? proposal.changes : others;
  if (recording?.kind !== "record-payment" || linking?.kind !== "link-bank-evidence") {
    return undefined;
  }
  const [document] = recording.payment.documents;
  return document === undefined
    ? undefined
    : { registers, payment: recording.payment, evidence: linking.evidence, document };
}

/**
 * The proposal of a payment of the document `hash` by the movement `movement`, in whatever state: the last such of
 * `proposals`, in the order kept (`paymentAsked`), its bank evidence that movement; none when none is kept.
 */
export function paymentProposalOf(proposals: readonly Proposal[], hash: string, movement: Key): Proposal | undefined {
  return proposals.findLast((proposal) => {
    const asked = paymentAsked(proposal);
    return asked?.document === hash && bankEvidenceId(asked.evidence) === bankEvidenceId(movement);
  });
}

/** The party of `payment` that is not the business's own side: its receiver when the business paid, else its payer. */
export function otherSideOf(payment: Payment): string {
  return payment.payer === ownSide ? payment.receiver : payment.payer;
}

/** The payment of a document the ledger holds, and the link to the bank movement that is its current evidence, if any. */
export type DocumentPayment = { readonly payment: Payment; readonly evidence: BankEvidence | undefined };

/**
 * The payment of the document whose content is `hash`: the first payment of `ledger`, in the order kept, that names it
 * among its documents, with its current bank evidence (`bankEvidenceOf`); none when no payment names it.
 */
export function documentPayment(ledger: Ledger, hash: string): DocumentPayment | undefined {
  const payment = ledger.payments.find(({ documents }) => documents.includes(hash));
  return payment === undefined ? undefined : { payment, evidence: bankEvidenceOf(ledger, payment.id).at(-1) };
}

/**
 * The day in `zone` of the movement `evidence` names, as `bank` keeps it, whether or not the bank still brings it; none
 * when there is no evidence or the bank keeps no such movement.
 */
export function movementDay(bank: Bank, evidence: Key | undefined, zone: string): string | undefined {
  const kept = evidence === undefined ? undefined : observationOf(bank, evidence);
  return kept === undefined ? undefined : dayIn(kept.movement.date, zone);
}

/**
 * The day in `zone` of the payment `payment` of `ledger`, as the pages name a payment's day: that of the movement that
 * is its current bank evidence (`movementDay`); otherwise the day the owner declared for a cash payment.
 */
export function paymentDay(ledger: Ledger, bank: Bank, payment: string, zone: string): string | undefined {
  return (
    movementDay(bank, bankEvidenceOf(ledger, payment).at(-1), zone) ??
    ledger.payments.find((each) => each.id === payment)?.statedDay
  );
}

/**
 * A document a payment names, by the SHA-256 of its content, with the record of its reading when one is kept and, when
 * it was read, the day it is looked for by (`lookedFor`), the one the line of likeness names it by: its registered
 * item's day, else the date read; none when there is none.
 */
export type PaidDocument = {
  readonly hash: string;
  readonly record: ReadingRecord | undefined;
  readonly date: string | undefined;
};

/** What a movement pays: the payment it is the current evidence of, and that payment's documents, in its order. */
export type MovementPayment = { readonly payment: Payment; readonly documents: readonly PaidDocument[] };

/** What each movement, named by its source and its transaction, pays, if it pays anything. */
export type MovementPayments = (movement: Key) => MovementPayment | undefined;

/**
 * What each movement pays, for a page to ask of each of its rows: the payment of `ledger` whose current bank evidence
 * the movement is (`currentLinkTo`), with each of its documents in its order, its record among `readings` when kept and
 * its day on `ledger` (`PaidDocument`).
 * A movement that is no payment's current evidence, an earlier one replaced among them, pays nothing.
 */
export function movementPayments(ledger: Ledger, readings: readonly ReadingRecord[]): MovementPayments {
  return (movement) => {
    const link = currentLinkTo(ledger, movement);
    const payment = link === undefined ? undefined : ledger.payments.find(({ id }) => id === link.payment);
    return payment === undefined ? undefined : { payment, documents: paidDocuments(ledger, readings, payment) };
  };
}

/**
 * The documents of `payment`, in its order, each with its record among `readings` when kept and its day on `ledger`
 * (`PaidDocument`), as a movement that pays them names them.
 */
export function paidDocuments(
  ledger: Ledger,
  readings: readonly ReadingRecord[],
  payment: Payment,
): readonly PaidDocument[] {
  return payment.documents.map((hash) => paidDocument(ledger, readings, hash));
}

/**
 * The document `hash` with its record among `readings`, when kept, and, when read, the day it is looked for by on
 * `ledger` (`lookedFor`).
 */
function paidDocument(ledger: Ledger, readings: readonly ReadingRecord[], hash: string): PaidDocument {
  const record = readings.find((each) => each.hash === hash);
  return { hash, record, date: record?.state === "read" ? lookedFor(ledger, hash, record.reading).day : undefined };
}

/**
 * The proposal of a payment of a document that recorded the payment `payment` and stands: the first confirmed proposal,
 * in the order kept, that `paymentAsked` tells is one and whose payment is it; none when none is kept.
 */
export function payingOf(proposals: readonly Proposal[], payment: string): Proposal | undefined {
  return proposals.find((proposal) => proposal.state === "confirmed" && paymentAsked(proposal)?.payment.id === payment);
}

/** The payment the proposal of a payment of a document under the request `request` records, if `proposals` hold one. */
export function paymentUnder(proposals: readonly Proposal[], request: string): Payment | undefined {
  const proposal = proposals.find(({ id }) => id === paymentProposalId(request));
  return proposal === undefined ? undefined : paymentAsked(proposal)?.payment;
}
