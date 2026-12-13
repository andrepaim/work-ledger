import {
  type AgreeAgainRefusal,
  agreeAgainRefusal,
  type SettleAgainRefusal,
  settleAgainRefusal,
} from "../core/agreements.ts";
import { appearancesOf } from "../core/appearances.ts";
import { cashAgainRefusal } from "../core/cash.ts";
import { correctableItem, itemCorrection, knownJobs, spelledAsKnown } from "../core/item-corrections.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { type PayAgainRefusal, payAgainRefusal } from "../core/pay.ts";
import {
  type Asking,
  admission,
  type Command,
  decide,
  type Proposal,
  type ProposalRefusal,
} from "../core/proposals.ts";
import { type ReimburseAgainRefusal, reimburseAgainRefusal } from "../core/reimbursements.ts";
import { questionOf } from "../core/review.ts";
import { type SettleAmountAgainRefusal, settleAmountAgainRefusal } from "../core/settled-amounts.ts";
import { waitingKindOf, waits } from "../core/waiting.ts";
import { thisIsMe } from "../core/who-is-who.ts";
import type { Records } from "../store/rows.ts";
import { type Correcting, readCorrection, type Typed, typedOf } from "./correction-fields.ts";
import { formFrom, malformed, requestIdOf, seeOther } from "./own-form.ts";
import { after, frameOf, notFound, page, type Response, type View } from "./respond.ts";
import {
  correctAction,
  type FormAction,
  formActions,
  mineAction,
  reviewPage,
  undoAction,
  undoRefusalWords,
} from "./review-page.ts";
import { proposalCode, proposalCoded, type ReviewFilter, reviewAddress, reviewFilterOf } from "./review-query.ts";
import { answerWords } from "./review-questions.ts";

// A decision sent from A conferir: a POST of the bar's form, of the form that confirms a receipt's item with corrections,
// or of the form that undoes the last decision, to the proposal's own address, which holds its code, never its id. It is taken only from the application's own page, told
// by the headers the browser sends and by the secret of this run the form carries, and only for a proposal this screen
// can decide; it is decided against the version the page showed, under the id of the page's request, so the same form
// sent twice is one decision. This module only works out answers: the server reads the headers and the body, and runs
// `decided` in one transaction of the store; the command it decides carries the proposal's id, which the code is only
// looked up by.

/** The code, as the address writes it, of the proposal a POST to `path` decides; none for any other path. */
export function decisionAt(path: string): string | undefined {
  return after(path, "/conferir/");
}

/**
 * What a decision asks: the code of the proposal its address names, what the page listed, which the address keeps, and
 * the decision, made under the id the form gives, at the instant the server's clock said; for a correction, with what
 * was typed in its fields.
 */
export type Asked = {
  readonly code: string;
  readonly filter: ReviewFilter | undefined;
  readonly id: string;
  readonly expectedVersion: number;
  readonly at: string;
} & ({ readonly action: Exclude<FormAction, "correct"> } | { readonly action: "correct"; readonly typed: Typed });

/** A POST to a proposal's address, as the server read it: the code the address gives, the query and the body. */
export type Posted = { readonly code: string; readonly query: string; readonly body: Uint8Array };

/**
 * What the form of `posted` asks, each field by its first value; refused, before any field is used, when its `chave`
 * is not `secret` (`formFrom`); and refused as malformed when its `acao` is not one of the bar's, `Sou eu` among them,
 * the correction's or the undo's, its `versao` is not a whole number in plain digits, its `pedido` is not an id of a request
 * (`requestIdOf`), or, for a correction, one of its fields is missing (`typedOf`).
 */
export function askedOf(posted: Posted, secret: string, at: string): Outcome<Asked, Response> {
  const form = formFrom(posted.body, secret);
  if (!form.ok) {
    return form;
  }
  const action = [...formActions, undoAction, correctAction, mineAction].find(
    ([name]) => name === form.value.get("acao"),
  )?.[1];
  const version = String(form.value.get("versao"));
  const id = requestIdOf(form.value);
  if (action === undefined || !/^[0-9]+$/.test(version) || id === undefined) {
    return refused(malformed);
  }
  const asked = { code: posted.code, filter: reviewFilterOf(posted.query), id, expectedVersion: Number(version), at };
  if (action !== "correct") {
    return accepted({ ...asked, action });
  }
  const typed = typedOf(form.value);
  return typed === undefined ? refused(malformed) : accepted({ ...asked, action, typed });
}

