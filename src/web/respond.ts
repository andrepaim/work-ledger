import { jobTimeZone } from "../core/days.ts";
import { type DocumentType, documentTypeOf } from "../core/document-type.ts";
import { ownerSaid } from "../core/entries.ts";
import { jobReceipts } from "../core/job-receipts.ts";
import { ownSide } from "../core/ledger.ts";
import type { Outcome } from "../core/outcome.ts";
import type { Proposal } from "../core/proposals.ts";
import { jobs, jobTotals, recordedFor } from "../core/totals.ts";
import { waitingItemsFor } from "../core/waiting.ts";
import type { Records } from "../store/rows.ts";
import { coded } from "./address-code.ts";
import { type AgendaReader, agendaEnabled, agendaPage } from "./agenda.ts";
import { agingPage } from "./aging-page.ts";
import { agreementList, agreementPage } from "./agreement-pages.ts";
import { jobAgreementsPart } from "./agreements.ts";
import { agreementsToldOf, agreementToldCoded } from "./agreements-told.ts";
import { documentAskedLine } from "./asked-lines.ts";
import { type BankShown, bankSection, paidOf } from "./document-bank.ts";
import { documentPage, documentsPage, movementLine, sendersOf } from "./document-pages.ts";
import { documentsOf } from "./documents.ts";
import { searchPage } from "./find.ts";
import { type FontName, type Fonts, fontFaces, fontPath } from "./fonts.ts";
import type { FormKeys } from "./form-fields.ts";
import { homePage } from "./home-page.ts";
import { moneyPage } from "./money-page.ts";
import { moneyQueryOf } from "./money-query.ts";
import { toldCoded, toldOf } from "./notices.ts";
import { jobPage, jobsPage, notFoundPage } from "./pages.ts";
import { pairCoded, pairsOf, waitingOf } from "./pairs.ts";
import { entryPage, peoplePage } from "./people-pages.ts";
import { entryDoneOf, ownedDoneOf, peopleFilterOf } from "./people-query.ts";
import { periodQueryOf } from "./period-query.ts";
import { newPlan } from "./plan-page.ts";
import { profilePage, profilePath, savedOf } from "./profile-page.ts";
import { questionPage } from "./question-page.ts";
import { reimbursementCoded, reimbursementsOf } from "./reimbursements.ts";
import { reviewPage } from "./review-page.ts";
import {
  agreementPlace,
  pairPlace,
  proposalCoded,
  reimbursementPlace,
  reviewDoneOf,
  reviewFilterOf,
  toldPlace,
} from "./review-query.ts";
import { type Frame, type Page, questionPath, searchPath, shell } from "./shell.ts";
import { sourcesPage } from "./sources.ts";
import { statementPage } from "./statement-page.ts";
import { statementPeriod } from "./statement-period.ts";
import { stylesheet } from "./stylesheet.ts";

/** A request: its method, its path and its query, `?periodo=mes` or empty, as the address writes them. */
export type Request = { readonly method: string; readonly path: string; readonly query: string };

/**
 * An answer: a page or another text, with the address it sends the browser on to when there is one; the bytes of a kept
 * file with the type its content shows; or a font's.
 */
export type Response =
  | { readonly status: number; readonly type: string; readonly body: string; readonly location?: string }
  | {
      readonly status: 200;
      readonly type: DocumentType | "font/woff2";
      readonly body: Uint8Array;
      readonly location?: never;
    };

/**
 * How the application reads a kept file, by the SHA-256 of its content: its bytes when the file is there and its
 * content still has that hash, or else a refusal, whatever it holds.
 */
export type FileReader = (hash: string) => Promise<Outcome<Uint8Array, unknown>>;

/**
 * What the application shows: the business whose view of the money a job's page shows, when one is named, else the
 * business's own side's; the kept files; the fonts, without which no font is found; the day it is in the job's time
 * zone, `YYYY-MM-DD`, on which the periods the owner picks end; and what a form of the page carries: the secret of
 * this run and a new id for the decision it sends.
 */
export type View = {
  readonly takeImport?: ((body: Uint8Array) => Promise<Response>) | undefined;
  readonly business: string | undefined;
  readonly file: FileReader;
  readonly fonts?: Fonts | undefined;
  readonly today: string;
  readonly agenda?: AgendaReader | undefined;
  readonly keys: FormKeys;
};

const html = "text/html; charset=utf-8";

