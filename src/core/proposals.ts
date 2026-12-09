import type { Bank } from "./bank.ts";
import { type EvidenceRefusal, linkBankEvidence, relinkBankEvidence } from "./evidence.ts";
import {
  type Allocation,
  allocate,
  assignJob,
  type BankEvidence,
  type Item,
  type Ledger,
  type Obligation,
  type Payment,
  type Refund,
  type Refusal,
  recordItem,
  recordObligation,
  recordPayment,
  recordRefund,
  withdraw,
} from "./ledger.ts";
import { accepted, type Outcome, refused } from "./outcome.ts";

/** One change to the ledger that a proposal asks for. */
export type Change =
  | { readonly kind: "record-item"; readonly item: Item }
  | { readonly kind: "record-payment"; readonly payment: Payment }
  | { readonly kind: "record-obligation"; readonly obligation: Obligation }
  | { readonly kind: "allocate"; readonly allocation: Allocation }
  | { readonly kind: "assign-job"; readonly payment: string; readonly job: string }
  | { readonly kind: "withdraw"; readonly allocation: string }
  | { readonly kind: "refund"; readonly refund: Refund }
  | { readonly kind: "link-bank-evidence"; readonly evidence: BankEvidence }
  | { readonly kind: "relink-bank-evidence"; readonly evidence: BankEvidence; readonly replaces: string };

export type ProposalState = "suggested" | "pending" | "confirmed" | "corrected" | "rejected";

export type Action = "confirm" | "correct" | "reject" | "defer";

/**
 * The lifecycle of a proposal: for each state, where each action leads. An action a state does not list is refused.
 * A decided proposal stays decided.
 */
export const proposalChart: Readonly<Record<ProposalState, Readonly<Partial<Record<Action, ProposalState>>>>> = {
  suggested: { confirm: "confirmed", correct: "corrected", reject: "rejected", defer: "pending" },
  pending: { confirm: "confirmed", correct: "corrected", reject: "rejected" },
  confirmed: {},
  corrected: {},
  rejected: {},
};

/**
 * A person's decision on a proposal. `id` identifies the request, so that the same one arriving twice counts once.
 * `expectedVersion` is the version of the proposal the person was looking at.
 */
export type Command = {
  readonly id: string;
  readonly proposal: string;
  readonly expectedVersion: number;
  readonly author: string;
  readonly at: string;
} & (
  | { readonly action: "confirm" | "reject" | "defer" }
  | { readonly action: "correct"; readonly changes: readonly Change[] }
);

/**
 * Changes suggested for the ledger, and what was decided about them. `changes` stays as suggested; a correction
 * carries its own changes in `decisions`, which lists every decision taken, oldest first.
 */
export type Proposal = {
  readonly id: string;
  readonly state: ProposalState;
  readonly version: number;
  readonly changes: readonly Change[];
  readonly decisions: readonly Command[];
};

/**
 * The ledger together with the proposals about it, and the bank that a change linking evidence is checked against.
 * Only a confirmed or corrected proposal changes the ledger, and no decision changes the bank.
 */
export type Books = {
  readonly ledger: Ledger;
  readonly bank: Bank;
  readonly proposals: readonly Proposal[];
};

export type ProposalRefusal =
  | { readonly reason: "duplicate-id"; readonly id: string }
  | { readonly reason: "no-changes" }
  | { readonly reason: "unknown-proposal"; readonly id: string }
  | { readonly reason: "stale-version"; readonly current: number }
  | { readonly reason: "not-allowed"; readonly state: ProposalState; readonly action: Action }
  | { readonly reason: "change-refused"; readonly index: number; readonly refusal: Refusal | EvidenceRefusal };

/** Adds a proposal for someone to decide on. The ledger stays as it is. */
export function suggest(
  books: Books,
  suggestion: { readonly id: string; readonly changes: readonly Change[] },
): Outcome<Books, ProposalRefusal> {
  const { id, changes } = suggestion;
  if (books.proposals.some((proposal) => proposal.id === id)) {
    return refused({ reason: "duplicate-id", id });
  }
  if (changes.length === 0) {
    return refused({ reason: "no-changes" });
  }
  const proposal: Proposal = { id, state: "suggested", version: 1, changes, decisions: [] };
  return accepted({ ...books, proposals: [...books.proposals, proposal] });
}

/**
 * Takes a decision on a proposal. Confirming applies all of its changes to the ledger, or none if one is refused;
 * correcting applies the command's changes instead. A command already taken changes nothing, and one made on an
 * outdated version is refused.
 */
export function decide(books: Books, command: Command): Outcome<Books, ProposalRefusal> {
  const proposal = books.proposals.find((each) => each.id === command.proposal);
  if (proposal === undefined) {
    return refused({ reason: "unknown-proposal", id: command.proposal });
  }
  if (proposal.decisions.some((decision) => decision.id === command.id)) {
    return accepted(books);
  }
  if (command.expectedVersion !== proposal.version) {
    return refused({ reason: "stale-version", current: proposal.version });
  }
  const state = proposalChart[proposal.state][command.action];
  if (state === undefined) {
    return refused({ reason: "not-allowed", state: proposal.state, action: command.action });
  }
  const applied = apply(books.ledger, books.bank, changesToApply(proposal, command));
  if (!applied.ok) {
    return applied;
  }
  const decided: Proposal = {
    ...proposal,
    state,
    version: proposal.version + 1,
    decisions: [...proposal.decisions, command],
  };
  return accepted({
    ...books,
    ledger: applied.value,
    proposals: books.proposals.map((each) => (each === proposal ? decided : each)),
  });
}

/** What a decision changes in the ledger, or `undefined` for a correction that proposes nothing. */
function changesToApply(proposal: Proposal, command: Command): readonly Change[] | undefined {
  if (command.action === "confirm") {
    return proposal.changes;
  }
  if (command.action === "correct") {
    return command.changes.length === 0 ? undefined : command.changes;
  }
  return [];
}

function apply(ledger: Ledger, bank: Bank, changes: readonly Change[] | undefined): Outcome<Ledger, ProposalRefusal> {
  if (changes === undefined) {
    return refused({ reason: "no-changes" });
  }
  let current = ledger;
  for (const [index, change] of changes.entries()) {
    const outcome = applyOne(current, bank, change);
    if (!outcome.ok) {
      return refused({ reason: "change-refused", index, refusal: outcome.refusal });
    }
    current = outcome.value;
  }
  return accepted(current);
}

function applyOne(ledger: Ledger, bank: Bank, change: Change): Outcome<Ledger, Refusal | EvidenceRefusal> {
  switch (change.kind) {
    case "record-item":
      return recordItem(ledger, change.item);
    case "record-payment":
      return recordPayment(ledger, change.payment);
    case "record-obligation":
      return recordObligation(ledger, change.obligation);
    case "allocate":
      return allocate(ledger, change.allocation);
    case "assign-job":
      return assignJob(ledger, change.payment, change.job);
    case "withdraw":
      return withdraw(ledger, change.allocation);
    case "refund":
      return recordRefund(ledger, change.refund);
    case "link-bank-evidence":
      return linkBankEvidence(ledger, bank, change.evidence);
    case "relink-bank-evidence":
      return relinkBankEvidence(ledger, bank, change.evidence, change.replaces);
  }
}
