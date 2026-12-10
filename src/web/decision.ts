import { createHash, timingSafeEqual } from "node:crypto";
import { appearancesOf } from "../core/appearances.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { type Command, decide, type Proposal, type ProposalRefusal } from "../core/proposals.ts";
import { questionOf } from "../core/review.ts";
import { waitingKindOf, waits } from "../core/waiting.ts";
import type { Records } from "../store/rows.ts";
import { after, frameOf, notFound, page, type Response, type View } from "./respond.ts";
import { type FormAction, formActions, reviewPage, undoAction, undoRefusalWords } from "./review-page.ts";
import { proposalCode, proposalCoded, type ReviewFilter, reviewAddress, reviewFilterOf } from "./review-query.ts";
import { answerWords } from "./review-questions.ts";

// A decision sent from A conferir: a POST of the bar's form, or of the form that undoes the last decision, to the
// proposal's own address, which holds its code, never its id. It is taken only from the application's own page, told
// by the headers the browser sends and by the secret of this run the form carries, and only for a proposal this screen
// can decide; it is decided against the version the page showed, under the id of the page's request, so the same form
// sent twice is one decision. This module only works out answers: the server reads the headers and the body, and runs
// `decided` in one transaction of the store; the command it decides carries the proposal's id, which the code is only
// looked up by.

const plain = "text/plain; charset=utf-8";

/** The answer to a request that did not come from the application's own page. Nothing is read or written for it. */
const notFromHere: Response = { status: 403, type: plain, body: "Pedido recusado: não veio desta tela." };

/** The most bytes a decision's body may hold. */
export const bodyLimit = 4096;

/** The answer to a body longer than `bodyLimit`. */
export const tooLarge: Response = { status: 413, type: plain, body: "Pedido grande demais." };

/** The code, as the address writes it, of the proposal a POST to `path` decides; none for any other path. */
export function decisionAt(path: string): string | undefined {
  return after(path, "/conferir/");
}

/**
 * The headers of a POST that tell where it comes from and what it holds: the name it was addressed to, which the
 * server has checked already as the application's own, `127.0.0.1` or `localhost` with its port; and the `Origin`,
 * `Sec-Fetch-Site` and `Content-Type` the browser sent, if it sent them.
 */
export type Sender = {
  readonly host: string;
  readonly origin: string | undefined;
  readonly fetchSite: string | undefined;
  readonly contentType: string | undefined;
};

/**
 * Why a decision is refused before its body is read, if it is: when its `Origin` is not the application's own address,
 * the name it was addressed to after `http://`, or is missing, or the browser says it comes from another site; and when
 * it does not say it holds a form, `application/x-www-form-urlencoded`, whatever its parameters.
 */
export function refusedUnread(sender: Sender): Response | undefined {
  const { host, origin, fetchSite, contentType } = sender;
  if (origin !== `http://${host}` || (fetchSite !== undefined && fetchSite !== "same-origin")) {
    return notFromHere;
  }
  if (contentType?.split(";")[0]?.trim().toLowerCase() !== "application/x-www-form-urlencoded") {
    return { status: 415, type: plain, body: "Este pedido precisa vir de um formulário." };
  }
  return undefined;
}

/**
 * What a decision asks: the code of the proposal its address names, what the page listed, which the address keeps, and
 * the decision, made under the id the form gives, at the instant the server's clock said.
 */
export type Asked = {
  readonly code: string;
  readonly filter: ReviewFilter | undefined;
  readonly id: string;
  readonly expectedVersion: number;
  readonly action: FormAction;
  readonly at: string;
};

/** A POST to a proposal's address, as the server read it: the code the address gives, the query and the body. */
export type Posted = { readonly code: string; readonly query: string; readonly body: Uint8Array };

/**
 * What the form of `posted` asks, each field by its first value; refused, before any field is used, when its `chave`
 * is not `secret`, compared in constant time; and refused as malformed when its `acao` is not one of the bar's or the
 * undo's, its `versao` is not a whole number in plain digits or its `pedido` is empty or longer than 100 characters.
 */
export function askedOf(posted: Posted, secret: string, at: string): Outcome<Asked, Response> {
  const form = new URLSearchParams(new TextDecoder().decode(posted.body));
  const given = form.get("chave");
  if (given === null || !sameSecret(given, secret)) {
    return refused(notFromHere);
  }
  const action = [...formActions, undoAction].find(([name]) => name === form.get("acao"))?.[1];
  const version = String(form.get("versao"));
  const id = form.get("pedido") ?? "";
  if (action === undefined || !/^[0-9]+$/.test(version) || id === "" || [...id].length > 100) {
    return refused({ status: 400, type: plain, body: "Pedido malformado." });
  }
  return accepted({
    code: posted.code,
    filter: reviewFilterOf(posted.query),
    id,
    expectedVersion: Number(version),
    action,
    at,
  });
}

/** Whether `given` is `secret`, compared through their digests in a time that does not depend on where they differ. */
function sameSecret(given: string, secret: string): boolean {
  const digest = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(digest(given), digest(secret));
}

/**
 * Why a decision was not taken, with the records as they are kept: no proposal has the code; the proposal is not one
 * this screen can decide; or the engine refused the decision, and why.
 */
export type NotDecided = { readonly records: Records } & (
  | { readonly reason: "unknown" }
  | { readonly reason: "undecidable"; readonly proposal: Proposal }
  | { readonly reason: "refused"; readonly proposal: Proposal; readonly refusal: ProposalRefusal }
);

/**
 * The records after the decision `asked` on `records`, taken by the owner as `decide` takes it, an undo too, on the
 * first proposal, in the order kept, whose code is the one asked, by its id; or, changing nothing, why it was not
 * taken. Only a proposal that this screen can decide, an item or who is who, is decided or undone.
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
  const { id, expectedVersion, action, at } = asked;
  const command: Command = { id, proposal: proposal.id, expectedVersion, author: "owner", at, action };
  const outcome = decide(records, command);
  return outcome.ok
    ? accepted({ ...records, ...outcome.value })
    : refused({ records, reason: "refused", proposal, refusal: outcome.refusal });
}

/**
 * The answer to a decision: once taken, or when its id was taken already, `303 See Other`, naming the proposal decided:
 * after an undo, to the proposal itself, listed as asked for when that still lists it, else with every kind; after any
 * other, to A conferir showing the proposal that follows it in the list asked for. When it was not taken, the page not
 * found for an unknown proposal, else `409` with A conferir showing the proposal as it is kept, and why it was refused.
 */
export function decisionAnswer(outcome: Outcome<Records, NotDecided>, asked: Asked, view: View): Response {
  if (outcome.ok) {
    const location = asked.action === "undo" ? undoneAddress(outcome.value, asked) : nextAddress(outcome.value, asked);
    return { status: 303, type: plain, body: "", location };
  }
  const why = outcome.refusal;
  const frame = frameOf(why.records, view);
  if (why.reason === "unknown") {
    return notFound(frame);
  }
  const alert = why.reason === "refused" ? alertOf(why.proposal, why.refusal, asked.action) : undefined;
  const review = { filter: asked.filter, shown: why.proposal, done: undefined, alert };
  return page(frame, reviewPage(why.records, review, view.keys), 409);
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
      return "Não foi possível registrar o que esta proposta pede. Nada foi alterado. Se ela não vale mais, recuse.";
  }
}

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
