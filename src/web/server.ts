import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import type { Readable } from "node:stream";
import { dayIn, jobTimeZone } from "../core/days.ts";
import { refused } from "../core/outcome.ts";
import { type Question, readLocally } from "../core/questions.ts";
import type { Store } from "../store/store.ts";
import type { AgendaReader } from "./agenda.ts";
import { agreed, agreementAnswer } from "./agreeing.ts";
import { agreedTold, agreeingToldAnswer, agreeingToldAt, agreeingToldOf } from "./agreeing-told.ts";
import { closed, closingAnswer, closingOf } from "./closing.ts";
import { confirmExact } from "./confirm-exact.ts";
import { askedOf, decided, decisionAnswer, decisionAt } from "./decision.ts";
import { exactPath } from "./exact-page.ts";
import { searchPage } from "./find.ts";
import type { Fonts } from "./fonts.ts";
import { type Importer, type TakeImport, takeImports } from "./import-form.ts";
import { bodyLimit, formFrom, malformed, refusedUnread, tooLarge } from "./own-form.ts";
import { owned, owningAnswer } from "./owning.ts";
import { paid, payingOf, paymentAnswer, paymentAt } from "./payment.ts";
import { takePlan, takeUse } from "./planning.ts";
import { profilePath } from "./profile-page.ts";
import { profilingAnswer, profilingOf, saved } from "./profiling.ts";
import { chosen, questionPage } from "./question-page.ts";
import { registered, registeringOf, registrationAnswer, registrationAt } from "./registration.ts";
import { reimbursed, reimbursingAnswer, reimbursingAt, reimbursingOf } from "./reimbursing.ts";
import { renamed, renamingAnswer } from "./renaming.ts";
import { after, type FileReader, frameOf, page, type Response, respond, type View } from "./respond.ts";
import { settled, settlementAnswer } from "./settling.ts";
import { questionPath, searchPath } from "./shell.ts";
import { tellingAnswer, tellingAt, tellingOf, told } from "./telling.ts";

/** The application while it is serving. */
export type Running = {
  readonly url: string;
  close(): Promise<void>;
};

/**
 * What `serve` serves: the business whose view of the money a job's page shows, when one is named, else the business's
 * own side's; the port; how to read a kept file by its hash, without which no file is found; the fonts, read once by
 * the program that starts it, without which no font is found and the pages show the fonts of the system; the clock,
 * read once for each request, by default the machine's; and the secret of this run, which the forms of its pages carry
 * and a decision must bring back, by default 32 random bytes made as it starts, written in hexadecimal: a test fixes it.
 */
export type ServeOptions = {
  readonly importer?: Importer;
  readonly business?: string | undefined;
  readonly port: number;
  readonly file?: FileReader;
  readonly fonts?: Fonts;
  readonly agenda?: AgendaReader;
  readonly now?: () => Date;
  readonly secret?: string;
  readonly questionReader?: (text: string) => Promise<Question | undefined>;
};

const plain = "text/plain; charset=utf-8";

/**
 * Serves the records of `store` as `options.business` sees them, and the kept files `options.file` reads, on the
 * loopback address only, and takes the decisions of A conferir, the answers to the reimbursements asked, to the
 * payments told and to the agreements told, the people registered and renamed from Pessoas, what
 * was agreed with them and the payments said of their agreements, the payments of documents said from their pages, and
 * the business's profile, sent from its own pages. A `port` of 0 takes any free port; `url` says which.
 */
