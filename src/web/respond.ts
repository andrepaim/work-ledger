import { type DocumentType, documentTypeOf } from "../core/document-type.ts";
import type { Outcome } from "../core/outcome.ts";
import { jobs, jobTotals } from "../core/totals.ts";
import type { Records } from "../store/rows.ts";
import { documentPage, documentsPage } from "./document-pages.ts";
import { documentsOf } from "./documents.ts";
import { jobsPage, notFoundPage, stylesheet, summaryPage } from "./pages.ts";

export type Request = { readonly method: string; readonly path: string };

/** An answer: a page or another text, or the bytes of a kept file with the type its content shows. */
export type Response =
  | { readonly status: number; readonly type: string; readonly body: string }
  | { readonly status: 200; readonly type: DocumentType; readonly body: Uint8Array };

/**
 * How the application reads a kept file, by the SHA-256 of its content: its bytes when the file is there and its
 * content still has that hash, or else a refusal, whatever it holds.
 */
export type FileReader = (hash: string) => Promise<Outcome<Uint8Array, unknown>>;

/** What the application shows: the business whose view a job's summary is, when one is named, and the kept files. */
export type View = { readonly business: string | undefined; readonly file: FileReader };

const html = "text/html; charset=utf-8";

/** What the application answers to a request, given the records and the view it shows. */
export async function respond(records: Records, view: View, request: Request): Promise<Response> {
  if (request.method !== "GET") {
    return { status: 405, type: "text/plain; charset=utf-8", body: "Método não permitido." };
  }
  const { path } = request;
  if (path === "/estilo.css") {
    return { status: 200, type: "text/css; charset=utf-8", body: stylesheet };
  }
  if (path === "/") {
    return page(jobsPage(view.business === undefined ? undefined : jobs(records.ledger)));
  }
  if (path === "/documentos") {
    return page(documentsPage(documentsOf(records)));
  }
  const document = after(path, "/documentos/");
  if (document !== undefined) {
    return documentAnswer(records, view.file, document);
  }
  const file = after(path, "/arquivos/");
  if (file !== undefined) {
    return fileAnswer(records, view.file, file);
  }
  return summaryAnswer(records, view.business, path);
}

function page(body: string): Response {
  return { status: 200, type: html, body };
}

function notFound(): Response {
  return { status: 404, type: html, body: notFoundPage() };
}

/** What follows `prefix` in `path`, if the path starts with it. */
function after(path: string, prefix: string): string | undefined {
  return path.startsWith(prefix) ? path.slice(prefix.length) : undefined;
}

/** The page of the document whose content is `hash`, between the documents before and after it in the list. */
async function documentAnswer(records: Records, file: FileReader, hash: string): Promise<Response> {
  const documents = documentsOf(records);
  const index = documents.findIndex(({ record }) => record.hash === hash);
  const document = documents[index];
  if (document === undefined) {
    return notFound();
  }
  const neighbours = { previous: documents[index - 1]?.record.hash, next: documents[index + 1]?.record.hash };
  return page(documentPage(document, await shownFile(file, document.record.hash), neighbours));
}

/**
 * The bytes of the kept file whose content is `hash`, as the type its content shows: only for a content the records
 * hold as fetched, so nothing else is ever asked for, and only a PNG, a JPEG or a PDF.
 */
async function fileAnswer(records: Records, file: FileReader, hash: string): Promise<Response> {
  if (!records.conversations.attachments.some((each) => each.state === "fetched" && each.hash === hash)) {
    return notFound();
  }
  const shown = await shownFile(file, hash);
  return shown.state === "shown" ? { status: 200, type: shown.type, body: shown.bytes } : notFound();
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

/** The summary of the job `path` names, when a business is named whose view it shows and the job is one. */
function summaryAnswer(records: Records, business: string | undefined, path: string): Response {
  const job = jobIn(path);
  if (business === undefined || job === undefined || !jobs(records.ledger).includes(job)) {
    return notFound();
  }
  return page(summaryPage(job, jobTotals(records.ledger, business, job)));
}

/** The job a summary address names, if the address is one. */
function jobIn(path: string): string | undefined {
  const job = after(path, "/obras/");
  if (job === undefined) {
    return undefined;
  }
  try {
    return decodeURIComponent(job);
  } catch {
    return undefined;
  }
}