/** What the application answers to a request, given the records and the view it shows. */
export async function respond(records: Records, view: View, request: Request): Promise<Response> {
  if (request.method !== "GET") {
    return { status: 405, type: "text/plain; charset=utf-8", body: "Método não permitido." };
  }
  const { path } = request;
  const frame = frameOf(records, view);
  if (path === "/estilo.css") {
    return { status: 200, type: "text/css; charset=utf-8", body: stylesheet() };
  }
  const font = fontFaces().find(({ name }) => fontPath(name) === path);
  if (font !== undefined) {
    return fontAnswer(view, frame, font.name);
  }
  switch (path) {
    case "/":
      return page(frame, homePage(records, periodQueryOf(request.query, view.today), view.today));
    case "/agenda":
      return frame.agenda ? page(frame, agendaPage(records, view.today, request.query, view.agenda)) : notFound(frame);
    case questionPath:
      return page(frame, questionPage(records, "", view.today, undefined, false, undefined));
    case searchPath:
      return page(frame, searchPage(records, ""));
  }
  if (path === "/pessoas") {
    const shown = { owned: ownedDoneOf(request.query), keys: view.keys };
    return page(frame, peoplePage(records, peopleFilterOf(request.query), shown));
  }
  const entry = after(path, "/pessoas/");
  if (entry !== undefined) {
    return entryAnswer(records, view, frame, entry, request.query);
  }
  if (path === "/conferir") {
    return page(frame, reviewPage(records, reviewOf(request.query, undefined), view.keys));
  }
  const reviewed = after(path, "/conferir/");
  if (reviewed !== undefined) {
    return reviewedAnswer(records, view, frame, reviewed, request.query);
  }
  if (path === "/obras") {
    return page(frame, jobsPage(records.ledger, records.profile.work));
  }
  if (path === "/dinheiro") {
    const query = moneyQueryOf(request.query, view.today);
    const said = ownerSaid(records.people, records.bank);
    return page(
      frame,
      agingPage(records, request.query, query, view.today) ??
        moneyPage(records.bank, said, query, movementLine(records)),
    );
  }
  return detailAnswer(records, view, frame, request);
}

/** Agreements, sources, settings, supporting documents and individual jobs. */
function detailAnswer(records: Records, view: View, frame: Frame, request: Request): Response | Promise<Response> {
  const { path } = request;
  if (path === "/fontes")
    return page(
      frame,
      sourcesPage(records, view.today, request.query, view.takeImport === undefined ? undefined : view.keys.secret),
    );
  const statement = after(path, "/extrato/");
  if (statement !== undefined) {
    const content = statementPage(
      records,
      statement,
      statementPeriod(records.profile, request.query, view.today),
      view.keys,
    );
    return content === undefined ? notFound(frame) : page(frame, content);
  }
  if (path === "/combinados") {
    return page(
      frame,
      new URLSearchParams(request.query).get("novo") === "1"
        ? newPlan(records, view.keys, view.today)
        : agreementList(records, request.query, view.today),
    );
  }
  const agreement = after(path, "/combinados/");
  if (agreement !== undefined) {
    const content = agreementPage(records, agreement, view.today, view.keys);
    return content === undefined ? notFound(frame) : page(frame, content);
  }
  return supportingAnswer(records, view, frame, request);
}

function supportingAnswer(records: Records, view: View, frame: Frame, request: Request): Response | Promise<Response> {
  const { path } = request;
  if (path === profilePath) {
    return page(
      frame,
      profilePage(records, { secret: view.keys.secret, saved: savedOf(request.query), typed: undefined }),
    );
  }
  if (path === "/documentos") {
    return page(frame, documentsPage(documentsOf(records), sendersOf(records)));
  }
  const document = after(path, "/documentos/");
  if (document !== undefined) {
    const shown = { keys: view.keys, paid: paidOf(request.query), alert: undefined };
    return documentAnswer(records, view, document, shown, 200);
  }
  const file = after(path, "/arquivos/");
  if (file !== undefined) {
    return fileAnswer(records, view, frame, file);
  }
  return jobAnswer(records, view, frame, path);
}

/**
 * What the shell of every page shows of `records` and `view`: the business, how many decisions wait, the pairs among
 * them (`waitingOf`), and what the profile kept calls a piece of work.
 */
export function frameOf(records: Records, view: View): Frame {
  return {
    business: view.business,
    waiting: waitingOf(records).total,
    work: records.profile.work,
    agenda: agendaEnabled(records.profile),
  };
}

