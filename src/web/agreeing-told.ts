import { type AgreementTold, agreeTold, declineAgreementTold } from "../core/agreement-asks.ts";
import { knownJobs, spelledAsKnown } from "../core/item-corrections.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import type { ProposalRefusal } from "../core/proposals.ts";
import { settledAmountAsked, settledAmountId } from "../core/settled-amounts.ts";
import type { Records } from "../store/rows.ts";
import { addressCode } from "./address-code.ts";
import { type Agreeing, type AgreementTyped, agreementTypedOf, readAgreement } from "./agreement-fields.ts";
import { agreementToldActions } from "./agreement-told-pane.ts";
import { agreementsToldOf, agreementToldCoded } from "./agreements-told.ts";
import { formFrom, malformed, requestIdOf, seeOther } from "./own-form.ts";
import { after, frameOf, page, type Response, type View } from "./respond.ts";
import { reviewPage } from "./review-page.ts";
import { agreementPlace, reviewAddress } from "./review-query.ts";

// The answer, yes or no, to an amount agreed in the chat, in A conferir: a POST of the pane's form, or of the form of
// its no, to the question's own address, which names it by a code, never by a message's id. It is taken only from the
// application's own page, with the same checks as a decision of A conferir (`own-form.ts`), under the id of the page's
// request, so the same form sent twice is one answer; it always goes back to what the chat asks, never to an address
// the form gives. This module only works out answers: the server reads the headers and the body, and runs
// `agreedTold` in one transaction of the store.

/** The code, as the address writes it, of the agreement told a POST to `path` answers; none for any other path. */
export function agreeingToldAt(path: string): string | undefined {
  return after(path, `/conferir/${agreementPlace}`);
}

/**
 * What an answer to an agreement told asks: the code its address names, under the id the form gives, at the instant the
 * server's clock said; and whether the owner says yes, `confirm`, with who pays, the amount and the job as chosen and
 * typed, or that it is no agreement, `reject`.
 */
export type AgreeingToldAsked = { readonly code: string; readonly id: string; readonly at: string } & (
  | { readonly answer: "confirm"; readonly typed: AgreementTyped }
  | { readonly answer: "reject" }
);

/**
 * What the form posted to the address of an agreement told asks, each field by its first value: refused, before any
 * field is used, when its `chave` is not `secret` (`formFrom`); and refused as malformed when its `pedido` is not an id
 * of a request (`requestIdOf`), its `acao` is not `confirmar` or `recusar`, or, for `confirmar`, its fields are not
 * those of an agreement's form (`agreementTypedOf`).
 */
export function agreeingToldOf(
  posted: { readonly code: string; readonly body: Uint8Array },
  secret: string,
  at: string,
): Outcome<AgreeingToldAsked, Response> {
  const form = formFrom(posted.body, secret);
  if (!form.ok) {
    return form;
  }
  const id = requestIdOf(form.value);
  const answer = agreementToldActions.find(([name]) => name === form.value.get("acao"))?.[1];
  if (id === undefined || answer === undefined) {
    return refused(malformed);
  }
  const asked = { code: posted.code, id, at };
  if (answer === "reject") {
    return accepted({ ...asked, answer });
  }
  const typed = agreementTypedOf(form.value);
  return typed === undefined ? refused(malformed) : accepted({ ...asked, answer, typed });
}

/**
 * Why an answer to an agreement told was not taken, with the records as they are kept: no agreement told has the code
 * now, whether it never was one or was answered or changed since, which a code alone does not tell; the engine refused
 * it, and why; or a field of the yes cannot be taken, with the agreement told and what was chosen and typed.
 */
export type NotAgreedTold = { readonly records: Records } & (
  | { readonly reason: "changed" }
  | { readonly reason: "refused"; readonly refusal: ProposalRefusal }
  | { readonly reason: "unreadable"; readonly told: AgreementTold; readonly agreeing: Agreeing }
);

