import {
  type Allocation,
  available,
  type Ledger,
  type Obligation,
  openBalance,
  ownSide,
  type Payment,
  sameObligation,
} from "./ledger.ts";
import { type Centavos, centavos } from "./money.ts";
import { accepted, type Outcome, refused } from "./outcome.ts";
import type { People, Person } from "./people.ts";
import { type Books, type Change, decide, type Proposal, type ProposalRefusal, suggest } from "./proposals.ts";
import { paymentJob } from "./totals.ts";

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
  readonly plan?: Obligation["plan"];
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

/** The id of the obligation an agreement under the request `request` records: `agreement:` and the request's id. */
export function agreementObligationId(request: string): string {
  return `agreement:${request}`;
}

/**
 * The obligation an agreement records: under `agreementObligationId` of the request; when the person pays, the person
 * owes the business's own side for the contract; when the business pays, its own side owes the person for a service.
 */
export function agreedObligation(
  agreement: Pick<Agreement, "person" | "payer" | "amount" | "job" | "request" | "plan">,
): Obligation {
  const { person, payer, amount, job, request } = agreement;
  const pays = payer === "person";
  return {
    id: agreementObligationId(request),
    ...(agreement.plan === undefined ? {} : { plan: agreement.plan }),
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
 * The obligations of `ledger` between the person `person` and the business's own side, of either side, in the ledger's
 * order: what was agreed with them, however it was recorded; never one of theirs with someone else.
 */
export function agreementsWith(ledger: Ledger, person: string): readonly Obligation[] {
  return ledger.obligations.filter(
    ({ debtor, creditor }) =>
      (debtor === person && creditor === ownSide) || (debtor === ownSide && creditor === person),
  );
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

// The owner saying, from the same page, that a payment recorded with the person is of one of their agreements: the
// payment is put towards the agreement's obligation, its job confirmed first when it had none. A proposal the owner makes
// and confirms at once, kept with its decision and undone like any other.

/**
 * Whether `payment` may be of the agreement `obligation`, on `ledger`: its payer is the obligation's debtor and its
 * receiver its creditor; something of it is still available (`available`) and something of the obligation still open
 * (`openBalance`); and the job it counts for (`paymentJob`) is the obligation's, or none. A payment that counts for
 * another job, through its own job or through its document's item, may not.
 */
export function maySettle(ledger: Ledger, payment: Payment, obligation: Obligation): boolean {
  const job = paymentJob(ledger, payment);
  return (
    payment.payer === obligation.debtor &&
    payment.receiver === obligation.creditor &&
    available(ledger, payment) > 0 &&
    openBalance(ledger, obligation) > 0 &&
    (job === undefined || job === obligation.job)
  );
}

/**
 * A payment said to be of an agreement: the payment and the obligation as the ledger keeps them, and who asks it, when,
 * under the id of their request, which names its proposal, its decision and its allocation.
 */
export type Settling = {
  readonly payment: Payment;
  readonly obligation: Obligation;
  readonly request: string;
  readonly author: string;
  readonly at: string;
};

/** What the id of a proposal that says a payment is of an agreement begins with. */
const settled = "settled:";

/** The id of the proposal a payment said of an agreement under the request `request` makes: `settled:` and its id. */
export function settledId(request: string): string {
  return `${settled}${request}`;
}

/** Whether `proposal` is the id of a payment said of an agreement, of the form `settledId` gives. */
export function isSettling(proposal: string): boolean {
  return proposal.startsWith(settled);
}

/** Why a payment cannot be said of an agreement: it may not be of it (`maySettle`), or the engine refuses it. */
export type SettleRefusal = ProposalRefusal | { readonly reason: "may-not-settle" };

/**
 * Records on `books` that `settling`'s payment is of its agreement: it suggests a proposal, under `settledId`, whose
 * changes confirm the payment to the agreement's job when it is confirmed to none, and only then, and put towards the
 * obligation, under `settlement:` and the request's id, the lesser of what the payment has available and what the
 * obligation has open; then confirms it, against its first version, under the request's id; both, or neither. The same
 * request again, while its proposal stands confirmed putting the same payment towards the same obligation, is no new
 * decision: `books` as they are. Refused, changing nothing, when the payment may not be of the agreement
 * (`maySettle`), and when `suggest` or `decide` refuses, such as for a request taken already, or one whose proposal waits
 * again once undone.
 */
export function settleWith(books: Books, settling: Settling): Outcome<Books, SettleRefusal> {
  const { payment, obligation, request, author, at } = settling;
  const done = settledUnder(books.proposals, request);
  if (done !== undefined && done.payment === payment.id && done.obligation === obligation.id) {
    return accepted(books);
  }
  if (!maySettle(books.ledger, payment, obligation)) {
    return refused({ reason: "may-not-settle" });
  }
  const amount = centavos(Math.min(available(books.ledger, payment), openBalance(books.ledger, obligation)));
  const allocation: Allocation = {
    id: `settlement:${request}`,
    payment: payment.id,
    obligation: obligation.id,
    amount,
  };
  const assigning: readonly Change[] =
    payment.job === undefined ? [{ kind: "assign-job", payment: payment.id, job: obligation.job }] : [];
  const id = settledId(request);
  const suggested = suggest(books, { id, changes: [...assigning, { kind: "allocate", allocation }] });
  return suggested.ok
    ? decide(suggested.value, { id: request, proposal: id, expectedVersion: 1, author, at, action: "confirm" })
    : suggested;
}

/** What a payment said of an agreement asks: the allocation it makes, and the job it confirms first, if it does. */
export type SettlementAsked = { readonly allocation: Allocation; readonly job: string | undefined };

/**
 * What a payment said of an agreement asks: that of a proposal whose id is a settlement's (`isSettling`) and whose
 * changes are one that puts a payment towards an obligation, maybe after one that confirms that payment's job; nothing
 * for any other proposal.
 */
export function settlementAsked(proposal: Proposal): SettlementAsked | undefined {
  const [first, second, ...rest] = proposal.changes;
  const [assigning, allocating] = second === undefined ? [undefined, first] : [first, second];
  if (!isSettling(proposal.id) || allocating?.kind !== "allocate" || rest.length > 0) {
    return undefined;
  }
  const { allocation } = allocating;
  if (assigning === undefined) {
    return { allocation, job: undefined };
  }
  return assigning.kind === "assign-job" && assigning.payment === allocation.payment
    ? { allocation, job: assigning.job }
    : undefined;
}

/** The allocation the payment said of an agreement under `request` made, when `proposals` hold its proposal confirmed. */
export function settledUnder(proposals: readonly Proposal[], request: string): Allocation | undefined {
  const proposal = proposals.find(({ id }) => id === settledId(request));
  return proposal?.state === "confirmed" ? settlementAsked(proposal)?.allocation : undefined;
}

/**
 * The payment said of an agreement with the person `person` that `proposals` hold confirmed, the last in their order:
 * one whose allocation names an obligation of `ledger` of which the person is the party (`agreedParty`); none when none
 * is.
 */
export function settlementOf(proposals: readonly Proposal[], ledger: Ledger, person: string): Proposal | undefined {
  return proposals.findLast((proposal) => {
    const asked = settlementAsked(proposal);
    const obligation = ledger.obligations.find(({ id }) => id === asked?.allocation.obligation);
    return proposal.state === "confirmed" && obligation !== undefined && agreedParty(obligation) === person;
  });
}

/**
 * The proposal, in whatever state, that says the payment `payment` is of the agreement `obligation`: the last such of
 * `proposals`, in the order kept (`settlementAsked`); none when none is kept.
 */
export function settlementProposalOf(
  proposals: readonly Proposal[],
  payment: string,
  obligation: string,
): Proposal | undefined {
  return proposals.findLast((proposal) => {
    const allocation = settlementAsked(proposal)?.allocation;
    return allocation?.payment === payment && allocation.obligation === obligation;
  });
}

/** Why confirming again a payment said of an agreement would put it where it may not go. */
export type SettleAgainRefusal = { readonly reason: "may-not-settle"; readonly allocation: string };

/**
 * Why confirming again `proposal`, a payment said of an agreement waiting after its decision was undone, would put the
 * payment towards an obligation it may not be of on `ledger` (`maySettle`), or one of the two is no longer kept. Nothing
 * for any other proposal, or when it may.
 */
export function settleAgainRefusal(ledger: Ledger, proposal: Proposal): SettleAgainRefusal | undefined {
  const allocation = settlementAsked(proposal)?.allocation;
  if (allocation === undefined) {
    return undefined;
  }
  const payment = ledger.payments.find(({ id }) => id === allocation.payment);
  const obligation = ledger.obligations.find(({ id }) => id === allocation.obligation);
  return payment !== undefined && obligation !== undefined && maySettle(ledger, payment, obligation)
    ? undefined
    : { reason: "may-not-settle", allocation: allocation.id };
}