export function serve(store: Store, options: ServeOptions): Promise<Running> {
  const secret = options.secret ?? randomBytes(32).toString("hex");
  const takeImport = options.importer === undefined ? undefined : takeImports(options.importer, secret);
  const server = createServer((request, response) => {
    const { port } = server.address() as AddressInfo;
    void answerTo(request, port, store, { ...options, secret, takeImport }).then((answer) => {
      response.writeHead(answer.status, headersOf(answer));
      response.end(answer.body);
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${port}/`,
        close: () => new Promise((closed) => server.close(() => closed())),
      });
    });
  });
}

/**
 * The headers of an answer. Every one tells the browser not to guess its type, and closes the connection; none but a
 * font may be kept, and a font, which never changes under its name, for a day. An answer that sends the browser on says
 * where to. A page or another text may load nothing but the application's own stylesheet, fonts and images, and its PDF
 * in a frame, may send a form only to the application, as the money page sends the days of its period and A conferir a
 * decision, and may be shown in no frame, so that no other page can lay itself over a button; it sends a referrer to
 * the application only, never to another site, since with none at all the browser sends a form's `Origin` as `null`
 * and no decision could be told as coming from the application's page. A kept file or a font sends no referrer. A kept
 * file is a PNG, a JPEG or a PDF, which runs no script of the page, and carries no content security policy: one that
 * sandboxes it keeps Chrome from showing a PDF at all.
 */
function headersOf(answer: Response): Readonly<Record<string, string>> {
  const always = {
    "content-type": answer.type,
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "cache-control": answer.type === "font/woff2" ? "max-age=86400" : "no-store",
    connection: "close",
    ...(answer.location === undefined ? {} : { location: answer.location }),
  };
  return typeof answer.body === "string"
    ? {
        ...always,
        "referrer-policy": "same-origin",
        "content-security-policy":
          "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; frame-src 'self'; " +
          "base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      }
    : always;
}

/**
 * Answers only a request addressed to this application by its own name. A page of another site that points a name
 * of its own at this machine is refused before anything is read. A POST to the address of a reimbursement asked or of a
 * payment told is its answer, one to a proposal's address is a decision, one to
 * an entry's address of Pessoas a registration or a rename, one to a document's address a payment, and one to `/perfil`
 * the profile. A POST to /buscar searches the records and never writes. Every other request is answered by `respond`, which refuses all but a GET.
 */
async function answerTo(
  request: IncomingMessage,
  port: number,
  store: Store,
  options: ServeOptions & { readonly secret: string; readonly takeImport: TakeImport | undefined },
): Promise<Response> {
  const host = [`127.0.0.1:${port}`, `localhost:${port}`].find((name) => name === request.headers.host);
  if (host === undefined) {
    return { status: 403, type: plain, body: "Endereço não permitido." };
  }
  try {
    const { pathname, search } = new URL(String(request.url), "http://localhost");
    const now = (options.now ?? (() => new Date()))().toISOString();
    const view: View = {
      business: options.business,
      takeImport: options.takeImport,
      file: options.file ?? (async () => refused(undefined)),
      fonts: options.fonts,
      agenda: options.agenda,
      today: dayIn(now, jobTimeZone),
      keys: { secret: options.secret, decisionId: randomBytes(16).toString("hex") },
    };
    const taken =
      request.method === "POST" ? takenAt(pathname, search, now, store, view, options.questionReader) : undefined;
    if (taken !== undefined) {
      return await postAnswerTo(request, host, taken);
    }
    return await respond(store.read(), view, { method: String(request.method), path: pathname, query: search });
  } catch {
    return { status: 500, type: plain, body: "Erro interno." };
  }
}

/**
 * What takes the form of a POST to `path`, with the query `query`, at the instant `at`, if anything does: the answer to
 * the reimbursement asked whose code follows `/conferir/pedido/`, the payment told whose code follows
 * `/conferir/aviso/`, the agreement told whose code follows `/conferir/acordo/`, a decision on the proposal whose code
 * follows `/conferir/`, the closing or reopening of one settlement at `/extrato/` and the person's code,
 * the registration of the entry whose code follows `/pessoas/`, that it
 * is the business's own, the rename of the person it is, what was agreed with them or that a payment is of one of their agreements, as the form's
 * `acao` says, the payment of the document whose hash follows
 * `/documentos/`, or the business's profile, at `/perfil`. Each reads its form, refused when it is not this page's or is malformed, and only then is taken, in
 * one transaction of the store that reads, takes and writes. Search uses the same header and body limits, then
 * reads the records once without opening a write transaction.
 */
function takenAt(
  path: string,
  query: string,
  at: string,
  store: Store,
  view: View,
  reader: ServeOptions["questionReader"],
): ((body: Uint8Array) => Response | Promise<Response>) | undefined {
  if (path === exactPath()) return (body) => confirmExact(store, body, view.keys.secret, at);
  const pack = after(path, "/combinados/");
  if (pack !== undefined) return (body) => takeUse(store, body, view.keys.secret, view.today, pack);
  if (path === "/combinados") return (body) => takePlan(store, body, view.keys.secret, at);
  if (path === "/fontes") return view.takeImport;
  if (path === searchPath || path === questionPath) {
    return (body) => answerField(body, path, store, view, reader);
  }
  const statement = after(path, "/extrato/");
  if (statement !== undefined) {
    return (body) => {
      const form = closingOf(body, view.keys.secret);
      return form.ok
        ? closingAnswer(
            store.change((records) => closed(records, statement, form.value)),
            statement,
            query,
            view,
          )
        : form.refusal;
    };
  }
  if (path === profilePath) {
    return (body) => {
      const form = profilingOf(body, view.keys.secret);
      return form.ok
        ? profilingAnswer(
            store.change((records) => saved(records, form.value)),
            view,
          )
        : form.refusal;
    };
  }
  const reimbursement = reimbursingAt(path);
  if (reimbursement !== undefined) {
    return (body) => {
      const form = reimbursingOf({ code: reimbursement, body }, view.keys.secret, at);
      return form.ok
        ? reimbursingAnswer(
            store.change((records) => reimbursed(records, form.value)),
            form.value,
            view,
          )
        : form.refusal;
    };
  }
  const agreement = agreeingToldAt(path);
  if (agreement !== undefined) {
    return (body) => {
      const form = agreeingToldOf({ code: agreement, body }, view.keys.secret, at);
      return form.ok
        ? agreeingToldAnswer(
            store.change((records) => agreedTold(records, form.value)),
            form.value,
            view,
          )
        : form.refusal;
    };
  }
  const telling = tellingAt(path);
  if (telling !== undefined) {
    return (body) => {
      const form = tellingOf({ code: telling, body }, view.keys.secret, at);
      return form.ok
        ? tellingAnswer(
            store.change((records) => told(records, form.value)),
            form.value,
            view,
          )
        : form.refusal;
    };
  }
  const decision = decisionAt(path);
  if (decision !== undefined) {
    return (body) => {
      const form = askedOf({ code: decision, query, body }, view.keys.secret, at);
      return form.ok
        ? decisionAnswer(
            store.change((records) => decided(records, form.value)),
            form.value,
            view,
          )
        : form.refusal;
    };
  }
  const entry = registrationAt(path);
  if (entry !== undefined) {
    return (body) => {
      const form = registeringOf({ code: entry, body }, view.keys.secret, at);
      if (!form.ok) {
        return form.refusal;
      }
      const asked = form.value;
      switch (asked.action) {
        case "settle":
          return settlementAnswer(
            store.change((records) => settled(records, asked)),
            asked,
            view,
            query,
          );
        case "cash":
        case "agree":
          return agreementAnswer(
            store.change((records) => agreed(records, asked)),
            asked,
            view,
            query,
          );
        case "rename":
          return renamingAnswer(
            store.change((records) => renamed(records, asked)),
            asked,
            view,
            query,
          );
        case "mine":
          return owningAnswer(
            store.change((records) => owned(records, asked)),
            view,
            query,
          );
        case "register":
          return registrationAnswer(
            store.change((records) => registered(records, asked)),
            asked,
            view,
            query,
          );
      }
    };
  }
  const document = paymentAt(path);
  return document === undefined
    ? undefined
    : (body) => {
        const form = payingOf({ hash: document, body }, view.keys.secret, at);
        return form.ok
          ? paymentAnswer(
              store.change((records) => paid(records, form.value)),
              form.value,
              view,
            )
          : form.refusal;
      };
}

/**
 * The answer to a form sent with POST, as `take` gives it from its body: refused before its body is read when it does
 * not come from the application's own page or holds no form, and when its body grows past `bodyLimit`, reading no
 * further.
 */
async function postAnswerTo(
  request: IncomingMessage,
  host: string,
  take: (body: Uint8Array) => Response | Promise<Response>,
): Promise<Response> {
  const { origin, "sec-fetch-site": fetchSite, "content-type": contentType } = request.headers;
  const unread = refusedUnread({ host, origin, fetchSite, contentType });
  if (unread !== undefined) {
    return unread;
  }
  const body = await bodyOf(request);
  return body === undefined ? tooLarge : await take(body);
}

/**
 * The body of `request` once it ends; none as soon as it holds more than `bodyLimit` bytes, the request paused so that
 * nothing more of it is read while the answer is sent; and failing when the request does, as when it is cut off before
 * its end, so that no answer waits for it for ever.
 */
export function bodyOf(request: Readable): Promise<Uint8Array | undefined> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    request.on("data", (part: Buffer) => {
      size += part.length;
      parts.push(part);
      if (size > bodyLimit) {
        request.pause();
        resolve(undefined);
      }
    });
    request.on("end", () => resolve(Buffer.concat(parts)));
    request.on("error", reject);
  });
}

/** Both reading and adjusting filters are read-only. Only the separate reader form with this run's key can send text. */
async function answerField(
  body: Uint8Array,
  path: string,
  store: Store,
  view: View,
  reader: ServeOptions["questionReader"],
): Promise<Response> {
  const form = new URLSearchParams(new TextDecoder().decode(body));
  const term = form.get("termo")?.trim();
  if (term === undefined) return malformed;
  if (path === searchPath && !term.endsWith("?")) {
    const records = store.read();
    return page(frameOf(records, view), searchPage(records, term));
  }
  const mode = path === questionPath ? form.get("modo") : null;
  let filters: Question | undefined;
  if (mode === "ler") {
    const sent = formFrom(body, view.keys.secret);
    if (!sent.ok) return sent.refusal;
    if (reader === undefined || term === "") return malformed;
    filters = await reader(term);
  } else if (mode === "filtrar") {
    filters = chosen(form);
    if (filters === undefined) return malformed;
  } else {
    filters = readLocally(term);
  }
  const records = store.read();
  return page(
    frameOf(records, view),
    questionPage(
      records,
      term,
      view.today,
      filters,
      mode === "filtrar",
      reader === undefined ? undefined : view.keys.secret,
    ),
  );
}