/**
 * The records after the answer `asked`, by the owner, to the first agreement told of `records` (`agreementsToldOf`), in
 * their order, whose code is the one asked: a no as `declineAgreementTold` takes it; a yes, once its fields read as an
 * agreement's form reads them (`readAgreement`), the job spelled as the jobs known spell it (`spelledAsKnown`), as
 * `agreeTold` takes it. The records as they are when its request was taken already, its proposal still confirmed for a
 * yes and rejected for a no, whatever its fields. Or, changing nothing, why it was not taken: a code of no agreement told
 * before the fields are read, so that what changed meanwhile is said before what was typed.
 */
export function agreedTold(records: Records, asked: AgreeingToldAsked): Outcome<Records, NotAgreedTold> {
  if (takenAlready(records, asked)) {
    return accepted(records);
  }
  const found = agreementToldCoded(agreementsToldOf(records), asked.code);
  if (found === undefined) {
    return refused({ records, reason: "changed" });
  }
  const answering = { request: asked.id, author: "owner", at: asked.at };
  if (asked.answer === "reject") {
    return taken(records, declineAgreementTold(records, found, answering));
  }
  const read = readAgreement(asked.typed);
  if (!read.ok) {
    return refused({
      records,
      reason: "unreadable",
      told: found,
      agreeing: { typed: asked.typed, faults: read.refusal },
    });
  }
  const job = spelledAsKnown(read.value.job, knownJobs(records.ledger, records.proposals));
  return taken(records, agreeTold(records, found, { ...read.value, job, ...answering }));
}

/** `records` with what `outcome` gives, or, changing nothing, why the engine refused it. */
function taken(records: Records, outcome: ReturnType<typeof agreeTold>): Outcome<Records, NotAgreedTold> {
  return outcome.ok
    ? accepted({ ...records, ...outcome.value })
    : refused({ records, reason: "refused", refusal: outcome.refusal });
}

/**
 * Whether the request of `asked` was taken already on `records`: its proposal is of an amount agreed in the chat
 * (`settledAmountAsked`), and stands confirmed for a yes, rejected for a no.
 */
function takenAlready(records: Records, asked: AgreeingToldAsked): boolean {
  const proposal = records.proposals.find(({ id }) => id === settledAmountId(asked.id));
  const state = asked.answer === "confirm" ? "confirmed" : "rejected";
  return proposal !== undefined && settledAmountAsked(proposal) !== undefined && proposal.state === state;
}

/** What the page says of an agreement told that changed while the page that sent the answer showed it. */
const changedMeanwhile = "Isto mudou enquanto você olhava. Confira de novo.";

/**
 * The answer to an answer to an agreement told: once taken, or when its request was taken already, `303 See Other` to
 * A conferir listing what the chat asks, naming in `feito` the proposal the answer made, by its code. A yes whose
 * fields cannot be taken, `422` with A conferir listing what the chat asks and the agreement told in the detail, its
 * form holding what was chosen and typed and saying which fields cannot be taken, with no alert. Else `409` with A
 * conferir listing what the chat asks, the alert that says it changed meanwhile, and the agreement told about in the
 * detail while it is still one, as when the engine refused its request's id.
 */
export function agreeingToldAnswer(
  outcome: Outcome<Records, NotAgreedTold>,
  asked: AgreeingToldAsked,
  view: View,
): Response {
  if (outcome.ok) {
    return seeOther(reviewAddress("asks", undefined, addressCode(settledAmountId(asked.id))));
  }
  const why = outcome.refusal;
  const { records } = why;
  const unreadable = why.reason === "unreadable";
  const told = unreadable ? why.told : agreementToldCoded(agreementsToldOf(records), asked.code);
  const review = {
    filter: "asks",
    shown: undefined,
    pair: undefined,
    reimbursement: undefined,
    told: undefined,
    agreement: told === undefined ? undefined : { told, agreeing: unreadable ? why.agreeing : undefined },
    done: undefined,
    alert: unreadable ? undefined : changedMeanwhile,
    correcting: undefined,
  } as const;
  return page(frameOf(records, view), reviewPage(records, review, view.keys), unreadable ? 422 : 409);
}
