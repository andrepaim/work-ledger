import { type Obligation, ownSide, sameObligation } from "./ledger.ts";
import type { Centavos } from "./money.ts";
import { accepted, type Outcome } from "./outcome.ts";
import type { People, Person } from "./people.ts";
import { type Books, decide, type Proposal, type ProposalRefusal, suggest } from "./proposals.ts";

// The owner saying, from a recorded person's page of Pessoas, what was agreed with that person: who pays whom, how much,
// for which job. A proposal the owner makes and confirms at once, kept with its decision like any other, and undone the
// same way.

/** Who pays in an agreement: the person pays the business, or the business pays the person. */
export type Payer = "person" | "own-side";

/**
 * An agreement made by hand: the person recorded it is with, who pays, the amount and the job as they are to be
 * recorded, and who asks it, when, under the id of their request, which names its proposal, its decision and its
 * obligation.
 */
export type Agreement = {
  readonly person: Person;
  readonly payer: Payer;
  readonly amount: Centavos;
  readonly job: string;
  readonly request: string;
  readonly author: string;
  readonly at: string;
};

/** What the id of a proposal that records an agreement by hand begins with. */
const agreed = "agreed:";

/** The id of the proposal an agreement under the request `request` makes: `agreed:` and the request's id. */
export function agreedId(request: string): string {
  return `${agreed}${request}`;
}

/** Whether `proposal` is the id of an agreement by hand, of the form `agreedId` gives. */
export function isAgreement(proposal: string): boolean {
  return proposal.startsWith(agreed);
}

/**
 * The obligation an agreement records: under `agreement:` and the request's id; when the person pays, the person owes
 * the business's own side for the contract; when the business pays, its own side owes the person for a service.
 */
export function agreedObligation(agreement: Agreement): Obligation {
  const { person, payer, amount, job, request } = agreement;
  const pays = payer === "person";
  return {
    id: `agreement:${request}`,
    debtor: pays ? person.id : ownSide,
    creditor: pays ? ownSide : person.id,
    amount,
    job,
    purpose: { kind: pays ? "contract" : "service" },
  };
}

/**
 * Records `agreement` on `books`: it suggests a proposal, under `agreedId`, with one change that records its obligation
 * (`agreedObligation`), then confirms it, against its first version, under the request's id; both, or neither. The same
 * request again, while its proposal stands confirmed with that same obligation, is no new decision: `books` as they
 * are. Refused, changing nothing, when `suggest` or `decide` refuses, such as for a request taken already for another
 * agreement, or one whose proposal waits again once undone.
 */
export function agreeWith(books: Books, agreement: Agreement): Outcome<Books, ProposalRefusal> {
  const { request, author, at } = agreement;
  const obligation = agreedObligation(agreement);
  const done = agreedUnder(books.proposals, request);
  if (done !== undefined && sameObligation(done, obligation)) {
    return accepted(books);
  }
  const id = agreedId(request);
  const suggested = suggest(books, { id, changes: [{ kind: "record-obligation", obligation }] });
  return suggested.ok
    ? decide(suggested.value, { id: request, proposal: id, expectedVersion: 1, author, at, action: "confirm" })
    : suggested;
}

/** The obligation the agreement under the request `request` recorded, when `proposals` hold its proposal confirmed. */
export function agreedUnder(proposals: readonly Proposal[], request: string): Obligation | undefined {
  const proposal = proposals.find(({ id }) => id === agreedId(request));
  return proposal?.state === "confirmed" ? agreementAsked(proposal) : undefined;
}

/**
 * The obligation an agreement by hand asks to record: that of a proposal whose id is an agreement's (`isAgreement`)
 * and whose one change records an obligation; nothing for any other proposal.
 */
export function agreementAsked(proposal: Proposal): Obligation | undefined {
  const [change, ...rest] = proposal.changes;
  return isAgreement(proposal.id) && change?.kind === "record-obligation" && rest.length === 0
    ? change.obligation
    : undefined;
}

/** The party of an agreement's obligation that is not the business's own side: the person it is with. */
export function agreedParty(obligation: Obligation): string {
  return obligation.debtor === ownSide ? obligation.creditor : obligation.debtor;
}

/**
 * The agreement by hand with the person `person` that `proposals` hold confirmed, the last in their order; none when
 * none is.
 */
export function agreementOf(proposals: readonly Proposal[], person: string): Proposal | undefined {
  return proposals.findLast((proposal) => {
    const obligation = agreementAsked(proposal);
    return proposal.state === "confirmed" && obligation !== undefined && agreedParty(obligation) === person;
  });
}

/** Why confirming again an agreement by hand would record it with someone who is no person recorded. */
export type AgreeAgainRefusal = { readonly reason: "party-not-recorded"; readonly person: string };

/**
 * Why confirming again `proposal`, an agreement by hand waiting after its decision was undone, would record an
 * obligation with someone who is no person: the person it is with is not recorded in `people` any more. Nothing for any
 * other proposal, or when they are.
 */
export function agreeAgainRefusal(people: People, proposal: Proposal): AgreeAgainRefusal | undefined {
  const obligation = agreementAsked(proposal);
  if (obligation === undefined) {
    return undefined;
  }
  const party = agreedParty(obligation);
  return people.some(({ id }) => id === party) ? undefined : { reason: "party-not-recorded", person: party };
}