/** `content` as a page of the application, in its shell, with `status`, by default 200. */
export function page(frame: Frame, content: Page, status = 200): Response {
  return { status, type: html, body: shell(content, frame) };
}

/** The page not found. */
export function notFound(frame: Frame): Response {
  return page(frame, notFoundPage(), 404);
}

/** What the address of A conferir, with the query `search`, asks to show, with `shown` in the detail. */
function reviewOf(search: string, shown: Proposal | undefined) {
  return {
    filter: reviewFilterOf(search),
    shown,
    pair: undefined,
    reimbursement: undefined,
    told: undefined,
    agreement: undefined,
    done: reviewDoneOf(search),
    alert: undefined,
    correcting: undefined,
  };
}

/** The bytes of the font `name`, as the application was given them; none when it was given no font. */
function fontAnswer(view: View, frame: Frame, name: FontName): Response {
  return view.fonts === undefined ? notFound(frame) : { status: 200, type: "font/woff2", body: view.fonts[name] };
}

/** What follows `prefix` in `path`, if the path starts with it. */
export function after(path: string, prefix: string): string | undefined {
  return path.startsWith(prefix) ? path.slice(prefix.length) : undefined;
}

/**
 * A conferir showing what follows `/conferir/` in the address, `place`: a pair after `par/` (`pairAnswer`), a
 * reimbursement asked after `pedido/` (`reimbursementAnswer`), a payment told after `aviso/` (`toldAnswer`), an
 * agreement told after `acordo/` (`agreementAnswer`), and else a proposal (`reviewAnswer`), each by its code, listing
 * what `query` asks.
 */
function reviewedAnswer(records: Records, view: View, frame: Frame, place: string, query: string): Response {
  const paired = after(place, pairPlace);
  if (paired !== undefined) {
    return pairAnswer(records, view, frame, paired, query);
  }
  const asked = after(place, reimbursementPlace);
  if (asked !== undefined) {
    return reimbursementAnswer(records, view, frame, asked, query);
  }
  const agreed = after(place, agreementPlace);
  if (agreed !== undefined) {
    return agreementAnswer(records, view, frame, agreed, query);
  }
  const told = after(place, toldPlace);
  return told === undefined
    ? reviewAnswer(records, view, frame, place, query)
    : toldAnswer(records, view, frame, told, query);
}

/**
 * A conferir showing the first proposal, in the order kept, whose code is `code`, listing what `query` asks; not found
 * when no proposal has that code.
 */
function reviewAnswer(records: Records, view: View, frame: Frame, code: string, query: string): Response {
  const proposal = proposalCoded(records.proposals, code);
  return proposal === undefined
    ? notFound(frame)
    : page(frame, reviewPage(records, reviewOf(query, proposal), view.keys));
}

/**
 * A conferir showing the first pair (`pairsOf`) whose code is `code`, listing what `query` asks; not found when no pair
 * has that code now, as when it was answered or is no pair any more.
 */
function pairAnswer(records: Records, view: View, frame: Frame, code: string, query: string): Response {
  const pair = pairCoded(pairsOf(records), code);
  return pair === undefined
    ? notFound(frame)
    : page(frame, reviewPage(records, { ...reviewOf(query, undefined), pair }, view.keys));
}

/**
 * A conferir showing the first reimbursement asked (`reimbursementsOf`) whose code is `code`, listing what `query` asks;
 * not found when none has that code now, as when it was answered or is no reimbursement asked any more.
 */
function reimbursementAnswer(records: Records, view: View, frame: Frame, code: string, query: string): Response {
  const reimbursement = reimbursementCoded(reimbursementsOf(records), code);
  return reimbursement === undefined
    ? notFound(frame)
    : page(frame, reviewPage(records, { ...reviewOf(query, undefined), reimbursement }, view.keys));
}

/**
 * A conferir showing the first payment told (`toldOf`) whose code is `code`, listing what `query` asks; not found when
 * none has that code now, as when it was answered or is no payment told any more.
 */
function toldAnswer(records: Records, view: View, frame: Frame, code: string, query: string): Response {
  const told = toldCoded(toldOf(records), code);
  return told === undefined
    ? notFound(frame)
    : page(frame, reviewPage(records, { ...reviewOf(query, undefined), told }, view.keys));
}

