import { appearancesOf } from "../core/appearances.ts";
import { jobTimeZone } from "../core/days.ts";
import { paymentProposalId, paymentUnder } from "../core/document-payments.ts";
import { ownerSaid } from "../core/entries.ts";
import { nearMovements } from "../core/near-movements.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import type { Pair } from "../core/pairs.ts";
import { declinePayment, type PayRefusal, payDocument } from "../core/pay.ts";
import type { Records } from "../store/rows.ts";
import { addressCode } from "./address-code.ts";
import { movementCode, paidAddress } from "./document-bank.ts";
import { documentsOf } from "./documents.ts";
import { formFrom, malformed, requestIdOf, seeOther } from "./own-form.ts";
import { backField, pairActions } from "./pair-pane.ts";
import { pairsOf } from "./pairs.ts";
import { after, documentAnswer, frameOf, notFound, page, type Response, type View } from "./respond.ts";
import { reviewPage } from "./review-page.ts";
import { reviewAddress } from "./review-query.ts";

// A payment of a document said from its page: a POST of the form under one of the bank's movements near it to the
// document's own address, which names the movement by the code of its key, never by its bank id; or the answer, yes or
// no, to a pair of A conferir (`pairs`), the same form with its answer and a fixed word that says to go back there. It is
// taken only from the application's own page, with the same checks as a decision of A conferir (`own-form.ts`), under
// the id of the page's request, so the same form sent twice is one answer. This module only works out answers: the
// server reads the headers and the body, and runs `paid` in one transaction of the store.

/** The content's hash, as the address writes it, of the document a POST to `path` pays; none for any other path. */
export function paymentAt(path: string): string | undefined {
  return after(path, "/documentos/");
}

/**
 * What a payment of a document asks: the hash of the document its address names, the code of the movement the form
 * gives, under the id the form gives, at the instant the server's clock said; whether the owner says the movement paid
 * the document, `confirm`, or that it did not, `reject`; and whether the answer goes back to the document's page or to
 * A conferir, which only a pair's form says.
 */
export type PayingAsked = {
  readonly hash: string;
  readonly movement: string;
  readonly id: string;
  readonly at: string;
  readonly answer: "confirm" | "reject";
  readonly back: "document" | "review";
};

/**
 * What the form posted to a document's address asks, each field by its first value: refused, before any field is used,
 * when its `chave` is not `secret` (`formFrom`); and refused as malformed when its `pedido` is not an id of a request
 * (`requestIdOf`), it has no `movimento`, its `volta` is there and is not `conferir`, or its `acao` is there and is not
 * `confirmar`, or `recusar` with that `volta`. With no `volta` it goes back to the document's page; with no `acao` it
 * says yes.
 */
export function payingOf(
  posted: { readonly hash: string; readonly body: Uint8Array },
  secret: string,
  at: string,
): Outcome<PayingAsked, Response> {
  const form = formFrom(posted.body, secret);
  if (!form.ok) {
    return form;
  }
  const id = requestIdOf(form.value);
  const movement = form.value.get("movimento");
  const [backName, backWord] = backField;
  const back = form.value.get(backName);
  const action = form.value.get("acao");
  const answer = action === null ? "confirm" : pairActions.find(([name]) => name === action)?.[1];
  if (id === undefined || movement === null || answer === undefined || (back !== null && back !== backWord)) {
    return refused(malformed);
  }
  const asked = { hash: posted.hash, movement, id, at, answer, back: back === null ? "document" : "review" } as const;
  return asked.back === "document" && answer === "reject" ? refused(malformed) : accepted(asked);
}

/**
 * Why a payment was not taken, with the records as they are kept: no document has the hash; the engine refused it,
 * and why, a movement whose code is no candidate's of the document being one that is not a candidate; or, for an answer
 * to a pair, the document and the movement are no pair any more.
 */
export type NotPaid = { readonly records: Records } & (
  | { readonly reason: "unknown" }
  | { readonly reason: "refused"; readonly refusal: PayRefusal }
  | { readonly reason: "not-a-pair" }
);

/**
 * The records after the answer `asked`, by the owner, of the document whose content is the hash asked by the first of
 * its candidates (`nearMovements`, on the records' ledger, with what the owner said of their bank), in their order, whose code (`movementCode`) is the one
 * asked: a yes as `payDocument` takes it, a no as `declinePayment` does; for an answer to a pair, only while the
 * document and that movement are a pair (`pairsOf`). The records as they are when its request was taken already: for a
 * yes, the payment it recorded still recorded, for a no, its proposal still rejected. Or, changing nothing, why it was
 * not taken. A request taken once and since undone is taken again as any other, and refused: its id is taken.
 */