/**
 * Why a decision was not taken, with the records as they are kept: no proposal has the code; the proposal is not one
 * this screen can decide, or, for a correction, not a receipt's item; the engine refused the decision, and why; a
 * field of a correction cannot be taken, with what was typed; confirming a payment of a document again would break
 * what paying a document holds, and how; confirming an agreement by hand again would record it with someone who is no
 * person recorded; confirming a payment said of an agreement again would put it towards an agreement it may not be
 * of any more; confirming a reimbursement asked again would record it with someone who is no person recorded; or
 * confirming an amount agreed in the chat again would record what nobody chose, or with someone who is no person
 * recorded.
 */
export type NotDecided = { readonly records: Records } & (
  | { readonly reason: "unknown" }
  | { readonly reason: "undecidable"; readonly proposal: Proposal }
  | { readonly reason: "refused"; readonly proposal: Proposal; readonly refusal: ProposalRefusal }
  | { readonly reason: "unreadable"; readonly proposal: Proposal; readonly correcting: Correcting }
  | { readonly reason: "paid-again"; readonly proposal: Proposal; readonly refusal: PayAgainRefusal }
  | { readonly reason: "agreed-again"; readonly proposal: Proposal; readonly refusal: AgreeAgainRefusal }
  | { readonly reason: "settled-again"; readonly proposal: Proposal; readonly refusal: SettleAgainRefusal }
  | { readonly reason: "reimbursed-again"; readonly proposal: Proposal; readonly refusal: ReimburseAgainRefusal }
  | { readonly reason: "settled-amount-again"; readonly proposal: Proposal; readonly refusal: SettleAmountAgainRefusal }
);

/**
 * The records after the decision `asked` on `records`, taken by the owner as `decide` takes it, an undo too, on the
 * first proposal, in the order kept, whose code is the one asked, by its id; or, changing nothing, why it was not
 * taken. Only a proposal that this screen can decide, an item, who is who or a payment of a document, is decided or
 * undone, only a proposal of one item corrected (`correctedOn`), and only a question that would record a new person
 * answered with `Sou eu` (`mineOn`); a payment of a document that waits again after an
 * undo is confirmed only when `payAgainRefusal` does not refuse it on the records as they are, an agreement by hand
 * only when `agreeAgainRefusal` does not, a payment said of an agreement only when `settleAgainRefusal` does not, a
 * reimbursement asked only when `reimburseAgainRefusal` does not, and an amount agreed in the chat only when
 * `settleAmountAgainRefusal` does not.
 */
export function decided(records: Records, asked: Asked): Outcome<Records, NotDecided> {
  const proposal = proposalCoded(records.proposals, asked.code);
  if (proposal === undefined) {
    return refused({ records, reason: "unknown" });
  }
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  if (answerWords(questionOf(proposal, records.people, appearances)) === undefined) {
    return refused({ records, reason: "undecidable", proposal });
  }
  switch (asked.action) {
    case "correct":
      return correctedOn(records, proposal, asked);
    case "mine":
      return mineOn(records, proposal, asked);
    default:
      return takenOn(records, proposal, asked, { action: asked.action });
  }
}

/**
 * The records after `Sou eu` on `proposal`, as `asked`: the correction `thisIsMe` makes of it on the people as kept,
 * taken as any decision, so that a request taken already is taken, a version or a state that no longer allows it is
 * refused, and a correction that would change nothing, the business's own record holding every identifier already, is
 * refused as the engine refuses a correction with no change; refused as one this screen cannot decide when the proposal
 * is not a question that would record a new person.
 */
function mineOn(records: Records, proposal: Proposal, asked: Asked): Outcome<Records, NotDecided> {
  const asking = thisIsMe(proposal, records.people);
  return asking === undefined
    ? refused({ records, reason: "undecidable", proposal })
    : takenOn(records, proposal, asked, asking);
}

