import { type AgreeAgainRefusal, type Agreement, maySettle, type SettleRefusal } from "./agreements.ts";
import { otherSideOf } from "./document-payments.ts";
import { type Obligation, openBalance, ownSide, type Payment, samePayment } from "./ledger.ts";
import { centavos } from "./money.ts";
import { accepted, type Outcome, refused } from "./outcome.ts";
import type { People } from "./people.ts";
import { type Books, type Change, decide, type Proposal, suggest } from "./proposals.ts";

/** Cash received or paid on a civil day, optionally against one of the person's agreements. */
export type Cash = Agreement & { readonly day: string; readonly obligation: Obligation | undefined };

/** The payment from a cash proposal. Its date is the day declared, independent of the decision's timestamp. */
export function cashAsked(proposal: Proposal): Payment | undefined {
  const change = proposal.changes[0];
  return proposal.id.startsWith("cash:") && change?.kind === "record-payment" ? change.payment : undefined;
}

/** Most recently recorded cash with this person still in force, for the decision and undo links. */
export function cashOf(proposals: readonly Proposal[], person: string): Proposal | undefined {
  return proposals.findLast((proposal) => {
    const payment = cashAsked(proposal);
    return proposal.state === "confirmed" && payment !== undefined && otherSideOf(payment) === person;
  });
}

/** A recorded person may have been taken back after the payment was undone. */
export function cashAgainRefusal(people: People, proposal: Proposal): AgreeAgainRefusal | undefined {
  const payment = cashAsked(proposal);
  if (payment === undefined) {
    return undefined;
  }
  const party = otherSideOf(payment);
  return people.some(({ id }) => id === party) ? undefined : { reason: "party-not-recorded", person: party };
}

/** Record and confirm together. An exact retry is harmless even after the agreement was closed by this payment. */
export function recordCash(books: Books, cash: Cash): Outcome<Books, SettleRefusal> {
  const { request, author, at, person, payer, amount, job, day, obligation } = cash;
  const payment: Payment = {
    id: `cash-payment:${request}`,
    payer: payer === "person" ? person.id : ownSide,
    receiver: payer === "person" ? ownSide : person.id,
    amount,
    job,
    origin: "statement",
    statedDay: day,
    documents: [],
  };
  const id = `cash:${request}`;
  const done = books.proposals.find((each) => each.id === id);
  if (done?.state === "confirmed") {
    const kept = cashAsked(done);
    const link = done.changes[1];
    const applied = link?.kind === "allocate" ? link.allocation.obligation : undefined;
    if (kept !== undefined && samePayment(kept, payment) && applied === obligation?.id) {
      return accepted(books);
    }
  }
  const changes: Change[] = [{ kind: "record-payment", payment }];
  if (obligation !== undefined) {
    if (!maySettle(books.ledger, payment, obligation)) {
      return refused({ reason: "may-not-settle" });
    }
    changes.push({
      kind: "allocate",
      allocation: {
        id: `cash-allocation:${request}`,
        payment: payment.id,
        obligation: obligation.id,
        amount: centavos(Math.min(amount, openBalance(books.ledger, obligation))),
      },
    });
  }
  const proposed = suggest(books, { id, changes });
  return proposed.ok
    ? decide(proposed.value, { id: request, proposal: id, expectedVersion: 1, author, at, action: "confirm" })
    : proposed;
}
