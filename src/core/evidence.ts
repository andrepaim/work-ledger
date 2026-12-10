import type { Bank, Movement, Observation } from "./bank.ts";
import type { BankEvidence, Ledger, Payment } from "./ledger.ts";
import type { Centavos } from "./money.ts";
import { accepted, type Outcome, refused } from "./outcome.ts";

/**
 * How far the bank confirms a payment: not at all; by the transaction first linked to it; by a transaction that
 * replaced earlier evidence; or no longer, because the bank stopped bringing the transaction of its current evidence.
 */
export type BankConfirmation = "none" | "confirmed" | "to-re-link" | "re-linked";

/**
 * What moves a payment's bank confirmation: its first evidence is linked; a re-read of the bank no longer brings the
 * current evidence; a re-read brings it again; or the current evidence is replaced by another transaction.
 */
export type BankEvent = "link" | "goes-missing" | "returns" | "relink";

/**
 * The lifecycle of a payment's bank confirmation: for each state, where each event leads. `previous` is the state the
 * payment had before its evidence went missing. A link or a replacement the chart does not list is refused; a re-read
 * it does not list leaves the state as it is.
 */
export const bankConfirmationChart: Readonly<
  Record<BankConfirmation, Readonly<Partial<Record<BankEvent, BankConfirmation | "previous">>>>
> = {
  none: { link: "confirmed" },
  confirmed: { "goes-missing": "to-re-link" },
  "to-re-link": { returns: "previous", relink: "re-linked" },
  "re-linked": { "goes-missing": "to-re-link" },
};

export type EvidenceRefusal =
  | { readonly reason: "duplicate-id"; readonly id: string }
  | { readonly reason: "unknown-payment"; readonly id: string }
  | { readonly reason: "already-has-evidence"; readonly current: string }
  | { readonly reason: "stale-evidence"; readonly current: string | undefined }
  | { readonly reason: "evidence-still-present" }
  | { readonly reason: "unknown-transaction"; readonly source: Movement["source"]; readonly transaction: string }
  | { readonly reason: "transaction-missing"; readonly since: string }
  | { readonly reason: "other-amount"; readonly amount: Centavos }
  | { readonly reason: "other-direction"; readonly direction: Movement["direction"] }
  | { readonly reason: "evidence-of-another-payment"; readonly payment: string }
  | { readonly reason: "unknown-evidence"; readonly id: string }
  | { readonly reason: "evidence-relinked"; readonly evidence: string; readonly other: string };

/** What identifies a bank transaction: its source and the source's id for it. */
export type Key = Pick<Movement, "source" | "transaction">;

/** The bank evidence given to a payment, oldest first. The last is its current evidence. */
export function bankEvidenceOf(ledger: Ledger, payment: string): readonly BankEvidence[] {
  return ledger.bankEvidence.filter((each) => each.payment === payment);
}

/**
 * The state of a payment's bank confirmation, from its evidence and what the bank last brought. The ledger keeps only
 * the links: the state is never stored.
 */
export function bankConfirmation(ledger: Ledger, bank: Bank, payment: string): BankConfirmation {
  const evidence = bankEvidenceOf(ledger, payment);
  const current = evidence.at(-1);
  if (current === undefined) {
    return "none";
  }
  if (observationOf(bank, current)?.missingSince !== undefined) {
    return "to-re-link";
  }
  return evidence.length === 1 ? "confirmed" : "re-linked";
}

/**
 * Gives a payment its first bank evidence: a transaction the bank keeps and still brings, of the payment's own amount
 * before refunds, and not the current evidence of any payment. Replacing evidence is `relinkBankEvidence`.
 */
export function linkBankEvidence(ledger: Ledger, bank: Bank, evidence: BankEvidence): Outcome<Ledger, EvidenceRefusal> {
  const payment = paymentToLink(ledger, evidence);
  if (!payment.ok) {
    return payment;
  }
  const current = bankEvidenceOf(ledger, evidence.payment).at(-1);
  if (current !== undefined) {
    return refused({ reason: "already-has-evidence", current: current.id });
  }
  return linked(ledger, bank, payment.value, evidence, undefined);
}

