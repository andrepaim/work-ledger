import { settlementAsked } from "./agreements.ts";
import { cashAsked } from "./cash.ts";
import { paymentAsked } from "./document-payments.ts";
import { toldAsked } from "./notices.ts";
import type { Change, PeopleChange, Proposal } from "./proposals.ts";
import { reimbursementAsked } from "./reimbursements.ts";
import { settledAmountAsked } from "./settled-amounts.ts";

// What waits for the owner's decision, counted by kind, as Hoje tells it.

/** The kinds of decision that wait, in the order a proposal is told one of them. */
export const waitingKinds = ["items", "payments", "asks", "people", "relinks", "others"] as const;

/**
 * A kind of decision that waits: an item read from a receipt, a payment of a document by a movement of the bank or a
 * payment of an agreement, something asked in the chat, who is who, a payment to re-link to the bank, or any other.
 */
export type WaitingKind = (typeof waitingKinds)[number];

/** How many proposals wait for a decision, in all and of each kind. */
export type Waiting = { readonly total: number } & Readonly<Record<WaitingKind, number>>;

/** The kinds of change to the people, those of `PeopleChange`; every other kind is a change to the ledger. */
const peopleKinds: readonly Change["kind"][] = [
  "record-person",
  "add-identifier",
  "remove-identifier",
  "rename-person",
] satisfies readonly PeopleChange["kind"][];

/**
 * Each kind but a payment, something asked in the chat and the last, with what a proposal's changes hold to be of it, in the order they
 * are looked at.
 */
const rules: readonly (readonly [WaitingKind, (changes: readonly Change[]) => boolean])[] = [
  ["items", (changes) => changes.some((change) => change.kind === "record-item")],
  ["people", (changes) => changes.length > 0 && changes.every((change) => peopleKinds.includes(change.kind))],
  ["relinks", (changes) => changes.some((change) => change.kind === "relink-bank-evidence")],
];

/** Whether a proposal waits for a decision: suggested, or left pending. */
export function waits(proposal: Proposal): boolean {
  return proposal.state === "suggested" || proposal.state === "pending";
}

/**
 * The kind of decision a proposal asks for: a payment of a document when it is the proposal of one (`paymentAsked`), or
 * of a payment said of an agreement (`settlementAsked`); something asked in the chat when it is the proposal of a
 * reimbursement asked (`reimbursementAsked`), of a payment told (`toldAsked`) or of an amount agreed in the chat
 * (`settledAmountAsked`); else the first that fits: an item read from a receipt when one of its
 * changes records an item; who is who when its
 * changes are all changes to the people, and it has some; a payment to re-link when one of its changes replaces a
 * payment's bank evidence; and else another.
 */
export function waitingKindOf(proposal: Proposal): WaitingKind {
  if (
    cashAsked(proposal) !== undefined ||
    paymentAsked(proposal) !== undefined ||
    settlementAsked(proposal) !== undefined
  ) {
    return "payments";
  }
  if (
    reimbursementAsked(proposal) !== undefined ||
    toldAsked(proposal) !== undefined ||
    settledAmountAsked(proposal) !== undefined
  ) {
    return "asks";
  }
  return rules.find(([, fits]) => fits(proposal.changes))?.[0] ?? "others";
}

/**
 * How many of `proposals` wait for a decision and record an item of `job` among their changes, each counted once; a
 * decided one is not counted.
 */
export function waitingItemsFor(proposals: readonly Proposal[], job: string): number {
  const ofJob = (change: Change) => change.kind === "record-item" && change.item.job === job;
  return proposals.filter((proposal) => waits(proposal) && proposal.changes.some(ofJob)).length;
}

/** How many of `proposals` wait for a decision, and how many of those are of each kind; a decided one is not counted. */
export function waitingByKind(proposals: readonly Proposal[]): Waiting {
  const kinds = proposals.filter(waits).map(waitingKindOf);
  const count = (kind: WaitingKind) => kinds.filter((each) => each === kind).length;
  return {
    total: kinds.length,
    items: count("items"),
    payments: count("payments"),
    asks: count("asks"),
    people: count("people"),
    relinks: count("relinks"),
    others: count("others"),
  };
}
