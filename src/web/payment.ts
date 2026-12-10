import { appearancesOf } from "../core/appearances.ts";
import { jobTimeZone } from "../core/days.ts";
import { paymentUnder } from "../core/document-payments.ts";
import { nearMovements } from "../core/near-movements.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { type PayRefusal, payDocument } from "../core/pay.ts";
import type { Records } from "../store/rows.ts";
import { movementCode, paidAddress } from "./document-bank.ts";
import { documentsOf } from "./documents.ts";
import { formFrom, malformed, requestIdOf, seeOther } from "./own-form.ts";
import { after, documentAnswer, frameOf, notFound, type Response, type View } from "./respond.ts";

// A payment of a document said from its page: a POST of the form under one of the bank's movements near it to the
// document's own address, which names the movement by the code of its key, never by its bank id. It is taken only from
// the application's own page, with the same checks as a decision of A conferir (`own-form.ts`), under the id of the
// page's request, so the same form sent twice is one payment. This module only works out answers: the server reads the
// headers and the body, and runs `paid` in one transaction of the store.

/** The content's hash, as the address writes it, of the document a POST to `path` pays; none for any other path. */
export function paymentAt(path: string): string | undefined {
  return after(path, "/documentos/");
}

/**
 * What a payment of a document asks: the hash of the document its address names, the code of the movement the form
 * gives, under the id the form gives, at the instant the server's clock said.
 */
export type PayingAsked = {
  readonly hash: string;
  readonly movement: string;
  readonly id: string;
  readonly at: string;
};

/**
 * What the form posted to a document's address asks, each field by its first value: refused, before any field is used,
 * when its `chave` is not `secret` (`formFrom`); and refused as malformed when its `pedido` is not an id of a request
 * (`requestIdOf`) or it has no `movimento`.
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
  return id === undefined || movement === null ? refused(malformed) : accepted({ hash: posted.hash, movement, id, at });
}

/**
 * Why a payment was not taken, with the records as they are kept: no document has the hash; or the engine refused it,
 * and why, a movement whose code is no candidate's of the document being one that is not a candidate.
 */
export type NotPaid = { readonly records: Records } & (
  | { readonly reason: "unknown" }
  | { readonly reason: "refused"; readonly refusal: PayRefusal }
);

/**
 * The records after the payment `asked`, by the owner, as `payDocument` takes it, of the document whose content is the
 * hash asked by the first of its candidates (`nearMovements`, on the records' ledger), in their order, whose code
 * (`movementCode`) is the one asked; the records as they are when its request was taken already and the payment it recorded is still recorded; or,
 * changing nothing, why it was not taken. A request taken once and since undone is taken again as any other, and
 * refused: its id is taken.
 */
export function paid(records: Records, asked: PayingAsked): Outcome<Records, NotPaid> {
  const done = paymentUnder(records.proposals, asked.id);
  if (done !== undefined && records.ledger.payments.some(({ id }) => id === done.id)) {
    return accepted(records);
  }
  const record = documentsOf(records).find((document) => document.record.hash === asked.hash)?.record;
  if (record === undefined) {
    return refused({ records, reason: "unknown" });
  }
  const candidate = nearMovements(records.bank, records.ledger, record, jobTimeZone)?.candidates.find(
    ({ row: { movement } }) => movementCode(movement) === asked.movement,
  );
  if (candidate === undefined) {
    return refused({ records, reason: "refused", refusal: { reason: "not-a-candidate" } });
  }
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  const { source, transaction } = candidate.row.movement;
  const outcome = payDocument(records, appearances, {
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

/** What the page says of a document whose bank changed while the page that sent the payment showed it. */
const changedMeanwhile = "Isto mudou enquanto você olhava. Confira de novo.";

/**
 * The answer to a payment: once taken, or when its request was taken already, `303 See Other` to the page of the
 * document it paid, at its part of the bank, saying it was just paid; not found when the records hold no payment under
 * its request. When it was not taken, `409` with the document's page as it is kept and an alert that says it changed
 * meanwhile, never that it was just paid; for an unknown document that page is the page not found.
 */
export async function paymentAnswer(
  outcome: Outcome<Records, NotPaid>,
  asked: PayingAsked,
  view: View,
): Promise<Response> {
  if (outcome.ok) {
    const payment = paymentUnder(outcome.value.proposals, asked.id);
    const [document] = payment?.documents ?? [];
    return document === undefined ? notFound(frameOf(outcome.value, view)) : seeOther(paidAddress(document));
  }
  const shown = { keys: view.keys, paid: false, alert: changedMeanwhile };
  return documentAnswer(outcome.refusal.records, view, asked.hash, shown, 409);
}