/**
 * The records after the correction `asked` of `proposal`: refused as one this screen cannot decide when the proposal is
 * not of one item (`correctableItem`); else, when its fields read (`readCorrection`), the job as the jobs known spell it
 * (`spelledAsKnown`), taken as `itemCorrection` makes them, a confirmation when nothing differs from the item and else
 * a correction of it. When a field cannot be taken, it is answered as the engine would answer any decision of its id,
 * version and action before looking at a change (`admission`): as taken when its id was taken already, refused for
 * its version or its state; and only else refused as not readable, with what was typed.
 */
function correctedOn(
  records: Records,
  proposal: Proposal,
  asked: Extract<Asked, { action: "correct" }>,
): Outcome<Records, NotDecided> {
  const item = correctableItem(proposal);
  if (item === undefined) {
    return refused({ records, reason: "undecidable", proposal });
  }
  const { typed } = asked;
  const read = readCorrection(typed);
  if (read.ok) {
    const job = spelledAsKnown(read.value.job, knownJobs(records.ledger, records.proposals));
    return takenOn(records, proposal, asked, itemCorrection(item, { ...read.value, job }));
  }
  const { id, expectedVersion } = asked;
  const admitted = admission(records, { id, proposal: proposal.id, expectedVersion, action: "correct" });
  if (!admitted.ok) {
    return refused({ records, reason: "refused", proposal, refusal: admitted.refusal });
  }
  return admitted.value === "taken"
    ? accepted(records)
    : refused({ records, reason: "unreadable", proposal, correcting: { typed, faults: read.refusal } });
}

/** The records after the owner's `asking` on `proposal`, as `decide` takes it under the id, version and instant asked. */
function takenOn(records: Records, proposal: Proposal, asked: Asked, asking: Asking): Outcome<Records, NotDecided> {
  const { id, expectedVersion, at } = asked;
  const command: Command = { id, proposal: proposal.id, expectedVersion, author: "owner", at, ...asking };
  const outcome = decide(records, command);
  if (!outcome.ok) {
    return refused({ records, reason: "refused", proposal, refusal: outcome.refusal });
  }
  if (command.action !== "confirm") {
    return accepted({ ...records, ...outcome.value });
  }
  const broken = payAgainRefusal(records, proposal);
  if (broken !== undefined) {
    return refused({ records, reason: "paid-again", proposal, refusal: broken });
  }
  const unagreed = agreeAgainRefusal(records.people, proposal) ?? cashAgainRefusal(records.people, proposal);
  if (unagreed !== undefined) {
    return refused({ records, reason: "agreed-again", proposal, refusal: unagreed });
  }
  const unsettled = settleAgainRefusal(records.ledger, proposal);
  if (unsettled !== undefined) {
    return refused({ records, reason: "settled-again", proposal, refusal: unsettled });
  }
  const unreimbursed = reimburseAgainRefusal(records.people, proposal);
  if (unreimbursed !== undefined) {
    return refused({ records, reason: "reimbursed-again", proposal, refusal: unreimbursed });
  }
  const unsaid = settleAmountAgainRefusal(records.people, proposal);
  return unsaid === undefined
    ? accepted({ ...records, ...outcome.value })
    : refused({ records, reason: "settled-amount-again", proposal, refusal: unsaid });
}

/**
 * The answer to a decision: once taken, or when its id was taken already, `303 See Other`, naming the proposal decided:
 * after an undo, to the proposal itself, listed as asked for when that still lists it, else with every kind; after any
 * other, to A conferir showing the proposal that follows it in the list asked for. When it was not taken, the page not
 * found for an unknown proposal; `422` for a correction whose fields cannot be taken, with A conferir showing the
 * proposal as it is kept and its form open, holding what was typed and saying which fields cannot be taken; else `409`
 * with A conferir showing the proposal as it is kept, and why it was refused, a payment of a document, an agreement by
 * hand, a payment said of an agreement or a reimbursement asked not confirmed again being said as what it asks not
 * recorded.
 */
