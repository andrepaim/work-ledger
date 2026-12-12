import { accepted, type Outcome, refused } from "../core/outcome.ts";
import type { ProposalRefusal } from "../core/proposals.ts";
import { declineReimbursement, reimburse } from "../core/reimbursement-asks.ts";
import { reimbursedId, reimbursementAsked } from "../core/reimbursements.ts";
import type { Records } from "../store/rows.ts";
import { addressCode, coded } from "./address-code.ts";
import { formFrom, malformed, requestIdOf, seeOther } from "./own-form.ts";
import { reimbursementActions } from "./reimbursement-pane.ts";
import { reimbursementCoded, reimbursementsOf } from "./reimbursements.ts";
import { after, frameOf, notFound, page, type Response, type View } from "./respond.ts";
import { reviewPage } from "./review-page.ts";
import { reimbursementPlace, reviewAddress } from "./review-query.ts";

// The answer, yes or no, to a reimbursement asked in the chat, in A conferir: a POST of the pane's form to the question's
// own address, which names it by the code of its item's id, never by the id. It is taken only from the application's
// own page, with the same checks as a decision of A conferir (`own-form.ts`), under the id of the page's request, so the
// same form sent twice is one answer; it always goes back to what the chat asks, never to an address the form gives.
// This module only works out answers: the server reads the headers and the body, and runs `reimbursed` in one
// transaction of the store.

/** The code, as the address writes it, of the reimbursement asked a POST to `path` answers; none for any other path. */
export function reimbursingAt(path: string): string | undefined {
  return after(path, `/conferir/${reimbursementPlace}`);
}

/**
 * What an answer to a reimbursement asked asks: the code its address names, under the id the form gives, at the instant
 * the server's clock said; and whether the owner says yes, `confirm`, or that it is no reimbursement, `reject`.
 */
export type ReimbursingAsked = {
  readonly code: string;
  readonly id: string;
  readonly at: string;
  readonly answer: "confirm" | "reject";
};

/**
 * What the form posted to the address of a reimbursement asked asks, each field by its first value: refused, before any
 * field is used, when its `chave` is not `secret` (`formFrom`); and refused as malformed when its `pedido` is not an id
 * of a request (`requestIdOf`) or its `acao` is not `confirmar` or `recusar`.
 */
export function reimbursingOf(
  posted: { readonly code: string; readonly body: Uint8Array },
  secret: string,
  at: string,
): Outcome<ReimbursingAsked, Response> {
  const form = formFrom(posted.body, secret);
  if (!form.ok) {
    return form;
  }
  const id = requestIdOf(form.value);
  const answer = reimbursementActions.find(([name]) => name === form.value.get("acao"))?.[1];
  return id === undefined || answer === undefined
    ? refused(malformed)
    : accepted({ code: posted.code, id, at, answer });
}

/**
 * Why an answer to a reimbursement asked was not taken, with the records as they are kept: no item of the ledger has the
 * code; its item is there but is no reimbursement asked any more; or the engine refused it, and why.
 */
export type NotReimbursed = { readonly records: Records } & (
  | { readonly reason: "unknown" }
  | { readonly reason: "changed" }
  | { readonly reason: "refused"; readonly refusal: ProposalRefusal }
);

/**
 * The records after the answer `asked`, by the owner, to the first reimbursement asked of `records`
 * (`reimbursementsOf`), in their order, whose code is the one asked: a yes as `reimburse` takes it, a no as
 * `declineReimbursement` does. The records as they are when its request was taken already, its proposal, of the item
 * of that code, still confirmed for a yes and rejected for a no. Or, changing nothing, why it was not taken.
 */
export function reimbursed(records: Records, asked: ReimbursingAsked): Outcome<Records, NotReimbursed> {
  if (takenAlready(records, asked)) {
    return accepted(records);
  }
  const found = reimbursementCoded(reimbursementsOf(records), asked.code);
  if (found === undefined) {
    const known = coded(records.ledger.items, asked.code, ({ id }) => id) !== undefined;
    return refused({ records, reason: known ? "changed" : "unknown" });
  }
  const answer = asked.answer === "confirm" ? reimburse : declineReimbursement;
  const outcome = answer(records, found, { request: asked.id, author: "owner", at: asked.at });
  return outcome.ok
    ? accepted({ ...records, ...outcome.value })
    : refused({ records, reason: "refused", refusal: outcome.refusal });
}

/**
 * Whether the request of `asked` was taken already on `records`: its proposal is of the item whose code is asked, and
 * stands confirmed for a yes, rejected for a no.
 */
function takenAlready(records: Records, asked: ReimbursingAsked): boolean {
  const proposal = records.proposals.find(({ id }) => id === reimbursedId(asked.id));
  const item = proposal === undefined ? undefined : reimbursementAsked(proposal)?.item;
  const state = asked.answer === "confirm" ? "confirmed" : "rejected";
  return item !== undefined && addressCode(item) === asked.code && proposal?.state === state;
}

/** What the page says of a reimbursement asked that changed while the page that sent the answer showed it. */
const changedMeanwhile = "Isto mudou enquanto você olhava. Confira de novo.";

/**
 * The answer to an answer to a reimbursement asked: once taken, or when its request was taken already, `303 See Other`
 * to A conferir listing what the chat asks, naming in `feito` the proposal the answer made, by its code. When it was not
 * taken, the page not found for a code of no item; else `409` with A conferir listing what the chat asks, the alert that
 * says it changed meanwhile, and the reimbursement asked about in the detail while it is still one, as when the engine
 * refused its request's id.
 */
export function reimbursingAnswer(
  outcome: Outcome<Records, NotReimbursed>,
  asked: ReimbursingAsked,
  view: View,
): Response {
  if (outcome.ok) {
    return seeOther(reviewAddress("asks", undefined, addressCode(reimbursedId(asked.id))));
  }
  const { records } = outcome.refusal;
  const frame = frameOf(records, view);
  if (outcome.refusal.reason === "unknown") {
    return notFound(frame);
  }
  const review = {
    filter: "asks",
    shown: undefined,
    pair: undefined,
    reimbursement: reimbursementCoded(reimbursementsOf(records), asked.code),
    told: undefined,
    agreement: undefined,
    done: undefined,
    alert: changedMeanwhile,
    correcting: undefined,
  } as const;
  return page(frame, reviewPage(records, review, view.keys), 409);
}