/**
 * A conferir showing the first agreement told (`agreementsToldOf`) whose code is `code`, listing what `query` asks, its
 * form holding the amount told; not found when none has that code now, as when it was answered or is no agreement told
 * any more.
 */
function agreementAnswer(records: Records, view: View, frame: Frame, code: string, query: string): Response {
  const told = agreementToldCoded(agreementsToldOf(records), code);
  return told === undefined
    ? notFound(frame)
    : page(
        frame,
        reviewPage(records, { ...reviewOf(query, undefined), agreement: { told, agreeing: undefined } }, view.keys),
      );
}

/**
 * The page of the document whose content is `hash`, between the documents before and after it in the list, its part of
 * the bank as `shown`, and what the chat asked of it (`documentAskedLine`), answered with `status`; not found when no
 * document has it.
 */
export async function documentAnswer(
  records: Records,
  view: View,
  hash: string,
  shown: BankShown,
  status: number,
): Promise<Response> {
  const frame = frameOf(records, view);
  const documents = documentsOf(records);
  const index = documents.findIndex(({ record }) => record.hash === hash);
  const document = documents[index];
  if (document === undefined) {
    return notFound(frame);
  }
  const neighbours = { previous: documents[index - 1]?.record.hash, next: documents[index + 1]?.record.hash };
  const file = await shownFile(view.file, document.record.hash);
  const bank = bankSection(records, document.record, shown);
  const asked = documentAskedLine(records, document.record.hash);
  const parts = { bank, asked, work: records.profile.work };
  return page(frame, documentPage(document, file, neighbours, sendersOf(records), parts), status);
}

/**
 * The page of the entry of Pessoas whose code, the code of its key, is `code`, with its money in the period `query`
 * asks for, by default everything, and the line of a person just registered or renamed, or of an agreement just
 * recorded, when `query` says one was; not found when no entry has that code now.
 */
function entryAnswer(records: Records, view: View, frame: Frame, code: string, query: string): Response {
  const shown = entryPage(records, code, {
    query: periodQueryOf(query, view.today, "total"),
    statementQuery: statementPeriod(records.profile, query, view.today),
    keys: view.keys,
    done: entryDoneOf(query),
    name: undefined,
    agreeing: undefined,
    alert: undefined,
  });
  return shown === undefined ? notFound(frame) : page(frame, shown);
}

/**
 * The bytes of the kept file whose content is `hash`, as the type its content shows: only for a content the records
 * hold as fetched, so nothing else is ever asked for, and only a PNG, a JPEG or a PDF.
 */
async function fileAnswer(records: Records, view: View, frame: Frame, hash: string): Promise<Response> {
  if (!records.conversations.attachments.some((each) => each.state === "fetched" && each.hash === hash)) {
    return notFound(frame);
  }
  const shown = await shownFile(view.file, hash);
  return shown.state === "shown" ? { status: 200, type: shown.type, body: shown.bytes } : notFound(frame);
}

/** The kept file whose content is `hash`, with the type its content shows; or why it cannot be shown. */
async function shownFile(file: FileReader, hash: string) {
  const read = await file(hash);
  if (!read.ok) {
    return { state: "missing" } as const;
  }
  const type = documentTypeOf(read.value);
  return type === undefined
    ? ({ state: "of-another-type" } as const)
    : ({ state: "shown", type, bytes: read.value } as const);
}

/**
 * The page of the job whose code `path` gives after `/obras/`, the first of the ledger's jobs in their order with that
 * code: with what the business received and paid, as the business named sees it or, when none is, as the business's
 * own side does (`ownSide`), only when something of the job is recorded for that side (`recordedFor`); the items
 * recorded for it with who paid them; how many proposals of an item of it wait; and what was agreed for it
 * (`jobAgreementsPart`); not found when no job has it.
 */
function jobAnswer(records: Records, view: View, frame: Frame, path: string): Response {
  const code = after(path, "/obras/");
  const job = code === undefined ? undefined : coded(jobs(records.ledger), code, (each) => each);
  if (job === undefined) {
    return notFound(frame);
  }
  const side = view.business ?? ownSide;
  return page(
    frame,
    jobPage(job, {
      totals: recordedFor(records.ledger, side, job) ? jobTotals(records.ledger, side, job) : undefined,
      receipts: jobReceipts(records.ledger, records.bank, job, jobTimeZone),
      people: records.people,
      waiting: waitingItemsFor(records.proposals, job),
      agreements: jobAgreementsPart(records, job),
      work: records.profile.work,
    }),
  );
}