export function decisionAnswer(outcome: Outcome<Records, NotDecided>, asked: Asked, view: View): Response {
  if (outcome.ok) {
    const location = asked.action === "undo" ? undoneAddress(outcome.value, asked) : nextAddress(outcome.value, asked);
    return seeOther(location);
  }
  const why = outcome.refusal;
  const frame = frameOf(why.records, view);
  if (why.reason === "unknown") {
    return notFound(frame);
  }
  const alert =
    why.reason === "refused"
      ? alertOf(why.proposal, why.refusal, asked.action)
      : why.reason === "paid-again" ||
          why.reason === "agreed-again" ||
          why.reason === "settled-again" ||
          why.reason === "reimbursed-again" ||
          why.reason === "settled-amount-again"
        ? notRecorded
        : undefined;
  const correcting = why.reason === "unreadable" ? why.correcting : undefined;
  const review = {
    filter: asked.filter,
    shown: why.proposal,
    pair: undefined,
    reimbursement: undefined,
    told: undefined,
    agreement: undefined,
    done: undefined,
    alert,
    correcting,
  };
  return page(frame, reviewPage(why.records, review, view.keys), correcting === undefined ? 409 : 422);
}

/**
 * Where A conferir goes after an undo: to the proposal undone, which then waits, keeping the kind listed when it is the
 * proposal's, or every kind when it lists another kind or what was decided; the address names the proposal as done.
 * Both name it by its code.
 */
function undoneAddress(records: Records, asked: Asked): string {
  const { code, filter } = asked;
  const undone = proposalCoded(records.proposals, code);
  const kept = undone !== undefined && waits(undone) && waitingKindOf(undone) === filter;
  return reviewAddress(kept ? filter : undefined, code, code);
}

/**
 * Where A conferir goes after a decision: to the proposal that follows the decided one in the list of the kind asked
 * for as it was before deciding, the decided one being in it then; after the last, the first; with nothing else waiting
 * of that kind, the list itself. The address keeps the kind and names the decided proposal, each proposal by its code.
 */
function nextAddress(records: Records, asked: Asked): string {
  const { code, filter } = asked;
  const done = proposalCoded(records.proposals, code)?.id;
  const listed = records.proposals.filter(
    (each) => (waits(each) || each.id === done) && (filter === undefined || waitingKindOf(each) === filter),
  );
  const index = listed.findIndex(({ id }) => id === done);
  const [next] = [...listed.slice(index + 1), ...listed.slice(0, index)];
  return reviewAddress(filter, next === undefined ? undefined : proposalCode(next), code);
}

/**
 * Why the engine refused a decision on `proposal`, as kept, as the page says it. For an undo: that it was undone already
 * when its last decision is an undo; that the reverse of a change it would take back is missing or refused, in the
 * words of a decided proposal's page; and else that it changed meanwhile. For any other decision: that it was decided
 * already, whatever the reason, when it no longer waits; when it still waits, that it changed meanwhile for a version
 * not kept, that it was left for later already for a decision its state does not allow, which only leaving for later
 * again is, and that what it asks could not be recorded for a change refused.
 */
function alertOf(proposal: Proposal, refusal: ProposalRefusal, action: FormAction): string {
  if (action === "undo") {
    return undoAlertOf(proposal, refusal);
  }
  if (!waits(proposal)) {
    return "Esta proposta já tinha sido decidida.";
  }
  switch (refusal.reason) {
    case "stale-version":
      return changedMeanwhile;
    case "not-allowed":
      return "Esta proposta já tinha sido deixada para depois.";
    default:
      return notRecorded;
  }
}

/** What the page says of a proposal whose changes could not be recorded. */
const notRecorded =
  "Não foi possível registrar o que esta proposta pede. Nada foi alterado. Se ela não vale mais, recuse.";

/** What the page says of a proposal that changed while the page that sent the decision showed it. */
const changedMeanwhile = "Esta proposta mudou enquanto você olhava. Confira de novo antes de decidir.";

/** Why the engine refused to undo the last decision on `proposal`, as kept, as the page says it. */
function undoAlertOf(proposal: Proposal, refusal: ProposalRefusal): string {
  if (proposal.decisions.at(-1)?.action === "undo") {
    return "Esta decisão já tinha sido desfeita.";
  }
  return refusal.reason === "no-reverse" || refusal.reason === "reverse-refused"
    ? undoRefusalWords(refusal)
    : changedMeanwhile;
}
