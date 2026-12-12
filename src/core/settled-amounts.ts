import { agreedParty, agreementObligationId } from "./agreements.ts";
import type { Obligation } from "./ledger.ts";
import type { Notice } from "./notices.ts";
import type { People } from "./people.ts";
import type { Proposal } from "./proposals.ts";

// An amount the chat says the two sides settled, as the owner answers it in A conferir (`agreement-asks.ts`): the ids
// its proposal and its obligation take, how a proposal is told to be one and to answer which ask, what it records and
// whether it can be confirmed again. Nothing is decided here.

/** What the id of the proposal of an amount agreed in the chat begins with. */
const prefix = "settled-amount:";

/** The id of the proposal of an amount agreed in the chat, answered under the request `request`. */
export function settledAmountId(request: string): string {
  return `${prefix}${request}`;
}

/** Whether `proposal` is the id of an amount agreed in the chat, of the form `settledAmountId` gives, from its start only. */
export function isSettledAmount(proposal: string): boolean {
  return proposal.startsWith(prefix);
}

/**
 * The request an agreement told is recorded under when answered under the request `request`, as `agreedObligation`
 * names its obligation by it: the JSON of the request's id, the notice's day and the id of its first message, so that
 * the obligation, and through it the proposal, says which ask of the chat it answers.
 */
export function settledAmountRequest(request: string, notice: Notice): string {
  return JSON.stringify([request, notice.day, notice.message]);
}

/**
 * What `proposal` records, when it is the proposal of an amount agreed in the chat: its id of the form
 * `settledAmountId` gives (`isSettledAmount`), and one change, which records an obligation. Nothing for any other
 * proposal.
 */
export function settledAmountAsked(proposal: Proposal): Obligation | undefined {
  const [change, ...rest] = proposal.changes;
  return isSettledAmount(proposal.id) && change?.kind === "record-obligation" && rest.length === 0
    ? change.obligation
    : undefined;
}

/**
 * The proposal of an amount agreed in the chat, in whatever state, that answers the ask the notice `notice` says: the
 * last such of `proposals`, in the order kept (`settledAmountAsked`), whose obligation is under the id an agreement
 * under its request and that notice takes (`settledAmountRequest`); none when none is kept.
 */
export function settledAmountProposalOf(proposals: readonly Proposal[], notice: Notice): Proposal | undefined {
  return proposals.findLast((proposal) => {
    const request = proposal.id.slice(prefix.length);
    return settledAmountAsked(proposal)?.id === agreementObligationId(settledAmountRequest(request, notice));
  });
}

/**
 * Why confirming again an amount agreed in the chat would record what nobody chose: the owner said it is no agreement,
 * so its obligation holds no job, nor a side the owner chose (`no-choice`); or the person it is with is no person
 * recorded any more (`party-not-recorded`).
 */
export type SettleAmountAgainRefusal =
  | { readonly reason: "no-choice" }
  | { readonly reason: "party-not-recorded"; readonly person: string };

/**
 * Why confirming again `proposal`, an amount agreed in the chat waiting after its decision was undone, would be refused:
 * its obligation holds no job, the owner having said it is no agreement; or the person it is with is not recorded in
 * `people` any more. Nothing for any other proposal, or when neither is so.
 */
export function settleAmountAgainRefusal(people: People, proposal: Proposal): SettleAmountAgainRefusal | undefined {
  const obligation = settledAmountAsked(proposal);
  if (obligation === undefined) {
    return undefined;
  }
  if (obligation.job === "") {
    return { reason: "no-choice" };
  }
  const party = agreedParty(obligation);
  return people.some(({ id }) => id === party) ? undefined : { reason: "party-not-recorded", person: party };
}