/**
 * Replaces a payment's current bank evidence, the link `replaces`, once the bank no longer brings it. The new
 * transaction must hold as a first link would, and go in the same direction as the one it replaces. The earlier
 * evidence stays as the payment's history. A replacement prepared against a link that is no longer current is refused.
 */
export function relinkBankEvidence(
  ledger: Ledger,
  bank: Bank,
  evidence: BankEvidence,
  replaces: string,
): Outcome<Ledger, EvidenceRefusal> {
  const payment = paymentToLink(ledger, evidence);
  if (!payment.ok) {
    return payment;
  }
  const current = bankEvidenceOf(ledger, evidence.payment).at(-1);
  if (current?.id !== replaces) {
    return refused({ reason: "stale-evidence", current: current?.id });
  }
  const replaced = observationOf(bank, current);
  if (replaced?.missingSince === undefined) {
    return refused({ reason: "evidence-still-present" });
  }
  return linked(ledger, bank, payment.value, evidence, replaced);
}

/**
 * Takes a payment's bank evidence out, as undoing the decision that linked it does: only the payment's only link, its
 * first and never replaced, so that the payment is left with no evidence and its bank confirmation is `none` again.
 * Refused when the ledger holds no evidence of that id, or once the payment's evidence was re-linked, naming the
 * payment's first other link: what replaced it rests on it.
 */
export function unlinkBankEvidence(ledger: Ledger, id: string): Outcome<Ledger, EvidenceRefusal> {
  const kept = ledger.bankEvidence.find((each) => each.id === id);
  if (kept === undefined) {
    return refused({ reason: "unknown-evidence", id });
  }
  const other = bankEvidenceOf(ledger, kept.payment).find((each) => each !== kept);
  if (other !== undefined) {
    return refused({ reason: "evidence-relinked", evidence: id, other: other.id });
  }
  return accepted({ ...ledger, bankEvidence: ledger.bankEvidence.filter((each) => each !== kept) });
}

function paymentToLink(ledger: Ledger, evidence: BankEvidence): Outcome<Payment, EvidenceRefusal> {
  if (ledger.bankEvidence.some((each) => each.id === evidence.id)) {
    return refused({ reason: "duplicate-id", id: evidence.id });
  }
  const payment = ledger.payments.find((each) => each.id === evidence.payment);
  return payment === undefined ? refused({ reason: "unknown-payment", id: evidence.payment }) : accepted(payment);
}

/** Adds the evidence, if its transaction can support the payment in place of `replaced`, the observation it replaces. */
function linked(
  ledger: Ledger,
  bank: Bank,
  payment: Payment,
  evidence: BankEvidence,
  replaced: Observation | undefined,
): Outcome<Ledger, EvidenceRefusal> {
  const observation = observationOf(bank, evidence);
  if (observation === undefined) {
    return refused({ reason: "unknown-transaction", source: evidence.source, transaction: evidence.transaction });
  }
  const { movement, missingSince } = observation;
  if (missingSince !== undefined) {
    return refused({ reason: "transaction-missing", since: missingSince });
  }
  if (movement.amount !== payment.amount) {
    return refused({ reason: "other-amount", amount: movement.amount });
  }
  if (replaced !== undefined && movement.direction !== replaced.movement.direction) {
    return refused({ reason: "other-direction", direction: movement.direction });
  }
  const supported = currentLinkTo(ledger, evidence);
  if (supported !== undefined) {
    return refused({ reason: "evidence-of-another-payment", payment: supported.payment });
  }
  return accepted({ ...ledger, bankEvidence: [...ledger.bankEvidence, evidence] });
}

/** The link through which the transaction is the current evidence of a payment, if it is the current evidence of one. */
export function currentLinkTo(ledger: Ledger, key: Key): BankEvidence | undefined {
  return ledger.bankEvidence.find(
    (each) => sameTransaction(each, key) && bankEvidenceOf(ledger, each.payment).at(-1) === each,
  );
}

/**
 * The observation kept under the key. Evidence is linked only to a kept observation and the bank never removes one, so
 * for evidence in the ledger it is always found when the ledger and the bank are kept together, as the store keeps them.
 */
export function observationOf(bank: Bank, key: Key): Observation | undefined {
  return bank.observations.find((each) => sameTransaction(each.movement, key));
}

function sameTransaction(left: Key, right: Key): boolean {
  return left.source === right.source && left.transaction === right.transaction;
}