export function paid(records: Records, asked: PayingAsked): Outcome<Records, NotPaid> {
  if (takenAlready(records, asked)) {
    return accepted(records);
  }
  const record = documentsOf(records).find((document) => document.record.hash === asked.hash)?.record;
  if (record === undefined) {
    return refused({ records, reason: "unknown" });
  }
  if (asked.back === "review" && pairAsked(records, asked) === undefined) {
    return refused({ records, reason: "not-a-pair" });
  }
  const said = ownerSaid(records.people, records.bank);
  const candidate = nearMovements(records.bank, records.ledger, record, jobTimeZone, said)?.candidates.find(
    ({ row: { movement } }) => movementCode(movement) === asked.movement,
  );
  if (candidate === undefined) {
    return refused({ records, reason: "refused", refusal: { reason: "not-a-candidate" } });
  }
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  const { source, transaction } = candidate.row.movement;
  const answer = asked.answer === "confirm" ? payDocument : declinePayment;
  const outcome = answer(records, appearances, {
    record,
    movement: { source, transaction },
    request: asked.id,
    author: "owner",
    at: asked.at,
    zone: jobTimeZone,
  });
  return outcome.ok
    ? accepted({ ...records, ...outcome.value })
    : refused({ records, reason: "refused", refusal: outcome.refusal });
}

/** The pair of `records` (`pairsOf`) of the document and the movement `asked` names, if they are one. */
function pairAsked(records: Records, asked: PayingAsked): Pair | undefined {
  return pairsOf(records).find(
    ({ record, candidate }) => record.hash === asked.hash && movementCode(candidate.row.movement) === asked.movement,
  );
}

/**
 * Whether the request of `asked` was taken already on `records`: for a yes, the payment its proposal records is still
 * recorded; for a no, its proposal is still rejected.
 */
function takenAlready(records: Records, asked: PayingAsked): boolean {
  if (asked.answer === "reject") {
    return records.proposals.some(({ id, state }) => id === paymentProposalId(asked.id) && state === "rejected");
  }
  const done = paymentUnder(records.proposals, asked.id);
  return done !== undefined && records.ledger.payments.some(({ id }) => id === done.id);
}

/** What the page says of a document whose bank changed while the page that sent the payment showed it. */
const changedMeanwhile = "Isto mudou enquanto você olhava. Confira de novo.";

/**
 * The answer to a payment: once taken, or when its request was taken already, `303 See Other` to the page of the
 * document it paid, at its part of the bank, saying it was just paid; not found when the records hold no payment under
 * its request. When it was not taken, `409` with the document's page as it is kept and an alert that says it changed
 * meanwhile, never that it was just paid; for an unknown document that page is the page not found. An answer to a pair
 * goes back to A conferir instead (`reviewAnswer`).
 */
export async function paymentAnswer(
  outcome: Outcome<Records, NotPaid>,
  asked: PayingAsked,
  view: View,
): Promise<Response> {
  if (asked.back === "review") {
    return reviewAnswer(outcome, asked, view);
  }
  if (outcome.ok) {
    const payment = paymentUnder(outcome.value.proposals, asked.id);
    const [document] = payment?.documents ?? [];
    return document === undefined ? notFound(frameOf(outcome.value, view)) : seeOther(paidAddress(document));
  }
  const shown = { keys: view.keys, paid: false, alert: changedMeanwhile };
  return documentAnswer(outcome.refusal.records, view, asked.hash, shown, 409);
}

/**
 * The answer to a pair's answer: once taken, or when its request was taken already, `303 See Other` to A conferir
 * listing the payments, naming in `feito` the proposal the answer made, by its code. When it was not taken, the page not
 * found for an unknown document; else `409` with A conferir listing the payments, the alert that says it changed
 * meanwhile, and the pair asked about in the detail while it is still one, as when the engine refused its request's id.
 */
function reviewAnswer(outcome: Outcome<Records, NotPaid>, asked: PayingAsked, view: View): Response {
  if (outcome.ok) {
    return seeOther(reviewAddress("payments", undefined, addressCode(paymentProposalId(asked.id))));
  }
  const { records } = outcome.refusal;
  const frame = frameOf(records, view);
  if (outcome.refusal.reason === "unknown") {
    return notFound(frame);
  }
  const pair = pairAsked(records, asked);
  const review = {
    filter: "payments",
    shown: undefined,
    pair,
    reimbursement: undefined,
    told: undefined,
    agreement: undefined,
    done: undefined,
    alert: changedMeanwhile,
    correcting: undefined,
  } as const;
  return page(frame, reviewPage(records, review, view.keys), 409);
}
