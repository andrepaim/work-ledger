import { agreedParty } from "./agreements.ts";
import type { Obligation } from "./ledger.ts";
import type { People, Person } from "./people.ts";
import type { Proposal } from "./proposals.ts";

// A reimbursement asked in the chat, as the owner answers it in A conferir (`reimbursement-asks.ts`): the ids its
// proposal and its obligation take, how a proposal is told to be one and what it records. Nothing is decided here.

/** What the id of the proposal of a reimbursement asked begins with. */
const prefix = "reimbursed:";

/** The id of the proposal of a reimbursement asked, answered under the request `request`: `reimbursed:` and its id. */
export function reimbursedId(request: string): string {
  return `${prefix}${request}`;
}

/** Whether `proposal` is the id of a reimbursement asked, of the form `reimbursedId` gives, told from its start only. */
export function isReimbursed(proposal: string): boolean {
  return proposal.startsWith(prefix);
}

/** The id of the obligation a reimbursement asked records under the request `request`: `reimbursement:` and its id. */
export function reimbursementObligationId(request: string): string {
  return `reimbursement:${request}`;
}

/**
 * What a proposal of a reimbursement asked records: the person it records first, the other side, when it records one;
 * and the obligation, a reimbursement, with the item it points at.
 */
export type ReimbursementAsked = {
  readonly registers: Person | undefined;
  readonly obligation: Obligation;
  readonly item: string;
};

/**
 * What `proposal` records, when it is the proposal of a reimbursement asked: its id of the form `reimbursedId` gives
 * (`isReimbursed`), and its changes, in order, maybe a person recorded, then an obligation whose purpose is a
 * reimbursement, and nothing else. Nothing for any other proposal.
 */
export function reimbursementAsked(proposal: Proposal): ReimbursementAsked | undefined {
  if (!isReimbursed(proposal.id)) {
    return undefined;
  }
  const [first, ...others] = proposal.changes;
  const registers = first?.kind === "record-person" ? first.person : undefined;
  const [recording, ...rest] = registers === undefined ? proposal.changes : others;
  const purpose = recording?.kind === "record-obligation" ? recording.obligation.purpose : undefined;
  return recording?.kind === "record-obligation" && purpose?.kind === "reimbursement" && rest.length === 0
    ? { registers, obligation: recording.obligation, item: purpose.item }
    : undefined;
}

/**
 * The proposal of a reimbursement asked of the item `item`, in whatever state: the last such of `proposals`, in the
 * order kept (`reimbursementAsked`); none when none is kept.
 */
export function reimbursementProposalOf(proposals: readonly Proposal[], item: string): Proposal | undefined {
  return proposals.findLast((proposal) => reimbursementAsked(proposal)?.item === item);
}

/** Why confirming again a reimbursement asked would record it with someone who is no person recorded. */
export type ReimburseAgainRefusal = { readonly reason: "party-not-recorded"; readonly person: string };

/**
 * Why confirming again `proposal`, a reimbursement asked waiting after its decision was undone, would record an
 * obligation with someone who is no person: it records no person first, and the other side of its obligation
 * (`agreedParty`) is not recorded in `people` any more. Nothing for any other proposal, or when they are.
 */
export function reimburseAgainRefusal(people: People, proposal: Proposal): ReimburseAgainRefusal | undefined {
  const asked = reimbursementAsked(proposal);
  if (asked === undefined || asked.registers !== undefined) {
    return undefined;
  }
  const party = agreedParty(asked.obligation);
  return people.some(({ id }) => id === party) ? undefined : { reason: "party-not-recorded", person: party };
}
