import { declineTold, tellPayment } from "../core/notice-asks.ts";
import { toldAsked, toldId } from "../core/notices.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import type { ProposalRefusal } from "../core/proposals.ts";
import type { Records } from "../store/rows.ts";
import { addressCode } from "./address-code.ts";
import { toldActions } from "./notice-pane.ts";
import { toldCoded, toldOf } from "./notices.ts";
import { formFrom, malformed, requestIdOf, seeOther } from "./own-form.ts";
import { after, frameOf, page, type Response, type View } from "./respond.ts";
import { reviewPage } from "./review-page.ts";
import { reviewAddress, toldPlace } from "./review-query.ts";

// The answer, yes or no, to a payment told in the chat, in A conferir: a POST of the pane's form to the question's own
// address, which names it by a code, never by the payment's id. It is taken only from the application's own page, with
// the same checks as a decision of A conferir (`own-form.ts`), under the id of the page's request, so the same form sent
// twice is one answer; it always goes back to what the chat asks, never to an address the form gives. This module only
// works out answers: the server reads the headers and the body, and runs `told` in one transaction of the store.

/** The code, as the address writes it, of the payment told a POST to `path` answers; none for any other path. */
export function tellingAt(path: string): string | undefined {
  return after(path, `/conferir/${toldPlace}`);
}

/**
 * What an answer to a payment told asks: the code its address names, under the id the form gives, at the instant the
 * server's clock said; and whether the owner says yes, `confirm`, or that it is not what the payment covered, `reject`.
 */
export type Telling = {
  readonly code: string;
  readonly id: string;
  readonly at: string;
  readonly answer: "confirm" | "reject";
};

/**
 * What the form posted to the address of a payment told asks, each field by its first value: refused, before any field
 * is used, when its `chave` is not `secret` (`formFrom`); and refused as malformed when its `pedido` is not an id of a
 * request (`requestIdOf`) or its `acao` is not `confirmar` or `recusar`.
 */
export function tellingOf(
  posted: { readonly code: string; readonly body: Uint8Array },
  secret: string,
  at: string,
): Outcome<Telling, Response> {
  const form = formFrom(posted.body, secret);
  if (!form.ok) {
    return form;
  }
  const id = requestIdOf(form.value);
  const answer = toldActions.find(([name]) => name === form.value.get("acao"))?.[1];
  return id === undefined || answer === undefined
    ? refused(malformed)
    : accepted({ code: posted.code, id, at, answer });
}

/**
 * Why an answer to a payment told was not taken, with the records as they are kept: no payment told has the code now,
 * whether it never was one or was answered or changed since, which a code alone does not tell; or the engine refused
 * it, and why.
 */
export type NotTold = { readonly records: Records } & (
  | { readonly reason: "changed" }
  | { readonly reason: "refused"; readonly refusal: ProposalRefusal }
);

/**
 * The records after the answer `asked`, by the owner, to the first payment told of `records` (`toldOf`), in their
 * order, whose code is the one asked: a yes as `tellPayment` takes it, a no as `declineTold` does. The records as they
 * are when its request was taken already, its proposal still confirmed for a yes and rejected for a no. Or, changing
 * nothing, why it was not taken.
 */
export function told(records: Records, asked: Telling): Outcome<Records, NotTold> {
  if (takenAlready(records, asked)) {
    return accepted(records);
  }
  const found = toldCoded(toldOf(records), asked.code);
  if (found === undefined) {
    return refused({ records, reason: "changed" });
  }
  const answer = asked.answer === "confirm" ? tellPayment : declineTold;
  const outcome = answer(records, found, { request: asked.id, author: "owner", at: asked.at });
  return outcome.ok
    ? accepted({ ...records, ...outcome.value })
    : refused({ records, reason: "refused", refusal: outcome.refusal });
}

/**
 * Whether the request of `asked` was taken already on `records`: its proposal is of a payment told (`toldAsked`), and
 * stands confirmed for a yes, rejected for a no.
 */
function takenAlready(records: Records, asked: Telling): boolean {
  const proposal = records.proposals.find(({ id }) => id === toldId(asked.id));
  const state = asked.answer === "confirm" ? "confirmed" : "rejected";
  return proposal !== undefined && toldAsked(proposal) !== undefined && proposal.state === state;
}

/** What the page says of a payment told that changed while the page that sent the answer showed it. */
const changedMeanwhile = "Isto mudou enquanto você olhava. Confira de novo.";

/**
 * The answer to an answer to a payment told: once taken, or when its request was taken already, `303 See Other` to A
 * conferir listing what the chat asks, naming in `feito` the proposal the answer made, by its code. When it was not
 * taken, `409` with A conferir listing what the chat asks, the alert that says it changed meanwhile, and the payment
 * told about in the detail while it is still one, as when the engine refused its request's id.
 */
export function tellingAnswer(outcome: Outcome<Records, NotTold>, asked: Telling, view: View): Response {
  if (outcome.ok) {
    return seeOther(reviewAddress("asks", undefined, addressCode(toldId(asked.id))));
  }
  const { records } = outcome.refusal;
  const review = {
    filter: "asks",
    shown: undefined,
    pair: undefined,
    reimbursement: undefined,
    told: toldCoded(toldOf(records), asked.code),
    agreement: undefined,
    done: undefined,
    alert: changedMeanwhile,
    correcting: undefined,
  } as const;
  return page(frameOf(records, view), reviewPage(records, review, view.keys), 409);
}
