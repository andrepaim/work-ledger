import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import fc from "fast-check";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { keptFile } from "../../src/connectors/kept-files.ts";
import { recordAttachment, recordConversationImport } from "../../src/core/conversation.ts";
import { dayIn, jobTimeZone } from "../../src/core/days.ts";
import { recordReading } from "../../src/core/kept-readings.ts";
import { type Payment, recordPayment } from "../../src/core/ledger.ts";
import type { Person } from "../../src/core/people.ts";
import type { Proposal } from "../../src/core/proposals.ts";
import { demoBusiness, friday } from "../../src/demo/friday.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { openStore, type Store } from "../../src/store/store.ts";
import type { Fonts } from "../../src/web/fonts.ts";
import { bodyOf, type Running, serve } from "../../src/web/server.ts";
import { fridayMessages } from "../connectors/wacli-support.ts";
import { stageBooks } from "../core/agreement-support.ts";
import { chatReading, fetchedFile } from "../core/conversation-support.ts";
import { noticeBooks } from "../core/notice-support.ts";
import { readFile } from "../core/reading-support.ts";
import { booksOf, gravelItem } from "../core/reimbursement-support.ts";
import { accepted, ledgerOf, owed, paid as paidBy, reais } from "../core/support.ts";
import { invented } from "../intake/dry-run.ts";
import { temporaryFolder } from "../temp.ts";
import { week } from "./money-support.ts";
import { movementOf, near, payable, receiptAt } from "./payment-support.ts";
import { entryAt, personIdOf, street, streetKeys } from "./registration-support.ts";
import { amountOf, codeOf, contents, gravel, itemProposal, mainOf, proposedItem, quote, readingOf } from "./support.ts";

// The databases here are in memory, and the kept files in a folder made for these tests: all hold invented data only,
// the invented Friday and the invented receipt's picture and PDF.

const root = temporaryFolder("server");
afterAll(() => rmSync(root, { recursive: true, force: true }));
let folders = 0;

type Answer = {
  readonly status: number;
  readonly headers: Readonly<Record<string, unknown>> & { readonly location?: string | undefined };
  readonly body: string;
  readonly bytes: Buffer;
};

/**
 * One request to the running application, with full control of the headers sent, a header given as `undefined` left
 * out; and its body, when given, in the parts given: one part is sent with its length, more as chunks.
 */
function ask(
  url: string,
  options: {
    readonly method?: string;
    readonly host?: string;
    readonly headers?: Readonly<Record<string, string | undefined>>;
    readonly body?: readonly (string | Buffer)[];
  } = {},
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const { method = "GET", host, body = [] } = options;
    const length = body.length === 1 ? { "content-length": String(Buffer.byteLength(body[0] ?? "")) } : {};
    const given = Object.entries({ ...length, ...options.headers, ...(host === undefined ? {} : { host }) }).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    );
    const sent = request(url, { method, headers: Object.fromEntries(given) }, (response) => {
      const parts: Buffer[] = [];
      response.on("data", (part: Buffer) => parts.push(part));
      response.on("end", () =>
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: Buffer.concat(parts).toString("utf8"),
          bytes: Buffer.concat(parts),
        }),
      );
    });
    sent.on("error", reject);
    for (const part of body.slice(0, -1)) {
      sent.write(part);
    }
    sent.end(body.at(-1));
  });
}

/**
 * The content security policy of every page and every other text the application answers with: it loads only the
 * application's own, sends a form only to it, and is shown in no frame.
 */
const policy =
  "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; frame-src 'self'; base-uri 'none'; " +
  "form-action 'self'; frame-ancestors 'none'";

const open: { store: Store; running: Running }[] = [];

async function start(port = 0): Promise<{ store: Store; running: Running; port: string }> {
  const store = openStore(":memory:");
  store.change(() => ({ ok: true, value: friday }));
  const running = await serve(store, { business: demoBusiness, port });
  open.push({ store, running });
  return { store, running, port: new URL(running.url).port };
}

afterEach(async () => {
  for (const { store, running } of open.splice(0)) {
    await running.close();
    store.close();
  }
});

describe("accept-summary-shows-friday: the application serves the summary over HTTP", () => {
  it("serves the invented Friday from the database at the address it reports", async () => {
    const { running } = await start();
    const page = await ask(`${running.url}obras/${codeOf("Reforma da cozinha")}?de=2026-01-05`);

    expect(running.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
    expect(page.status).toBe(200);
    expect(page.body).toContain(`<h2>Recebido</h2><p class="figure">${amountOf("R$ 5.800,00")}</p>`);
  });

  it("shows what the database holds at the moment of each request", async () => {
    const { running, store } = await start();
    const before = await ask(`${running.url}obras/${codeOf("Reforma da cozinha")}`);
    store.change((records) => {
      const extra = { ...friday.ledger.payments[0], id: "another", amount: reais(100) } as Payment;
      const outcome = recordPayment(records.ledger, extra);
      return outcome.ok ? { ok: true, value: { ...records, ledger: outcome.value } } : outcome;
    });
    const after = await ask(`${running.url}obras/${codeOf("Reforma da cozinha")}`);

    expect(before.body).toContain(`<h2>Recebido</h2><p class="figure">${amountOf("R$ 5.800,00")}</p>`);
    expect(after.body).toContain(`<h2>Recebido</h2><p class="figure">${amountOf("R$ 5.900,00")}</p>`);
  });

  it("passes on the status and the kind of each answer", async () => {
    const { running } = await start();

    expect(await ask(`${running.url}nada`)).toMatchObject({
      status: 404,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
    expect(await ask(`${running.url}estilo.css`)).toMatchObject({
      status: 200,
      headers: { "content-type": "text/css; charset=utf-8" },
    });
    expect(await ask(running.url, { method: "POST" })).toMatchObject({ status: 405, body: "Método não permitido." });
  });
});

describe("accept-local-only: the application answers only on this machine, to requests addressed to it", () => {
  it("listens on the loopback address only", async () => {
    const { running, port } = await start();

    expect(new URL(running.url).hostname).toBe("127.0.0.1");
    await expect(ask(`http://127.0.0.1:${port}/`)).resolves.toMatchObject({ status: 200 });
    await expect(serve(openStore(":memory:"), { business: demoBusiness, port: Number(port) })).rejects.toMatchObject({
      code: "EADDRINUSE",
      address: "127.0.0.1",
    });
  });

  it("answers a request addressed to it as localhost", async () => {
    const { running, port } = await start();

    expect(await ask(running.url, { host: `localhost:${port}` })).toMatchObject({ status: 200 });
  });

  it.each([
    ["another site's name", (_port: string) => "example.com"],
    ["another site's name on the same port", (port: string) => `example.com:${port}`],
    ["its own address on another port", (_port: string) => "127.0.0.1:1"],
    ["localhost on another port", (_port: string) => "localhost:1"],
  ])("refuses a request addressed to %s, without reading the database", async (_what, hostOf) => {
    const { running, port, store } = await start();
    store.close();

    expect(await ask(running.url, { host: hostOf(port) })).toMatchObject({
      status: 403,
      headers: { "content-type": "text/plain; charset=utf-8" },
      body: "Endereço não permitido.",
    });
  });

  it("tells the browser to load nothing but its own stylesheet, fonts, images and frames, show it in no frame, keep no copy, send a referrer to itself only, and close the connection", async () => {
    const { running } = await start();

    expect((await ask(running.url)).headers).toMatchObject({
      "content-security-policy": policy,
      "x-content-type-options": "nosniff",
      "referrer-policy": "same-origin",
      "cache-control": "no-store",
      connection: "close",
    });
  });

  it("answers 500, with no detail, when the database cannot be read", async () => {
    const { running, store } = await start();
    store.close();

    expect(await ask(running.url)).toMatchObject({
      status: 500,
      headers: { "content-type": "text/plain; charset=utf-8" },
      body: "Erro interno.",
    });
  });
});

/** The application serving the invented Friday with the invented week at the bank, reading the clock `now` if given. */
async function servingTheWeek(now?: () => Date): Promise<Running> {
  const store = openStore(":memory:");
  store.change(() => ({
    ok: true,
    value: { ...friday, ledger: { ...friday.ledger, bankEvidence: [] }, bank: week() },
  }));
  return serving(store, now === undefined ? {} : { now });
}

/** The range the money page at `url` shows, as its header writes it. */
const rangeAt = async (url: string) => /<p class="range">([^<]*)<\/p>/.exec((await ask(url)).body)?.[1];

describe("accept-money-period-in-address: the server reads the period and the filter from the address, and today from its clock", () => {
  it("ends the presets on the day in São Paulo of the instant the clock it is given says", async () => {
    const running = await servingTheWeek(() => new Date("2026-01-10T02:30:00.000Z"));

    expect(await rangeAt(`${running.url}dinheiro?periodo=dia`)).toBe("09/01/2026");
    expect(await rangeAt(`${running.url}dinheiro?periodo=semana&filtro=saidas`)).toBe("05/01 a 09/01/2026");
    expect((await ask(`${running.url}dinheiro?periodo=dia&filtro=saidas`)).body).toContain(
      '<p class="count">1 movimento</p>',
    );
  });

  it("reads the clock again for each request", async () => {
    const instants = ["2026-01-10T02:59:59.999Z", "2026-01-10T03:00:00.000Z"];
    const running = await servingTheWeek(() => new Date(instants.shift() ?? "2026-02-01T12:00:00.000Z"));

    expect(await rangeAt(`${running.url}dinheiro?periodo=dia`)).toBe("09/01/2026");
    expect(await rangeAt(`${running.url}dinheiro?periodo=dia`)).toBe("10/01/2026");
  });

  it("reads the machine's clock when it is given none", async () => {
    const running = await servingTheWeek();
    const day = () => {
      const [year, month, date] = dayIn(new Date().toISOString(), jobTimeZone).split("-");
      return `${date}/${month}/${year}`;
    };
    const before = day();
    const range = await rangeAt(`${running.url}dinheiro?periodo=dia`);

    expect([before, day()]).toContain(range);
  });

  it("passes the query of the address to the page, and a page under the same path with none", async () => {
    const running = await servingTheWeek(() => new Date("2026-01-10T12:00:00.000Z"));

    expect((await ask(`${running.url}dinheiro?periodo=total&filtro=cartao`)).body).toContain(
      '<p class="range all">tudo o que foi importado</p>',
    );
    expect(await rangeAt(`${running.url}dinheiro`)).toBe("01/01 a 10/01/2026");
    expect(await rangeAt(`${running.url}dinheiro?`)).toBe("01/01 a 10/01/2026");
  });
});

describe("accept-home-is-today: Hoje says today in São Paulo by the clock the server is given", () => {
  it("writes under its title the day in São Paulo of the instant the clock says, read again for each request", async () => {
    const instants = ["2026-12-11T02:59:59.999Z", "2026-12-11T03:00:00.000Z"];
    const running = await servingTheWeek(() => new Date(instants.shift() ?? "2026-02-01T12:00:00.000Z"));
    const dateAt = async (url: string) => /<p class="date">([^<]*)<\/p>/.exec((await ask(url)).body)?.[1];

    expect(await dateAt(running.url)).toBe("quinta-feira, 10 de dezembro de 2026");
    expect(await dateAt(`${running.url}?periodo=dia`)).toBe("sexta-feira, 11 de dezembro de 2026");
  });

  it("ends the periods of Hoje on that day", async () => {
    const running = await servingTheWeek(() => new Date("2026-01-10T02:30:00.000Z"));

    expect(await rangeAt(`${running.url}?periodo=semana`)).toBe("05/01 a 09/01/2026");
  });
});

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const photo = () => invented("receipt.png");
const document = () => invented("receipt.pdf");

/**
 * A database holding the Friday's messages, the gravel's photo fetched as the invented receipt's picture and the quote
 * as its PDF, both read; and a folder of its own keeping both files under their hashes, with mode 600.
 */
function keptFriday(): { readonly store: Store; readonly attachments: string } {
  folders += 1;
  const attachments = join(root, `attachments-${folders}`);
  mkdirSync(attachments, { mode: 0o700 });
  for (const bytes of [photo(), document()]) {
    writeFileSync(join(attachments, sha256(bytes)), bytes, { mode: 0o600 });
  }
  const store = openStore(":memory:");
  store.change((records) => {
    const imported = accepted(recordConversationImport(records.conversations, chatReading("import-1", fridayMessages)));
    const photoFetched = accepted(recordAttachment(imported, fetchedFile(gravel, sha256(photo()))));
    const conversations = accepted(recordAttachment(photoFetched, fetchedFile(quote, sha256(document()))));
    const readings = [sha256(photo()), sha256(document())].reduce(
      (kept, hash) => accepted(recordReading(kept, conversations, readFile(hash, readingOf()))),
      records.readings,
    );
    return { ok: true, value: { ...records, conversations, readings } };
  });
  return { store, attachments };
}

async function serving(store: Store, options: Partial<Parameters<typeof serve>[1]> = {}): Promise<Running> {
  const running = await serve(store, { port: 0, ...options });
  open.push({ store, running });
  return running;
}

describe("accept-file-served-by-content: the application sends a kept file as its content shows, never cached or sniffed", () => {
  it.each([
    ["the picture", photo, "image/png"],
    ["the PDF", document, "application/pdf"],
  ])("sends %s kept under its hash, byte for byte, as the type its content shows", async (_what, bytes, type) => {
    const { store, attachments } = keptFriday();
    const running = await serving(store, { file: (hash) => keptFile(attachments, hash) });

    const answer = await ask(`${running.url}arquivos/${sha256(bytes())}`);

    expect(answer.status).toBe(200);
    expect(answer.headers["content-type"]).toBe(type);
    expect(new Uint8Array(answer.bytes)).toEqual(bytes());
  });

  it("tells the browser not to guess its type, keep a copy or send a referrer, and sends no content security policy", async () => {
    const { store, attachments } = keptFriday();
    const running = await serving(store, { file: (hash) => keptFile(attachments, hash) });

    const answer = await ask(`${running.url}arquivos/${sha256(document())}`);

    expect(answer.headers).toMatchObject({
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "cache-control": "no-store",
      connection: "close",
    });
    expect(answer.headers["content-security-policy"]).toBeUndefined();
  });

  it("does not find a kept file whose content changed since it was kept, nor show it on its page", async () => {
    const { store, attachments } = keptFriday();
    const running = await serving(store, { file: (hash) => keptFile(attachments, hash) });
    const hash = sha256(photo());
    writeFileSync(join(attachments, hash), "invented other content");

    expect(await ask(`${running.url}arquivos/${hash}`)).toMatchObject({ status: 404 });
    expect((await ask(`${running.url}documentos/${hash}`)).body).toContain(
      '<p class="missing">O arquivo não está aqui',
    );
  });

  it("shows a document's page with its picture, under the pages' own policy", async () => {
    const { store, attachments } = keptFriday();
    const running = await serving(store, { file: (hash) => keptFile(attachments, hash) });
    const hash = sha256(photo());

    const page = await ask(`${running.url}documentos/${hash}`);

    expect(page.body).toContain(`<img src="/arquivos/${hash}" alt="O documento">`);
    expect(page.headers["content-security-policy"]).toBe(policy);
  });

  it("finds no file when it is given no way to read them, as the demonstration is", async () => {
    const { store } = keptFriday();
    const running = await serving(store);
    const hash = sha256(photo());

    expect(await ask(`${running.url}arquivos/${hash}`)).toMatchObject({ status: 404 });
    expect((await ask(`${running.url}documentos/${hash}`)).body).toContain(
      '<p class="missing">O arquivo não está aqui',
    );
  });

  it("serves the documents and the list of jobs without a business", async () => {
    const { store } = keptFriday();
    const running = await serving(store);

    expect(await ask(`${running.url}documentos`)).toMatchObject({ status: 200 });
    expect((await ask(`${running.url}obras`)).body).toContain('<p class="sheet empty">Nenhuma obra ainda.</p>');
  });
});

/** Invented bytes for each font the pages use. */
const fonts = () =>
  Object.fromEntries(
    [
      "ibm-plex-sans-latin-400-normal",
      "ibm-plex-sans-latin-500-normal",
      "ibm-plex-sans-latin-600-normal",
      "ibm-plex-mono-latin-400-normal",
      "ibm-plex-mono-latin-500-normal",
    ].map((name, index) => [name, new Uint8Array([0x77, 0x4f, 0x46, 0x32, index])]),
  ) as Fonts;

describe("accept-nothing-from-outside: the application serves the fonts it is given, which may be kept for a day, and tells the browser to load nothing else", () => {
  it("serves a font it was given as WOFF2, byte for byte, which the browser may keep for a day", async () => {
    const { store } = keptFriday();
    const given = fonts();
    const running = await serving(store, { fonts: given });

    const font = await ask(`${running.url}letras/ibm-plex-mono-latin-500-normal.woff2`);

    expect(font.status).toBe(200);
    expect(new Uint8Array(font.bytes)).toEqual(given["ibm-plex-mono-latin-500-normal"]);
    expect(font.headers).toMatchObject({
      "content-type": "font/woff2",
      "cache-control": "max-age=86400",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      connection: "close",
    });
  });

  it("keeps every other answer from being kept, and tells the browser of a page or the stylesheet to load nothing else", async () => {
    const { store } = keptFriday();
    const running = await serving(store, { fonts: fonts() });

    for (const path of ["", "documentos", "estilo.css", "nada"]) {
      expect((await ask(`${running.url}${path}`)).headers).toMatchObject({
        "cache-control": "no-store",
        "content-security-policy": policy,
      });
    }
  });

  it("finds no font when it is given none, as the demonstration in the tests is", async () => {
    const { store } = keptFriday();
    const running = await serving(store);

    expect(await ask(`${running.url}letras/ibm-plex-sans-latin-400-normal.woff2`)).toMatchObject({
      status: 404,
      headers: { "cache-control": "no-store" },
    });
  });
});

// Deciding over HTTP, on the invented Friday's documents with proposals of every form made of invented names and
// numbers, and an invented secret of the run.

const secret = "5e".repeat(32);
const clock = "2026-12-10T17:05:00.000Z";

const fulana: Person = {
  id: "person:fulana",
  name: "Fulana Exemplo",
  identifiers: [{ kind: "name", value: "fulana exemplo" }],
};
const beltrano: Person = {
  id: "person:beltrano",
  name: "Beltrano Exemplo",
  identifiers: [{ kind: "tax-number", value: "55555555555" }],
};

/** The ids of the proposals kept to be decided. */
const ids = {
  gravel: `item-proposal:${contents.gravel}`,
  pair: "who-is-who:pair",
  other: "other:transfer",
  taken: "who-is-who:taken",
  sand: `item-proposal:${contents.sand}`,
} as const;

/** The invented Friday with Fulana and Beltrano recorded and a proposal of each form. */
function toDecide(): Records {
  const waiting = (id: string, changes: Proposal["changes"]): Proposal => ({
    id,
    state: "suggested",
    version: 1,
    changes,
    decisions: [],
  });
  return {
    ...friday,
    people: [fulana, beltrano],
    proposals: [
      itemProposal(proposedItem(contents.gravel)),
      waiting(ids.pair, [
        {
          kind: "record-person",
          person: {
            id: "person:cliente",
            name: "Cliente Inventado",
            identifiers: [{ kind: "name", value: "cliente inventado" }],
          },
        },
      ]),
      waiting(ids.other, [
        { kind: "assign-job", payment: "transfer", job: "cozinha" },
        { kind: "withdraw", allocation: "a" },
      ]),
      waiting(ids.taken, [
        { kind: "add-identifier", person: fulana.id, identifier: { kind: "tax-number", value: "55555555555" } },
      ]),
      itemProposal(proposedItem(contents.sand)),
    ],
  };
}

/** The application serving `toDecide()`, the secret fixed and the clock at `clock` unless `options` say otherwise. */
async function deciding(options: Partial<Parameters<typeof serve>[1]> = {}) {
  const store = openStore(":memory:");
  store.change(() => ({ ok: true, value: toDecide() }));
  const running = await serving(store, { secret, now: () => new Date(clock), ...options });
  const port = new URL(running.url).port;
  return { store, running, port, own: `http://127.0.0.1:${port}` };
}

/** The bar's form, `fields` instead of its own, as the browser writes it. */
const formOf = (fields: Readonly<Record<string, string>> = {}) =>
  new URLSearchParams({ versao: "1", pedido: "pedido-1", chave: secret, acao: "confirmar", ...fields }).toString();

/** The headers the browser sends with the form of the application's page at `own`, `headers` instead of its own. */
const fromPage = (own: string, headers: Readonly<Record<string, string | undefined>> = {}) => ({
  origin: own,
  "sec-fetch-site": "same-origin",
  "content-type": "application/x-www-form-urlencoded",
  ...headers,
});

/** A POST of the bar's form of `id`, with `fields`, `headers` and the query `query`, to the application at `own`. */
const send = (
  own: string,
  id: string,
  options: {
    readonly fields?: Readonly<Record<string, string>>;
    readonly headers?: Readonly<Record<string, string | undefined>>;
    readonly query?: string;
    readonly body?: readonly (string | Buffer)[];
  } = {},
) =>
  ask(`${own}/conferir/${codeOf(id)}${options.query ?? ""}`, {
    method: "POST",
    headers: fromPage(own, options.headers),
    body: options.body ?? [formOf(options.fields)],
  });

/** What `store` keeps, to be compared. */
const keptIn = (store: Store) => JSON.stringify(store.read());

/** The value of the hidden field `name` of the form in `page`. */
const fieldIn = (page: string, name: string) =>
  new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(page)?.[1];

describe("accept-decide-writes-once: a decision is written whole, with its history, against the version seen, once", () => {
  it("records the item confirmed, with the decision by the owner at the server's clock, against the version sent", async () => {
    const { store, own } = await deciding();

    expect((await send(own, ids.gravel)).status).toBe(303);
    const kept = store.read();
    expect(kept.ledger.items).toEqual([...friday.ledger.items, proposedItem(contents.gravel)]);
    expect(kept.proposals[0]).toEqual({
      ...itemProposal(proposedItem(contents.gravel)),
      state: "confirmed",
      version: 2,
      decisions: [
        { id: "pedido-1", proposal: ids.gravel, expectedVersion: 1, author: "owner", at: clock, action: "confirm" },
      ],
    });
  });

  it("changes the people only on confirming who is who, and only the proposal on rejecting or leaving it for later", async () => {
    for (const [acao, state, people] of [
      ["confirmar", "confirmed", 3],
      ["recusar", "rejected", 2],
      ["depois", "pending", 2],
    ] as const) {
      const { store, own } = await deciding();

      expect((await send(own, ids.pair, { fields: { acao } })).status).toBe(303);
      expect(store.read().people).toHaveLength(people);
      expect(store.read().proposals[1]?.state).toBe(state);
      expect(store.read().ledger).toEqual(toDecide().ledger);
    }
  });

  it("takes the same form sent twice, whatever its button the second time, as one decision", async () => {
    const { store, own } = await deciding();

    const first = await send(own, ids.gravel);
    const once = keptIn(store);
    const again = await send(own, ids.gravel, { fields: { acao: "recusar" } });

    expect(again.status).toBe(303);
    expect(again.headers).toMatchObject({ location: first.headers.location });
    expect(keptIn(store)).toBe(once);
    expect(store.read().proposals[0]?.decisions).toHaveLength(1);
  });

  it("refuses the form of a page that showed an earlier version, writing nothing", async () => {
    const { store, own } = await deciding();
    const page = (await ask(`${own}/conferir/${codeOf(ids.gravel)}`)).body;
    const other = (await ask(`${own}/conferir/${codeOf(ids.gravel)}`)).body;
    await send(own, ids.gravel, { fields: { pedido: String(fieldIn(page, "pedido")), acao: "depois" } });
    const kept = keptIn(store);

    const late = await send(own, ids.gravel, { fields: { pedido: String(fieldIn(other, "pedido")) } });

    expect(late.status).toBe(409);
    expect(late.body).toContain('<p class="alert" role="alert">Esta proposta mudou enquanto você olhava.');
    expect(keptIn(store)).toBe(kept);
  });
});

describe("accept-decide-answers: after a decision the browser goes on to the next proposal; a refusal shows the proposal again", () => {
  it("sends the browser on, with 303, to the next proposal of the kind listed, whose page says what was decided", async () => {
    const { own } = await deciding();

    const answer = await send(own, ids.gravel, { query: "?tipo=itens" });
    const { location } = answer.headers;
    const next = await ask(`${own}${String(location)}`);

    expect(answer.status).toBe(303);
    expect(location).toBe(`/conferir/${codeOf(ids.sand)}?tipo=itens&feito=${codeOf(ids.gravel)}`);
    expect(next.status).toBe(200);
    expect(mainOf(next.body)).toContain(
      `<div class="done-line" role="status"><span>Decidido: Registrar.</span> <a href="/conferir/` +
        `${codeOf(ids.gravel)}?tipo=itens">Registrar este recibo de R$ 480,00 em cozinha?</a> ` +
        `<a class="to-job" href="/obras/${codeOf("cozinha")}">Ver na obra</a>` +
        `<form class="undo" method="post" action="/conferir/${codeOf(ids.gravel)}?tipo=itens">`,
    );
  });

  it("accept-item-seen-in-job: shows a confirmed item in its job's page, linked from the line of what was decided, and takes it out once undone", async () => {
    const { own } = await deciding();

    expect((await ask(`${own}/obras/${codeOf("cozinha")}`)).status).toBe(404);
    await send(own, ids.gravel);
    const job = mainOf((await ask(`${own}/obras/${codeOf("cozinha")}`)).body);

    expect(job).toContain('<p class="count">1 recibo</p>');
    expect(job).toContain(
      '<td class="desc" role="cell">Brita 2 m³</td><td class="num" role="cell"><span class="amt"><span class="cur">R$ ' +
        `</span>480,00</span></td><td class="docs" role="cell"><a href="/documentos/${contents.gravel}">Ver documento` +
        "</a></td>",
    );
    expect(job).toContain("1 recibo lido desta obra espera sua decisão.");
    await send(own, ids.gravel, { fields: { versao: "2", pedido: "pedido-2", acao: "desfazer" } });

    expect((await ask(`${own}/obras/${codeOf("cozinha")}`)).status).toBe(404);
  });

  it.each([
    ["a proposal of no screen of its own, which no page offers to decide", ids.other, 409, ""],
    ["a change the people refuse", ids.taken, 409, "Não foi possível registrar o que esta proposta pede."],
    ["a proposal no one has", "nada", 404, ""],
  ])("answers %s without writing anything", async (_what, id, status, alert) => {
    const { store, own } = await deciding();
    const before = keptIn(store);
    const answer = await send(own, id);

    expect(answer.status).toBe(status);
    expect(answer.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(answer.body).toContain(alert);
    expect(keptIn(store)).toBe(before);
  });

  it.each([
    ["an address that cannot be decoded", "%E0%A4%A"],
    ["the old address of a proposal, its id through encodeURIComponent", encodeURIComponent(ids.gravel)],
    ["the code of a proposal's id in capitals", codeOf(ids.gravel).toUpperCase()],
    ["the code of a proposal's id followed by more", `${codeOf(ids.gravel)}/`],
  ])("answers a decision sent to %s with the page not found, writing nothing", async (_what, segment) => {
    const { store, own } = await deciding();
    const before = keptIn(store);
    const answer = await ask(`${own}/conferir/${segment}`, {
      method: "POST",
      headers: fromPage(own),
      body: [formOf()],
    });

    expect(answer.status).toBe(404);
    expect(answer.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(keptIn(store)).toBe(before);
  });

  it("answers a decision on a proposal decided already with 409, the decided line and the alert", async () => {
    const { store, own } = await deciding();
    await send(own, ids.gravel);
    const kept = keptIn(store);

    const late = await send(own, ids.gravel, { fields: { versao: "2", pedido: "pedido-2" } });

    expect(late.status).toBe(409);
    expect(late.body).toContain('<p class="alert" role="alert">Esta proposta já tinha sido decidida.</p>');
    expect(late.body).toContain('<p class="decided-line">Já decidida: confirmada em 10/12/2026 às 14:05</p>');
    expect(keptIn(store)).toBe(kept);
  });

  it("says a proposal decided in another window was decided already, not that it changed, the page there showing no bar", async () => {
    const { store, own } = await deciding();
    const page = (await ask(`${own}/conferir/${codeOf(ids.gravel)}`)).body;
    const other = (await ask(`${own}/conferir/${codeOf(ids.gravel)}`)).body;
    await send(own, ids.gravel, { fields: { pedido: String(fieldIn(page, "pedido")) } });
    const kept = keptIn(store);

    const late = await send(own, ids.gravel, { fields: { pedido: String(fieldIn(other, "pedido")), acao: "recusar" } });

    expect(late.status).toBe(409);
    expect(late.body).toContain('<p class="alert" role="alert">Esta proposta já tinha sido decidida.</p>');
    expect(late.body).not.toContain("mudou enquanto");
    expect(late.body).not.toContain('<form class="q-actions"');
    expect(keptIn(store)).toBe(kept);
  });

  it("says a proposal left for later already was left for later, when a form leaves it for later again", async () => {
    const { store, own } = await deciding();
    await send(own, ids.gravel, { fields: { acao: "depois" } });
    const kept = keptIn(store);

    const again = await send(own, ids.gravel, { fields: { versao: "2", pedido: "pedido-2", acao: "depois" } });

    expect(again.status).toBe(409);
    expect(again.body).toContain('<p class="alert" role="alert">Esta proposta já tinha sido deixada para depois.</p>');
    expect(again.body).toContain('<form class="q-actions"');
    expect(keptIn(store)).toBe(kept);
  });
});

describe("accept-undo-from-screen: Desfazer, sent from the page, undoes the last decision, written whole, once", () => {
  /** The page at `address` of the application at `own`. */
  const pageAt = async (own: string, address: string) => String((await ask(`${own}${address}`)).body);

  /** The undo's form of `page`, as the browser sends it. */
  const undoOf = (page: string) => ({
    acao: "desfazer",
    versao: String(fieldIn(page, "versao")),
    pedido: String(fieldIn(page, "pedido")),
  });

  it("undoes a confirmation from the line of what was decided, back to the proposal itself, which waits again", async () => {
    const { store, own } = await deciding();
    const confirmed = await send(own, ids.gravel, { query: "?tipo=itens" });
    const next = await pageAt(own, String(confirmed.headers.location));

    const undone = await send(own, ids.gravel, { query: "?tipo=itens", fields: undoOf(next) });
    const location = String(undone.headers.location);
    const back = mainOf(await pageAt(own, location));

    expect(undone.status).toBe(303);
    expect(location).toBe(`/conferir/${codeOf(ids.gravel)}?tipo=itens&feito=${codeOf(ids.gravel)}`);
    expect(store.read().ledger).toEqual(toDecide().ledger);
    expect(store.read().proposals[0]).toMatchObject({
      state: "suggested",
      version: 3,
      decisions: [{ action: "confirm" }, { author: "owner", at: clock, action: "undo", expectedVersion: 2 }],
    });
    expect(back).toContain(
      '<div class="done-line" role="status"><span>Desfeito. A pergunta voltou para a fila.</span>',
    );
    expect(back).toContain('<input type="hidden" name="versao" value="3">');
    expect(back).toContain('<button class="btn primary" name="acao" value="confirmar">Registrar</button>');
  });

  it("undoes a rejection from the decided proposal's page under Decididas, back to the proposal with every kind", async () => {
    const { store, own } = await deciding();
    await send(own, ids.pair, { fields: { acao: "recusar" } });
    const page = await pageAt(own, `/conferir/${codeOf(ids.pair)}?tipo=decididas`);

    const undone = await send(own, ids.pair, { query: "?tipo=decididas", fields: undoOf(page) });

    expect(undone.status).toBe(303);
    expect(undone.headers.location).toBe(`/conferir/${codeOf(ids.pair)}?feito=${codeOf(ids.pair)}`);
    expect(store.read().people).toEqual(toDecide().people);
    expect(store.read().proposals[1]?.state).toBe("suggested");
  });

  it("refuses the undo of a second window once the first undid it, saying it was undone already, writing nothing", async () => {
    const { store, own } = await deciding();
    await send(own, ids.gravel);
    const address = `/conferir/${codeOf(ids.gravel)}`;
    const first = await pageAt(own, address);
    const second = await pageAt(own, address);
    expect((await send(own, ids.gravel, { fields: undoOf(first) })).status).toBe(303);
    const kept = keptIn(store);

    const late = await send(own, ids.gravel, { fields: undoOf(second) });

    expect(late.status).toBe(409);
    expect(late.body).toContain('<p class="alert" role="alert">Esta decisão já tinha sido desfeita.</p>');
    expect(late.body).toContain('<form class="q-actions"');
    expect(keptIn(store)).toBe(kept);
  });

  it("refuses the undo of a proposal this screen cannot decide, writing nothing", async () => {
    const { store, own } = await deciding();
    const kept = keptIn(store);

    const refused = await send(own, ids.other, { fields: { acao: "desfazer" } });

    expect(refused.status).toBe(409);
    expect(keptIn(store)).toBe(kept);
  });
});

describe("accept-correct-item: the owner corrects a receipt's item from its page and confirms it, written whole, once", () => {
  /** The page at `address` of the application at `own`. */
  const pageAt = async (own: string, address: string) => String((await ask(`${own}${address}`)).body);

  /** The form that corrects the item on `page`, as the browser sends it with its fields as typed, `typed` instead. */
  const correctionOf = (page: string, typed: Readonly<Record<string, string>>) => ({
    acao: "corrigir",
    versao: String(fieldIn(page, "versao")),
    pedido: String(fieldIn(page, "pedido")),
    ...Object.fromEntries(
      ["obra", "valor", "data", "descricao"].map((name) => [
        name,
        String(new RegExp(` name="${name}" value="([^"]*)"`).exec(page)?.[1]),
      ]),
    ),
    ...typed,
  });

  it("records the corrected item, says so, shows what changed under Decididas and its job's page, and undoes it", async () => {
    const { store, own } = await deciding();
    const page = await pageAt(own, `/conferir/${codeOf(ids.gravel)}?tipo=itens`);

    const corrected = await send(own, ids.gravel, {
      query: "?tipo=itens",
      fields: correctionOf(page, { obra: "banheiro", valor: "490,00" }),
    });
    const location = String(corrected.headers.location);
    const next = mainOf(await pageAt(own, location));
    const item = proposedItem(contents.gravel, { job: "banheiro", amount: reais(490) });

    expect(corrected.status).toBe(303);
    expect(location).toBe(`/conferir/${codeOf(ids.sand)}?tipo=itens&feito=${codeOf(ids.gravel)}`);
    expect(store.read().ledger.items).toEqual([...friday.ledger.items, item]);
    expect(store.read().proposals[0]).toMatchObject({
      state: "corrected",
      version: 2,
      decisions: [
        {
          id: fieldIn(page, "pedido"),
          author: "owner",
          at: clock,
          action: "correct",
          changes: [{ kind: "record-item", item }],
        },
      ],
    });
    expect(next).toContain(
      '<div class="done-line" role="status"><span>Confirmada com correções.</span> <a href="/conferir/' +
        `${codeOf(ids.gravel)}?tipo=itens">Registrar este recibo de R$\u00a0490,00 em banheiro?</a> ` +
        `<a class="to-job" href="/obras/${codeOf("banheiro")}">Ver na obra</a>` +
        `<form class="undo" method="post" action="/conferir/${codeOf(ids.gravel)}?tipo=itens">`,
    );

    const decided = mainOf(await pageAt(own, `/conferir/${codeOf(ids.gravel)}?tipo=decididas`));
    expect(decided).toContain(
      '<ul class="corrections"><li>Obra: cozinha → banheiro</li><li>Valor: <span class="amt"><span class="cur">R$ ' +
        '</span>480,00</span> → <span class="amt"><span class="cur">R$ </span>490,00</span></li></ul>',
    );
    expect(decided).toContain("Registrar este recibo de R$\u00a0490,00 em banheiro?");
    const job = mainOf(await pageAt(own, `/obras/${codeOf("banheiro")}`));
    expect(job).toContain(
      '<td class="desc" role="cell">Brita 2 m³</td><td class="num" role="cell"><span class="amt"><span class="cur">R$ ' +
        `</span>490,00</span></td><td class="docs" role="cell"><a href="/documentos/${contents.gravel}">`,
    );
    expect((await ask(`${own}/obras/${codeOf("cozinha")}`)).status).toBe(404);

    const undone = await send(own, ids.gravel, {
      fields: { acao: "desfazer", versao: "2", pedido: String(fieldIn(next, "pedido")) },
    });
    const back = mainOf(await pageAt(own, String(undone.headers.location)));

    expect(undone.status).toBe(303);
    expect(store.read().ledger).toEqual(toDecide().ledger);
    expect(store.read().proposals[0]).toMatchObject({ state: "suggested", version: 3 });
    expect(back).toContain("Registrar este recibo de R$\u00a0480,00 em cozinha?");
    expect(back).toContain('<span>Um item de <span class="amt"><span class="cur">R$ </span>480,00</span> em cozinha');
    expect(back).toContain('id="obra" name="obra" value="cozinha">');
    expect(back).toContain('id="valor" name="valor" value="480,00">');
    expect((await ask(`${own}/obras/${codeOf("banheiro")}`)).status).toBe(404);
  });

  it("confirms the item as proposed when the form is sent as the page filled it", async () => {
    const { store, own } = await deciding();
    const page = await pageAt(own, `/conferir/${codeOf(ids.gravel)}`);

    expect((await send(own, ids.gravel, { fields: correctionOf(page, {}) })).status).toBe(303);
    expect(store.read().proposals[0]).toMatchObject({ state: "confirmed", decisions: [{ action: "confirm" }] });
    expect(store.read().ledger.items).toEqual([...friday.ledger.items, proposedItem(contents.gravel)]);
  });

  it("answers fields it cannot take with 422, the form open holding them under a new id, writing nothing", async () => {
    const { store, own } = await deciding();
    const page = await pageAt(own, `/conferir/${codeOf(ids.gravel)}`);
    const kept = keptIn(store);

    const refused = await send(own, ids.gravel, { fields: correctionOf(page, { valor: "4,8", descricao: " " }) });

    expect(refused.status).toBe(422);
    expect(refused.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(refused.body).toContain('<details class="disclosure correct" open>');
    expect(refused.body).toContain('id="valor" name="valor" value="4,8" aria-invalid="true"');
    expect(refused.body).toContain('<p class="field-error" id="descricao-erro">Diga o que é.</p>');
    expect(fieldIn(refused.body, "pedido")).toMatch(/^[0-9a-f]{32}$/);
    expect(fieldIn(refused.body, "pedido")).not.toBe(fieldIn(page, "pedido"));
    expect(keptIn(store)).toBe(kept);

    const again = await send(own, ids.gravel, {
      fields: correctionOf(refused.body, { valor: "4,80", descricao: "Brita" }),
    });
    expect(again.status).toBe(303);
    expect(store.read().ledger.items).toEqual([
      ...friday.ledger.items,
      proposedItem(contents.gravel, { amount: reais(4.8), description: "Brita" }),
    ]);
  });
});

/** The headers, as `own` gives them, of a form that does not come from the application's page, by what is wrong. */
const elsewhere = [
  ["no Origin", (_own: string) => ({ origin: undefined })],
  ["another site's Origin", (_own: string) => ({ origin: "http://example.com" })],
  ["its own address on another port", (_own: string) => ({ origin: "http://127.0.0.1:1" })],
  ["its other name than the one addressed", (own: string) => ({ origin: own.replace("127.0.0.1", "localhost") })],
  ["a browser saying it comes from another site", (_own: string) => ({ "sec-fetch-site": "cross-site" })],
  [
    "a browser saying it comes from the same site, not the same page",
    (_own: string) => ({ "sec-fetch-site": "same-site" }),
  ],
] as const;

/** A `chave` that is not the secret of this run, by what it is. */
const otherChaves = [
  ["a wrong chave", { chave: `${"5e".repeat(31)}5f` }],
  ["an empty chave", { chave: "" }],
] as const;

/** A type of a body that is not a form, by what it is. */
const notForms = [
  ["no type", undefined],
  ["a text", "text/plain"],
  ["a form of parts", "multipart/form-data; boundary=x"],
  ["JSON", "application/json"],
] as const;

/** How a body too long is sent: in one part with its length, or in three chunks. */
const tooLong = [
  ["with its length", 1],
  ["in chunks", 3],
] as const;

/** `whole` cut in `parts` parts, as near equal as they can be. */
const partsOf = (whole: string, parts: number) => {
  const size = Math.ceil(whole.length / parts);
  return [0, 1, 2].slice(0, parts).map((index) => whole.slice(index * size, (index + 1) * size));
};

/** A request to `own` refused as not coming from the application's page, with the store closed so none is read. */
async function refusedUnread(answer: Promise<Answer>): Promise<void> {
  expect(await answer).toMatchObject({
    status: 403,
    headers: { "content-type": "text/plain; charset=utf-8" },
    body: "Pedido recusado: não veio desta tela.",
  });
}

describe("accept-decide-only-from-own-page: a decision is taken only from the application's own page", () => {
  it("takes a decision addressed to either of its names with the Origin of that name, with or without Sec-Fetch-Site", async () => {
    for (const [name, fetchSite] of [
      ["127.0.0.1", "same-origin"],
      ["localhost", undefined],
    ] as const) {
      const { port, store } = await deciding();
      const own = `http://${name}:${port}`;

      expect(
        (
          await ask(`http://127.0.0.1:${port}/conferir/${codeOf(ids.gravel)}`, {
            method: "POST",
            host: `${name}:${port}`,
            headers: fromPage(own, { "sec-fetch-site": fetchSite }),
            body: [formOf()],
          })
        ).status,
      ).toBe(303);
      expect(store.read().proposals[0]?.state).toBe("confirmed");
    }
  });

  it.each(elsewhere)("refuses a decision with %s, reading and writing nothing", async (_what, headers) => {
    const { store, own } = await deciding();
    store.close();

    await refusedUnread(send(own, ids.gravel, { headers: headers(own) }));
  });

  it.each(otherChaves)("refuses a form with %s, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await deciding();
    store.close();

    await refusedUnread(send(own, ids.gravel, { fields }));
  });

  it("refuses a form with no chave, reading and writing nothing", async () => {
    const { store, own } = await deciding();
    store.close();

    await refusedUnread(send(own, ids.gravel, { body: ["versao=1&pedido=p&acao=confirmar"] }));
  });

  /** A correction of the gravel's item, `fields` instead. */
  const forgedCorrection = (fields: Readonly<Record<string, string>> = {}) => ({
    acao: "corrigir",
    obra: "outra",
    valor: "1,00",
    data: "",
    descricao: "x",
    ...fields,
  });

  it.each(elsewhere)("refuses a correction with %s, reading and writing nothing", async (_what, headers) => {
    const { store, own } = await deciding();
    store.close();

    await refusedUnread(send(own, ids.gravel, { headers: headers(own), fields: forgedCorrection() }));
  });

  it.each(otherChaves)("refuses a correction with %s, reading and writing nothing", async (_what, chave) => {
    const { store, own } = await deciding();
    store.close();

    await refusedUnread(send(own, ids.gravel, { fields: forgedCorrection(chave) }));
  });

  it("tells the browser to show none of its pages in a frame, so that no other page can lay itself over a button", async () => {
    const { own } = await deciding();

    for (const path of ["/conferir", `/conferir/${codeOf(ids.gravel)}`]) {
      expect(String((await ask(`${own}${path}`)).headers["content-security-policy"])).toMatch(
        /; frame-ancestors 'none'$/,
      );
    }
    expect(String((await send(own, ids.other)).headers["content-security-policy"])).toMatch(
      /; frame-ancestors 'none'$/,
    );
  });

  it("lets its pages send a referrer to itself only, so that the browser sends a form's Origin rather than null", async () => {
    const { own } = await deciding();

    for (const answer of [await ask(`${own}/conferir`), await send(own, ids.other), await ask(`${own}/estilo.css`)]) {
      expect(answer.headers["referrer-policy"]).toBe("same-origin");
    }
  });

  it("makes a secret of 32 random bytes as it starts when it is given none, another for each run", async () => {
    const secrets: (string | undefined)[] = [];
    for (const run of [1, 2]) {
      const store = openStore(":memory:");
      store.change(() => ({ ok: true, value: toDecide() }));
      const running = await serving(store, { now: () => new Date(clock) });
      const page = (await ask(`${running.url}conferir`)).body;
      secrets.push(fieldIn(page, "chave"));

      expect([run, fieldIn(page, "chave")]).toEqual([run, expect.stringMatching(/^[0-9a-f]{64}$/)]);
    }
    expect(secrets[0]).not.toBe(secrets[1]);
  });

  it("takes a decision with the secret it made, from its own page", async () => {
    const store = openStore(":memory:");
    store.change(() => ({ ok: true, value: toDecide() }));
    const running = await serving(store, { now: () => new Date(clock) });
    const own = running.url.slice(0, -1);
    const page = (await ask(`${own}/conferir`)).body;

    expect((await send(own, ids.gravel, { fields: { chave: String(fieldIn(page, "chave")) } })).status).toBe(303);
  });

  it("gives every page rendered a new random id for the decision its form sends", async () => {
    const { own } = await deciding();
    const pedidos = await Promise.all(
      [1, 2, 3].map(async () => fieldIn((await ask(`${own}/conferir`)).body, "pedido")),
    );

    expect(pedidos).toEqual([1, 2, 3].map(() => expect.stringMatching(/^[0-9a-f]{32}$/)));
    expect(new Set(pedidos).size).toBe(3);
  });

  it("writes the secret only in the hidden field of the form of its pages: never in an address, an answer or the records", async () => {
    const { store, own } = await deciding();
    const pages = ["/", "/conferir", `/conferir/${codeOf(ids.other)}`, "/documentos", "/nada", "/estilo.css"];
    const answers = await Promise.all(pages.map((path) => ask(`${own}${path}`)));

    // A conferir shows the gravel's item: its bar and the form that corrects it.
    expect(answers.map(({ body }) => body.split(secret).length - 1)).toEqual([0, 2, 0, 0, 0, 0]);
    expect(answers[1]?.body).toContain(`<input type="hidden" name="chave" value="${secret}">`);
    expect(answers[1]?.headers["cache-control"]).toBe("no-store");
    for (const answer of [
      await send(own, ids.gravel),
      await send(own, ids.sand, { fields: { chave: "x" } }),
      await send(own, ids.other),
      await send(own, ids.pair, { fields: { acao: "nada" } }),
    ]) {
      expect([answer.status, JSON.stringify(answer.headers).includes(secret), answer.body.includes(secret)]).toEqual([
        answer.status,
        false,
        false,
      ]);
    }
    expect(keptIn(store)).not.toContain(secret);
  });
});

describe("accept-decide-request-limits: a decision is a small form with the bar's fields", () => {
  it("stops reading a body as soon as it grows past 4096 bytes, leaving the rest unread", async () => {
    const stream = new PassThrough();
    const body = bodyOf(stream);
    stream.write(Buffer.alloc(4096, "a"));
    stream.write(Buffer.alloc(1, "a"));

    expect(await body).toBeUndefined();
    expect(stream.isPaused()).toBe(true);
    stream.write(Buffer.alloc(10, "a"));
    expect(stream.readableLength).toBe(10);
  });

  it("gives the body whole once it ends within 4096 bytes", async () => {
    const stream = new PassThrough();
    const body = bodyOf(stream);
    stream.write("acao=");
    stream.end("depois");

    expect(new TextDecoder().decode(await body)).toBe("acao=depois");
  });

  it("fails, rather than wait for ever, when the request is cut off before its end", async () => {
    const stream = new PassThrough();
    const body = bodyOf(stream);
    stream.write("acao=");
    stream.destroy(new Error("aborted"));

    await expect(body).rejects.toThrow("aborted");
  });

  it.each(notForms)("refuses a body of %s with 415, reading and writing nothing", async (_what, type) => {
    const { store, own } = await deciding();
    store.close();

    expect(await send(own, ids.gravel, { headers: { "content-type": type } })).toMatchObject({
      status: 415,
      body: "Este pedido precisa vir de um formulário.",
    });
  });

  it.each(tooLong)(
    "refuses a body over 4096 bytes sent %s with 413, reading and writing nothing",
    async (_what, parts) => {
      const { store, own } = await deciding();
      store.close();

      expect(
        await send(own, ids.gravel, { body: partsOf(`${formOf()}&mais=${"x".repeat(4096)}`, parts) }),
      ).toMatchObject({
        status: 413,
        body: "Pedido grande demais.",
      });
    },
  );

  it("takes a body of exactly 4096 bytes, sent in chunks", async () => {
    const { store, own } = await deciding();
    const form = `${formOf()}&mais=`;
    const whole = `${form}${"x".repeat(4096 - form.length)}`;

    expect(whole).toHaveLength(4096);
    expect((await send(own, ids.gravel, { body: [whole.slice(0, 2000), whole.slice(2000)] })).status).toBe(303);
    expect(store.read().proposals[0]?.state).toBe("confirmed");
  });

  it.each([
    ["an unknown button", { acao: "corregir" }],
    ["a correction without its fields", { acao: "corrigir" }],
    ["a correction missing its description", { acao: "corrigir", obra: "a", valor: "1", data: "" }],
    ["a version that is not plain digits", { versao: "1.0" }],
    ["an empty id of the request", { pedido: "" }],
    ["an id of the request of 101 characters", { pedido: "p".repeat(101) }],
  ])("refuses a form with %s with 400, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await deciding();
    store.close();

    expect(await send(own, ids.gravel, { fields })).toMatchObject({
      status: 400,
      headers: { "content-type": "text/plain; charset=utf-8" },
      body: "Pedido malformado.",
    });
  });
});

describe("accept-decide-nothing-else-writes: only a POST of a decision to a proposal's address, of a registration to an entry's, or of a payment to a document's, writes", () => {
  it.each([
    "/",
    "/conferir",
    `/conferir?feito=${codeOf(ids.gravel)}`,
    `/conferir%2F${codeOf(ids.gravel)}`,
    `/obras/${codeOf(ids.gravel)}`,
    "/documentos",
    "/dinheiro",
    "/pessoas",
    `/pessoas?feito=registrada`,
    `/pessoas%2F${codeOf(streetKeys.post)}`,
    `/documentos%2F${contents.gravel}`,
  ])("refuses a decision's form sent to %s with 405, writing nothing", async (path) => {
    const { store, own } = await deciding();
    const before = keptIn(store);

    expect(await ask(`${own}${path}`, { method: "POST", headers: fromPage(own), body: [formOf()] })).toMatchObject({
      status: 405,
      body: "Método não permitido.",
    });
    expect(keptIn(store)).toBe(before);
  });

  it("refuses a decision's form sent to a document's address with 400, a payment's form without its fields, writing nothing", async () => {
    const { store, own } = await deciding();
    const before = keptIn(store);

    expect(
      await ask(`${own}/documentos/${contents.gravel}`, { method: "POST", headers: fromPage(own), body: [formOf()] }),
    ).toMatchObject({ status: 400, body: "Pedido malformado." });
    expect(keptIn(store)).toBe(before);
  });

  it.each(["PUT", "PATCH", "DELETE", "OPTIONS"])(
    "refuses a decision's form sent to a proposal's address by %s with 405, writing nothing",
    async (method) => {
      const { store, own } = await deciding();
      const before = keptIn(store);

      expect(
        await ask(`${own}/conferir/${codeOf(ids.gravel)}`, {
          method,
          headers: fromPage(own),
          body: [formOf()],
        }),
      ).toMatchObject({ status: 405 });
      expect(keptIn(store)).toBe(before);
    },
  );

  it.each(["PUT", "PATCH", "DELETE", "OPTIONS"])(
    "refuses a registration's form sent to an entry's address by %s with 405, writing nothing",
    async (method) => {
      const { store, own } = await registering();
      const before = keptIn(store);

      expect(
        await ask(`${own}${entryAt(streetKeys.post)}`, {
          method,
          headers: fromPage(own),
          body: [registrationOf()],
        }),
      ).toMatchObject({ status: 405 });
      expect(keptIn(store)).toBe(before);
    },
  );

  it.each([
    ["/", 405],
    ["/pessoas", 405],
    [`/pessoas%2F${codeOf(streetKeys.post)}`, 405],
    [`/conferir/${codeOf(streetKeys.post)}`, 400],
    [`/documentos/${contents.gravel}`, 400],
  ])("refuses a registration's form sent to %s, with %i, writing nothing", async (path, status) => {
    const { store, own } = await registering();
    const before = keptIn(store);
    const answer = await ask(`${own}${path}`, { method: "POST", headers: fromPage(own), body: [registrationOf()] });

    expect(answer.status).toBe(status);
    expect(keptIn(store)).toBe(before);
  });

  it("writes nothing on a GET of an entry's address carrying a registration's form, its fields and its headers", async () => {
    const { store, own } = await registering();
    const before = keptIn(store);
    const answer = await ask(`${own}${entryAt(streetKeys.post)}?${registrationOf()}`, {
      headers: fromPage(own),
      body: [registrationOf()],
    });

    expect(answer.status).toBe(200);
    expect(keptIn(store)).toBe(before);
  });

  it("writes nothing on a GET of a proposal's address carrying a decision's form, its fields and its headers", async () => {
    const { store, own } = await deciding();
    const before = keptIn(store);
    const answer = await ask(`${own}/conferir/${codeOf(ids.gravel)}?${formOf()}`, {
      headers: fromPage(own),
      body: [formOf()],
    });

    expect(answer.status).toBe(200);
    expect(keptIn(store)).toBe(before);
  });

  it("changes nothing kept on a GET, whatever its path and query", async () => {
    const { store, own } = await deciding();
    const before = keptIn(store);
    const paths = fc.oneof(
      fc.constantFrom("/", "/conferir", ...Object.values(ids).map((id) => `/conferir/${codeOf(id)}`)),
      fc.webPath(),
    );
    const queries = fc.oneof(
      fc.constantFrom("", `?${formOf()}`, `?tipo=itens&feito=${codeOf(ids.gravel)}&acao=confirmar`),
      fc.webQueryParameters().map((query) => `?${query}`),
    );

    await fc.assert(
      fc.asyncProperty(paths, queries, async (path, query) => {
        await ask(`${own}${path.startsWith("/") ? path : `/${path}`}${query}`, { headers: fromPage(own) });

        expect(keptIn(store)).toBe(before);
      }),
      { numRuns: 60 },
    );
  });
});

// Registering a person from Pessoas over HTTP, on an invented street, the secret fixed and the clock at `clock`.

/** The application serving the invented street, the secret fixed and the clock at `clock`. */
async function registering() {
  const store = openStore(":memory:");
  store.change(() => ({ ok: true, value: street() }));
  const running = await serving(store, { secret, now: () => new Date(clock) });
  const port = new URL(running.url).port;
  return { store, running, port, own: `http://127.0.0.1:${port}` };
}

/** The form of an entry's page, `fields` instead of its own, as the browser writes it. */
const registrationOf = (fields: Readonly<Record<string, string>> = {}) =>
  new URLSearchParams({ pedido: "pedido-1", chave: secret, nome: "Posto da Avenida", ...fields }).toString();

/** A POST of the form of the entry whose key is `key`, with `fields`, `headers` or `body`, to the application at `own`. */
const register = (
  own: string,
  key: string,
  options: {
    readonly fields?: Readonly<Record<string, string>>;
    readonly headers?: Readonly<Record<string, string | undefined>>;
    readonly body?: readonly (string | Buffer)[];
  } = {},
) =>
  ask(`${own}${entryAt(key)}`, {
    method: "POST",
    headers: fromPage(own, options.headers),
    body: options.body ?? [registrationOf(options.fields)],
  });

/** The address of the page of the petrol station once it is registered, saying so. */
const postRegistered = `/pessoas/${codeOf(`p:${personIdOf(streetKeys.post)}`)}?feito=registrada`;

describe("accept-register-from-screen: a person is registered from an entry's page, written whole, once", () => {
  it("registers the entry with the form its page draws, by the owner at the server's clock, and shows the person's page saying so", async () => {
    const { store, own } = await registering();
    const page = (await ask(`${own}${entryAt(streetKeys.post)}`)).body;
    const fields = { pedido: String(fieldIn(page, "pedido")), chave: String(fieldIn(page, "chave")) };

    const answer = await register(own, streetKeys.post, { fields });
    const shown = mainOf((await ask(`${own}${String(answer.headers.location)}`)).body);

    expect(answer).toMatchObject({ status: 303, headers: { location: postRegistered } });
    expect(store.read().people.at(-1)).toEqual({
      id: personIdOf(streetKeys.post),
      name: "Posto da Avenida",
      identifiers: [{ kind: "name", value: "auto posto avenida" }],
    });
    expect(store.read().proposals.at(-1)?.decisions).toEqual([
      {
        id: fields.pedido,
        proposal: `registered:${fields.pedido}`,
        expectedVersion: 1,
        author: "owner",
        at: clock,
        action: "confirm",
      },
    ]);
    expect(shown).toContain(
      `<div class="done-line" role="status"><span>Registrada.</span> <a href="/conferir/` +
        `${codeOf(`registered:${fields.pedido}`)}">Ver a decisão</a></div>`,
    );
  });

  it("takes the same form sent twice, whatever its name the second time, as one registration", async () => {
    const { store, own } = await registering();
    await register(own, streetKeys.post);
    const once = keptIn(store);

    expect(await register(own, streetKeys.post, { fields: { nome: "Outro" } })).toMatchObject({
      status: 303,
      headers: { location: postRegistered },
    });
    expect(keptIn(store)).toBe(once);
  });

  it.each([
    ["an empty name", { nome: "" }, 422, "Escreva um nome com até 200 letras."],
    ["a name of 201 letters", { nome: "x".repeat(201) }, 422, "Escreva um nome com até 200 letras."],
  ])(
    "answers %s with 422 and the page holding the name as typed, saying under it why it cannot be taken, writing nothing",
    async (_what, fields, status, alert) => {
      const { store, own } = await registering();
      const before = keptIn(store);
      const answer = await register(own, streetKeys.post, { fields });

      expect(answer.status).toBe(status);
      expect(answer.headers["content-type"]).toBe("text/html; charset=utf-8");
      expect(answer.body).toContain(`<p class="field-error" id="nome-erro">${alert}</p>`);
      expect(answer.body).toContain(`name="nome" type="text" value="${fields.nome}"`);
      expect(answer.body).not.toContain('role="alert"');
      expect(keptIn(store)).toBe(before);
    },
  );

  it.each([
    ["an entry a question touches", streetKeys.stranger, 409],
    ["a person", streetKeys.fulana, 409],
    ["no entry", "nada", 404],
  ])("answers the form sent to %s with the page not found or 409, writing nothing", async (_what, key, status) => {
    const { store, own } = await registering();
    const before = keptIn(store);
    const answer = await register(own, key);

    expect(answer.status).toBe(status);
    expect(answer.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(keptIn(store)).toBe(before);
  });

  it("undoes the registration from its decision, the question waiting in A conferir saying why, the entry's page linking to it with no form and the same form sent again refused, and confirms it there", async () => {
    const { store, own } = await registering();
    const registered = mainOf((await ask(`${own}${(await register(own, streetKeys.post)).headers.location}`)).body);
    const decision = String(/<a href="(\/conferir\/[0-9a-f]{32})">Ver a decisão<\/a>/.exec(registered)?.[1]);
    const decided = (await ask(`${own}${decision}`)).body;
    const undo = { acao: "desfazer", versao: String(fieldIn(decided, "versao")), pedido: "desfazer-1", chave: secret };

    const undone = await ask(`${own}${decision}`, {
      method: "POST",
      headers: fromPage(own),
      body: [new URLSearchParams(undo).toString()],
    });
    const question = mainOf((await ask(`${own}${String(undone.headers.location)}`)).body);
    const entry = mainOf((await ask(`${own}${entryAt(streetKeys.post)}`)).body);

    expect(decided).toContain('<p class="decided-line">Já decidida: confirmada em 10/12/2026 às 14:05</p>');
    expect(undone.status).toBe(303);
    expect(store.read().people).toEqual(street().people);
    expect(question).toContain('id="pergunta">Registrar Posto da Avenida como uma pessoa?</h2>');
    expect(entry).toContain(`<a href="${decision}">Responder em A conferir</a>`);
    expect(entry).not.toContain("<form");
    expect(question).toContain("<p>Você registrou esta pessoa e depois desfez.");

    const before = keptIn(store);
    expect((await register(own, streetKeys.post)).status).toBe(409);
    expect(keptIn(store)).toBe(before);

    const confirm = { acao: "confirmar", versao: "3", pedido: "confirmar-1", chave: secret };
    await ask(`${own}${decision}`, {
      method: "POST",
      headers: fromPage(own),
      body: [new URLSearchParams(confirm).toString()],
    });
    expect(store.read().people.map(({ name }) => name)).toEqual(["Fulana Exemplo", "Posto da Avenida"]);
  });
});

describe("accept-register-only-from-own-page: a registration is refused as a decision is, from anywhere but the application's own page", () => {
  it("takes a registration addressed to either of its names with the Origin of that name, with or without Sec-Fetch-Site", async () => {
    for (const [name, fetchSite] of [
      ["127.0.0.1", "same-origin"],
      ["localhost", undefined],
    ] as const) {
      const { port, store } = await registering();
      const own = `http://${name}:${port}`;

      expect(
        (
          await ask(`http://127.0.0.1:${port}${entryAt(streetKeys.post)}`, {
            method: "POST",
            host: `${name}:${port}`,
            headers: fromPage(own, { "sec-fetch-site": fetchSite }),
            body: [registrationOf()],
          })
        ).status,
      ).toBe(303);
      expect(store.read().people).toHaveLength(2);
    }
  });

  it("writes once for the same form sent twice from its own page", async () => {
    const { store, own } = await registering();
    const first = await register(own, streetKeys.market);
    const once = keptIn(store);
    const again = await register(own, streetKeys.market);

    expect([first.status, again.status]).toEqual([303, 303]);
    expect(keptIn(store)).toBe(once);
    expect(store.read().proposals.filter(({ id }) => id.startsWith("registered:"))).toHaveLength(1);
  });

  it("refuses a registration addressed to another name, before reading anything", async () => {
    const { store, own, port } = await registering();
    store.close();

    expect(await register(own, streetKeys.post, { headers: { host: `example.com:${port}` } })).toMatchObject({
      status: 403,
      body: "Endereço não permitido.",
    });
  });

  it.each(elsewhere)("refuses a registration with %s, reading and writing nothing", async (_what, headers) => {
    const { store, own } = await registering();
    store.close();

    await refusedUnread(register(own, streetKeys.post, { headers: headers(own) }));
  });

  it.each(otherChaves)("refuses a registration with %s, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await registering();
    store.close();

    await refusedUnread(register(own, streetKeys.post, { fields }));
  });

  it("refuses a registration with no chave, reading and writing nothing", async () => {
    const { store, own } = await registering();
    store.close();

    await refusedUnread(register(own, streetKeys.post, { body: ["pedido=p&nome=Posto"] }));
  });

  it.each(notForms)(
    "refuses a registration's body of %s with 415, reading and writing nothing",
    async (_what, type) => {
      const { store, own } = await registering();
      store.close();

      expect(await register(own, streetKeys.post, { headers: { "content-type": type } })).toMatchObject({
        status: 415,
        body: "Este pedido precisa vir de um formulário.",
      });
    },
  );

  it.each(tooLong)(
    "refuses a registration's body over 4096 bytes sent %s with 413, reading and writing nothing",
    async (_what, parts) => {
      const { store, own } = await registering();
      store.close();

      expect(
        await register(own, streetKeys.post, { body: partsOf(`${registrationOf()}&mais=${"x".repeat(4096)}`, parts) }),
      ).toMatchObject({ status: 413, body: "Pedido grande demais." });
    },
  );

  it("takes a registration's body of exactly 4096 bytes, sent in chunks", async () => {
    const { store, own } = await registering();
    const form = `${registrationOf()}&mais=`;
    const whole = `${form}${"x".repeat(4096 - form.length)}`;

    expect(whole).toHaveLength(4096);
    expect((await register(own, streetKeys.post, { body: [whole.slice(0, 2000), whole.slice(2000)] })).status).toBe(
      303,
    );
    expect(store.read().people).toHaveLength(2);
  });

  it.each([
    ["an empty id of the request", { pedido: "" }],
    ["an id of the request of 101 characters", { pedido: "p".repeat(101) }],
  ])("refuses a registration with %s with 400, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await registering();
    store.close();

    expect(await register(own, streetKeys.post, { fields })).toMatchObject({
      status: 400,
      headers: { "content-type": "text/plain; charset=utf-8" },
      body: "Pedido malformado.",
    });
  });

  it("refuses a registration with no name with 400, reading and writing nothing", async () => {
    const { store, own } = await registering();
    store.close();

    expect(await register(own, streetKeys.post, { body: [`pedido=p&chave=${secret}`] })).toMatchObject({
      status: 400,
      body: "Pedido malformado.",
    });
  });

  it("writes the secret only in the hidden field of the form of an entry's page, never in an answer to a registration but the page of a name refused, which carries the form again, or in the records", async () => {
    const { store, own } = await registering();
    const page = (await ask(`${own}${entryAt(streetKeys.post)}`)).body;
    const pedidos = await Promise.all(
      [1, 2, 3].map(async () => fieldIn((await ask(`${own}${entryAt(streetKeys.post)}`)).body, "pedido")),
    );

    expect(page.split(secret).length - 1).toBe(2);
    expect(page.split(`<input type="hidden" name="chave" value="${secret}">`).length - 1).toBe(2);
    expect(new Set(pedidos).size).toBe(3);
    expect(pedidos).toEqual([1, 2, 3].map(() => expect.stringMatching(/^[0-9a-f]{32}$/)));
    for (const [answer, status, carried] of [
      [await register(own, streetKeys.post), 303, false],
      [await register(own, streetKeys.market, { fields: { pedido: "pedido-2", nome: "" } }), 422, true],
      [await register(own, streetKeys.stranger, { fields: { pedido: "pedido-3" } }), 409, false],
      [await register(own, streetKeys.market, { fields: { pedido: "pedido-4", chave: "x" } }), 403, false],
    ] as const) {
      expect([answer.status, JSON.stringify(answer.headers).includes(secret), answer.body.includes(secret)]).toEqual([
        status,
        false,
        carried,
      ]);
    }
    expect(keptIn(store)).not.toContain(secret);
  });
});

// Saying, over HTTP, that the petrol station of the invented street is the business's own, the secret fixed and the
// clock at `clock`.

/** A POST of the line `Sou eu` of the entry whose key is `key`, with `options` as `register` takes. */
const sayMine = (own: string, key: string, options: Parameters<typeof register>[2] = {}) =>
  register(own, key, { ...options, fields: { acao: "sou-eu", ...options.fields } });

describe("accept-this-is-me-entry: an entry is said to be the business's own from its page, written whole, once", () => {
  it("records the business's own record with the form the page draws, and shows Pessoas saying so", async () => {
    const { store, own } = await registering();
    const page = (await ask(`${own}${entryAt(streetKeys.post)}`)).body;
    const fields = { pedido: String(fieldIn(page, "pedido")), chave: String(fieldIn(page, "chave")) };
    const answer = await sayMine(own, streetKeys.post, { fields });

    expect([answer.status, answer.headers.location]).toEqual([303, "/pessoas?feito=sou-eu"]);
    expect(store.read().people.at(-1)).toEqual({
      id: "own-side",
      name: "Auto Posto Avenida",
      identifiers: [{ kind: "name", value: "auto posto avenida" }],
    });
    expect(store.read().proposals.at(-1)).toMatchObject({
      id: `mine:${fields.pedido}`,
      state: "confirmed",
      decisions: [{ id: fields.pedido, author: "owner", at: clock, action: "confirm" }],
    });
    expect((await ask(`${own}/pessoas?feito=sou-eu`)).body).toContain("<span>Anotado: é você.</span>");
  });

  it("writes once for the same form sent twice from its own page", async () => {
    const { store, own } = await registering();
    const first = await sayMine(own, streetKeys.post);
    const once = keptIn(store);
    const again = await sayMine(own, streetKeys.post);

    expect([first.status, again.status]).toEqual([303, 303]);
    expect(keptIn(store)).toBe(once);
  });

  it.each(elsewhere)("refuses it with %s, reading and writing nothing", async (_what, headers) => {
    const { store, own } = await registering();
    store.close();

    await refusedUnread(sayMine(own, streetKeys.post, { headers: headers(own) }));
  });

  it.each(otherChaves)("refuses it with %s, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await registering();
    store.close();

    await refusedUnread(sayMine(own, streetKeys.post, { fields }));
  });

  it.each(notForms)("refuses its body of %s with 415, reading and writing nothing", async (_what, type) => {
    const { store, own } = await registering();
    store.close();

    expect(await sayMine(own, streetKeys.post, { headers: { "content-type": type } })).toMatchObject({ status: 415 });
  });

  it.each(tooLong)(
    "refuses its body over 4096 bytes sent %s with 413, reading and writing nothing",
    async (_what, parts) => {
      const { store, own } = await registering();
      store.close();

      expect(
        await sayMine(own, streetKeys.post, {
          body: partsOf(`${registrationOf({ acao: "sou-eu" })}&mais=${"x".repeat(4096)}`, parts),
        }),
      ).toMatchObject({ status: 413, body: "Pedido grande demais." });
    },
  );
});

// Renaming Fulana, recorded on the invented street, from her page over HTTP, the secret fixed and the clock at `clock`.

/** A POST of the form under `Mudar o nome` of Fulana's page, `nome` the name typed, with `options` as `register` takes. */
const renameFulana = (own: string, nome: string, options: Parameters<typeof register>[2] = {}) =>
  register(own, streetKeys.fulana, {
    ...options,
    fields: { acao: "renomear", nome, ...options.fields },
  });

describe("accept-rename-person: a person is renamed from their page, written whole, once", () => {
  it("renames her with the form her page draws, by the owner at the server's clock, and shows her page, at the same address, saying so", async () => {
    const { store, own } = await registering();
    const page = (await ask(`${own}${entryAt(streetKeys.fulana)}`)).body;
    const fields = { pedido: String(fieldIn(page, "pedido")), chave: String(fieldIn(page, "chave")) };

    const answer = await renameFulana(own, " Fulana  de Tal ", { fields });
    const shown = mainOf((await ask(`${own}${String(answer.headers.location)}`)).body);

    expect(page).toContain('<button class="btn primary" name="acao" value="renomear">Salvar o nome</button>');
    expect(answer).toMatchObject({ status: 303, headers: { location: `${entryAt(streetKeys.fulana)}?feito=nome` } });
    expect(store.read().people).toEqual([{ ...fulana, name: "Fulana de Tal" }]);
    expect(store.read().proposals.at(-1)?.decisions).toEqual([
      {
        id: fields.pedido,
        proposal: `renamed:${fields.pedido}`,
        expectedVersion: 1,
        author: "owner",
        at: clock,
        action: "confirm",
      },
    ]);
    expect(shown).toContain("<span>Nome mudado.</span>");
    expect(shown).toContain("<h1>Fulana de Tal</h1>");
  });

  it("takes the same form sent twice as one rename, and her own name as none, writing nothing", async () => {
    const { store, own } = await registering();
    const before = keptIn(store);

    expect(await renameFulana(own, "Fulana Exemplo")).toMatchObject({
      status: 303,
      headers: { location: entryAt(streetKeys.fulana) },
    });
    expect(keptIn(store)).toBe(before);
    await renameFulana(own, "Fulana de Tal");
    const once = keptIn(store);
    expect((await renameFulana(own, "Fulana de Tal")).status).toBe(303);
    expect(keptIn(store)).toBe(once);
  });

  it("answers a name that cannot be taken with 422 and her page holding it, the disclosure open, writing nothing", async () => {
    const { store, own } = await registering();
    const before = keptIn(store);
    const answer = await renameFulana(own, "   ");

    expect(answer.status).toBe(422);
    expect(answer.body).toContain('<details class="disclosure rename" open>');
    expect(answer.body).toContain('<p class="field-error" id="nome-erro">Escreva um nome com até 200 letras.</p>');
    expect(answer.body).toContain(`<input type="hidden" name="chave" value="${secret}">`);
    expect(keptIn(store)).toBe(before);
  });
});

describe("accept-rename-refused: a rename is refused as a registration is, from anywhere but the application's own page", () => {
  it.each(elsewhere)("refuses a rename with %s, reading and writing nothing", async (_what, headers) => {
    const { store, own } = await registering();
    store.close();

    await refusedUnread(renameFulana(own, "Fulana de Tal", { headers: headers(own) }));
  });

  it.each(otherChaves)("refuses a rename with %s, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await registering();
    store.close();

    await refusedUnread(renameFulana(own, "Fulana de Tal", { fields }));
  });

  it.each(notForms)("refuses a rename's body of %s with 415, reading and writing nothing", async (_what, type) => {
    const { store, own } = await registering();
    store.close();

    expect(await renameFulana(own, "Fulana de Tal", { headers: { "content-type": type } })).toMatchObject({
      status: 415,
    });
  });

  it.each(tooLong)(
    "refuses a rename's body over 4096 bytes sent %s with 413, reading and writing nothing",
    async (_what, parts) => {
      const { store, own } = await registering();
      store.close();
      const body = `${registrationOf({ acao: "renomear" })}&mais=${"x".repeat(4096)}`;

      expect(await renameFulana(own, "Fulana de Tal", { body: partsOf(body, parts) })).toMatchObject({ status: 413 });
    },
  );

  it("refuses a rename's form with an acao of its own with 400, reading and writing nothing", async () => {
    const { store, own } = await registering();
    store.close();

    expect(await register(own, streetKeys.fulana, { fields: { acao: "mudar" } })).toMatchObject({
      status: 400,
      body: "Pedido malformado.",
    });
  });
});

// Saying what was agreed with Fulana, recorded on the invented street, from her page over HTTP, the secret fixed and the
// clock at `clock`.

/** A POST of the form under `Novo combinado` of Fulana's page, with `fields`, and `options` as `register` takes. */
const agreeWithFulana = (
  own: string,
  fields: Readonly<Record<string, string>>,
  options: Parameters<typeof register>[2] = {},
) =>
  register(own, streetKeys.fulana, {
    ...options,
    fields: { acao: "combinar", quem: "pessoa", valor: "5.000,00", obra: "cozinha", ...fields, ...options.fields },
  });

it("accept-cash-shown: posts cash from a person once, with no bank evidence", async () => {
  const { store, own } = await registering();
  const person = entryAt(streetKeys.fulana);
  const page = (await ask(own + person)).body;
  const fields = {
    pedido: String(fieldIn(page, "pedido")),
    chave: String(fieldIn(page, "chave")),
    acao: "dinheiro",
    data: "2026-01-09",
    combinado: "",
  };
  expect(page).toContain("Registrar pagamento em dinheiro");
  for (let attempt = 0; attempt < 2; attempt++) {
    const answer = await agreeWithFulana(own, fields);
    expect(answer).toMatchObject({ status: 303, headers: { location: person + "?feito=dinheiro" } });
  }
  expect(store.read().ledger.payments).toEqual([
    {
      id: "cash-payment:" + fields.pedido,
      payer: fulana.id,
      receiver: "own-side",
      amount: reais(5000),
      job: "cozinha",
      origin: "statement",
      statedDay: fields.data,
      documents: [],
    },
  ]);
  expect(store.read().ledger.bankEvidence).toEqual([]);
  expect(store.read().proposals.at(-1)?.decisions).toEqual([
    {
      id: fields.pedido,
      proposal: "cash:" + fields.pedido,
      expectedVersion: 1,
      author: "owner",
      at: clock,
      action: "confirm",
    },
  ]);
  expect((await ask(own + person + "?feito=dinheiro")).body).toContain("Pagamento em dinheiro registrado.");
});

describe("accept-agree-from-screen: what was agreed is recorded from the person's page, written whole, once", () => {
  it("records it with the form her page draws, by the owner at the server's clock, and shows her page saying so", async () => {
    const { store, own } = await registering();
    const page = (await ask(`${own}${entryAt(streetKeys.fulana)}`)).body;
    const fields = { pedido: String(fieldIn(page, "pedido")), chave: String(fieldIn(page, "chave")) };

    const answer = await agreeWithFulana(own, fields);
    const shown = mainOf((await ask(`${own}${String(answer.headers.location)}`)).body);

    expect(page).toContain('<button class="btn primary" name="acao" value="combinar">Registrar o combinado</button>');
    expect(answer).toMatchObject({
      status: 303,
      headers: { location: `${entryAt(streetKeys.fulana)}?feito=combinado` },
    });
    expect(store.read().ledger.obligations).toEqual([
      {
        id: `agreement:${fields.pedido}`,
        debtor: fulana.id,
        creditor: "own-side",
        amount: reais(5000),
        job: "cozinha",
        purpose: { kind: "contract" },
      },
    ]);
    expect(store.read().proposals.at(-1)?.decisions).toEqual([
      {
        id: fields.pedido,
        proposal: `agreed:${fields.pedido}`,
        expectedVersion: 1,
        author: "owner",
        at: clock,
        action: "confirm",
      },
    ]);
    expect(shown).toContain("<span>Combinado registrado.</span>");
    expect(shown).toContain('<span class="tag due">A receber</span>');
  });

  it("takes the same form sent twice as one agreement, writing once", async () => {
    const { store, own } = await registering();
    await agreeWithFulana(own, {});
    const once = keptIn(store);

    expect((await agreeWithFulana(own, {})).status).toBe(303);
    expect(keptIn(store)).toBe(once);
  });

  it("answers values that cannot be taken with 422 and her page holding them, the disclosure open, writing nothing", async () => {
    const { store, own } = await registering();
    const before = keptIn(store);
    const answer = await agreeWithFulana(own, { valor: "quatro" });

    expect(answer.status).toBe(422);
    expect(answer.body).toContain('<details class="disclosure agree" open>');
    expect(answer.body).toContain('<p class="field-error" id="valor-erro">Escreva o valor como 1.234,56.</p>');
    expect(answer.body).toContain(`<input type="hidden" name="chave" value="${secret}">`);
    expect(keptIn(store)).toBe(before);
  });
});

describe("accept-agree-refused: an agreement is refused as a registration is, from anywhere but the application's own page", () => {
  it.each(elsewhere)("refuses an agreement with %s, reading and writing nothing", async (_what, headers) => {
    const { store, own } = await registering();
    store.close();

    await refusedUnread(agreeWithFulana(own, {}, { headers: headers(own) }));
  });

  it.each(otherChaves)("refuses an agreement with %s, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await registering();
    store.close();

    await refusedUnread(agreeWithFulana(own, {}, { fields }));
  });

  it("refuses an agreement's form whose quem is neither choice with 400, reading and writing nothing", async () => {
    const { store, own } = await registering();
    store.close();

    expect(await agreeWithFulana(own, { quem: "ambos" })).toMatchObject({ status: 400, body: "Pedido malformado." });
  });
});

// Saying, from Fulana's page over HTTP, that the R$ 2.000,00 she says she paid is of what she agreed to pay for the
// kitchen, the secret fixed and the clock at `clock`.

/** The street, Fulana owing the business R$ 5.000,00 for the kitchen, and a payment of R$ 2.000,00 from her, of no job. */
async function settling() {
  const store = openStore(":memory:");
  const ledger = ledgerOf(
    [paidBy("sinal", 2000, { payer: fulana.id, receiver: "own-side", job: undefined, origin: "statement" })],
    [owed("agreement:x", 5000, { debtor: fulana.id, creditor: "own-side", job: "cozinha" })],
  );
  store.change(() => ({ ok: true, value: { ...street(), ledger } }));
  const running = await serving(store, { secret, now: () => new Date(clock) });
  const own = `http://127.0.0.1:${new URL(running.url).port}`;
  const page = (await ask(`${own}${entryAt(streetKeys.fulana)}`)).body;
  const fields = {
    pedido: String(fieldIn(page, "pedido")),
    chave: String(fieldIn(page, "chave")),
    acao: "quitar",
    combinado: String(fieldIn(page, "combinado")),
    pagamento: String(fieldIn(page, "pagamento")),
  };
  return { store, own, page, fields };
}

/** A POST of the button `É deste combinado` of Fulana's page, with `fields`, and `options` as `register` takes. */
const settleWithFulana = (
  own: string,
  fields: Readonly<Record<string, string>>,
  options: Parameters<typeof register>[2] = {},
) => register(own, streetKeys.fulana, { ...options, fields: { ...fields, ...options.fields } });

describe("accept-settle-from-screen: a payment is said of an agreement from the person's page, written whole, once", () => {
  it("puts it towards the agreement with the form her page draws, by the owner at the server's clock, and shows her page saying so", async () => {
    const { store, own, page, fields } = await settling();

    const answer = await settleWithFulana(own, fields);
    const shown = mainOf((await ask(`${own}${String(answer.headers.location)}`)).body);

    expect(page).toContain("1 pagamento pode ser deste combinado</summary>");
    expect([fields.combinado, fields.pagamento]).toEqual([codeOf("agreement:x"), codeOf("sinal")]);
    expect(answer).toMatchObject({ status: 303, headers: { location: `${entryAt(streetKeys.fulana)}?feito=ligado` } });
    expect(store.read().ledger.allocations).toEqual([
      { id: `settlement:${fields.pedido}`, payment: "sinal", obligation: "agreement:x", amount: reais(2000) },
    ]);
    expect(store.read().ledger.payments[0]?.job).toBe("cozinha");
    expect(store.read().proposals.at(-1)?.decisions).toEqual([
      {
        id: fields.pedido,
        proposal: `settled:${fields.pedido}`,
        expectedVersion: 1,
        author: "owner",
        at: clock,
        action: "confirm",
      },
    ]);
    expect(shown).toContain("<span>Pagamento ligado ao combinado.</span>");
    expect(shown).toContain("Recebido R$\u00a02.000,00 · falta R$\u00a03.000,00");
  });

  it("takes the same form sent twice as one decision, writing once", async () => {
    const { store, own, fields } = await settling();
    await settleWithFulana(own, fields);
    const once = keptIn(store);

    expect((await settleWithFulana(own, fields)).status).toBe(303);
    expect(keptIn(store)).toBe(once);
  });

  it("answers a form sent once the payment is put towards the agreement under another request with 409, writing nothing", async () => {
    const { store, own, fields } = await settling();
    await settleWithFulana(own, fields);
    const once = keptIn(store);
    const answer = await settleWithFulana(own, { ...fields, pedido: "outro-pedido" });

    expect(answer.status).toBe(409);
    expect(answer.body).toContain("Isto mudou enquanto você olhava. Confira de novo.");
    expect(keptIn(store)).toBe(once);
  });
});

describe("accept-settle-from-screen: a payment said of an agreement is refused as a registration is, from anywhere but the application's own page", () => {
  it.each(elsewhere)("refuses it with %s, reading and writing nothing", async (_what, headers) => {
    const { store, own, fields } = await settling();
    store.close();

    await refusedUnread(settleWithFulana(own, fields, { headers: headers(own) }));
  });

  it.each(otherChaves)("refuses it with %s, reading and writing nothing", async (_what, chave) => {
    const { store, own, fields } = await settling();
    store.close();

    await refusedUnread(settleWithFulana(own, fields, { fields: chave }));
  });

  it("refuses its form with no pagamento with 400, reading and writing nothing", async () => {
    const { store, own, fields } = await settling();
    const before = keptIn(store);
    const { pagamento: _, ...rest } = fields;

    expect(await register(own, streetKeys.fulana, { fields: rest })).toMatchObject({ status: 400 });
    expect(keptIn(store)).toBe(before);
  });
});

// Paying the invented depot's receipt from its page over HTTP, the secret fixed and the clock at `clock`.

/** The application serving the invented street beside a bank near the receipt, the secret fixed and the clock at `clock`. */
async function payingServer() {
  const store = openStore(":memory:");
  store.change(() => ({ ok: true, value: payable() }));
  const running = await serving(store, { secret, now: () => new Date(clock) });
  const port = new URL(running.url).port;
  return { store, running, port, own: `http://127.0.0.1:${port}` };
}

/** The form under the PIX to the depot on the receipt's page, `fields` instead of its own, as the browser writes it. */
const paymentOf = (fields: Readonly<Record<string, string>> = {}) =>
  new URLSearchParams({ pedido: "pedido-1", chave: secret, movimento: movementOf("pix-depot"), ...fields }).toString();

/** A POST of the receipt's form, with `fields`, `headers` or `body`, to the application at `own`. */
const payReceipt = (
  own: string,
  options: {
    readonly fields?: Readonly<Record<string, string>>;
    readonly headers?: Readonly<Record<string, string | undefined>>;
    readonly body?: readonly (string | Buffer)[];
    readonly path?: string;
  } = {},
) =>
  ask(`${own}${options.path ?? receiptAt}`, {
    method: "POST",
    headers: fromPage(own, options.headers),
    body: options.body ?? [paymentOf(options.fields)],
  });

const receiptPaid = `${receiptAt}?feito=pago#no-banco`;

describe("accept-pay-from-screen: a document is paid from its page, written whole, once", () => {
  it("pays the receipt with the form its page draws under a movement, by the owner at the server's clock, and shows its page saying so", async () => {
    const { store, own } = await payingServer();
    const page = (await ask(`${own}${receiptAt}`)).body;
    const fields = { pedido: String(fieldIn(page, "pedido")), chave: String(fieldIn(page, "chave")) };

    const answer = await payReceipt(own, { fields });
    const shown = mainOf((await ask(`${own}${receiptAt}?feito=pago`)).body);

    expect(answer).toMatchObject({ status: 303, headers: { location: receiptPaid } });
    expect(store.read().ledger.payments.map(({ id }) => id)).toEqual(['bank-payment:["saldo","pix-depot"]']);
    expect(store.read().proposals.at(-1)?.decisions).toEqual([
      {
        id: fields.pedido,
        proposal: `paid:${fields.pedido}`,
        expectedVersion: 1,
        author: "owner",
        at: clock,
        action: "confirm",
      },
    ]);
    expect(shown).toContain('<div class="done-line" role="status"><span>Pagamento registrado.</span></div>');
  });

  it("takes the same form sent twice, whatever its movement the second time, as one payment", async () => {
    const { store, own } = await payingServer();
    await payReceipt(own);
    const once = keptIn(store);

    expect(await payReceipt(own, { fields: { movimento: movementOf("unnamed") } })).toMatchObject({
      status: 303,
      headers: { location: receiptPaid },
    });
    expect(keptIn(store)).toBe(once);
  });

  it.each([
    ["a movement no candidate's", false, { movimento: movementOf("far") }, receiptAt, 409],
    ["another request once the receipt is paid", true, { pedido: "pedido-2" }, receiptAt, 409],
    ["a document not kept", false, {}, `/documentos/${"f".repeat(64)}`, 404],
  ])(
    "answers the form with %s with the page not found or 409, writing nothing",
    async (_what, paidFirst, fields, path, status) => {
      const { store, own } = await payingServer();
      if (paidFirst) {
        await payReceipt(own);
      }
      const before = keptIn(store);
      const answer = await payReceipt(own, { fields, path });

      expect(answer.status).toBe(status);
      expect(answer.headers["content-type"]).toBe("text/html; charset=utf-8");
      expect(keptIn(store)).toBe(before);
    },
  );

  it.each(["PUT", "PATCH", "DELETE", "OPTIONS"])(
    "refuses a payment's form sent to a document's address by %s with 405, writing nothing",
    async (method) => {
      const { store, own } = await payingServer();
      const before = keptIn(store);

      expect(await ask(`${own}${receiptAt}`, { method, headers: fromPage(own), body: [paymentOf()] })).toMatchObject({
        status: 405,
      });
      expect(keptIn(store)).toBe(before);
    },
  );

  it("writes nothing on a GET of a document's address carrying a payment's form, its fields and its headers", async () => {
    const { store, own } = await payingServer();
    const before = keptIn(store);
    const answer = await ask(`${own}${receiptAt}?${paymentOf()}`, { headers: fromPage(own), body: [paymentOf()] });

    expect(answer.status).toBe(200);
    expect(keptIn(store)).toBe(before);
  });
});

describe("accept-pay-only-from-own-page: a payment is refused as a decision is, from anywhere but the application's own page", () => {
  it("takes a payment addressed to either of its names with the Origin of that name, with or without Sec-Fetch-Site", async () => {
    for (const [name, fetchSite] of [
      ["127.0.0.1", "same-origin"],
      ["localhost", undefined],
    ] as const) {
      const { port, store } = await payingServer();
      const own = `http://${name}:${port}`;

      expect(
        (
          await ask(`http://127.0.0.1:${port}${receiptAt}`, {
            method: "POST",
            host: `${name}:${port}`,
            headers: fromPage(own, { "sec-fetch-site": fetchSite }),
            body: [paymentOf()],
          })
        ).status,
      ).toBe(303);
      expect(store.read().ledger.payments).toHaveLength(1);
    }
  });

  it("refuses a payment addressed to another name, before reading anything", async () => {
    const { store, own, port } = await payingServer();
    store.close();

    expect(await payReceipt(own, { headers: { host: `example.com:${port}` } })).toMatchObject({
      status: 403,
      body: "Endereço não permitido.",
    });
  });

  it.each(elsewhere)("refuses a payment with %s, reading and writing nothing", async (_what, headers) => {
    const { store, own } = await payingServer();
    store.close();

    await refusedUnread(payReceipt(own, { headers: headers(own) }));
  });

  it.each(otherChaves)("refuses a payment with %s, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await payingServer();
    store.close();

    await refusedUnread(payReceipt(own, { fields }));
  });

  it("refuses a payment with no chave, reading and writing nothing", async () => {
    const { store, own } = await payingServer();
    store.close();

    await refusedUnread(payReceipt(own, { body: [`pedido=p&movimento=${movementOf("pix-depot")}`] }));
  });

  it.each(notForms)("refuses a payment's body of %s with 415, reading and writing nothing", async (_what, type) => {
    const { store, own } = await payingServer();
    store.close();

    expect(await payReceipt(own, { headers: { "content-type": type } })).toMatchObject({
      status: 415,
      body: "Este pedido precisa vir de um formulário.",
    });
  });

  it.each(tooLong)(
    "refuses a payment's body over 4096 bytes sent %s with 413, reading and writing nothing",
    async (_what, parts) => {
      const { store, own } = await payingServer();
      store.close();

      expect(await payReceipt(own, { body: partsOf(`${paymentOf()}&mais=${"x".repeat(4096)}`, parts) })).toMatchObject({
        status: 413,
        body: "Pedido grande demais.",
      });
    },
  );

  it("takes a payment's body of exactly 4096 bytes, sent in chunks", async () => {
    const { store, own } = await payingServer();
    const form = `${paymentOf()}&mais=`;
    const whole = `${form}${"x".repeat(4096 - form.length)}`;

    expect(whole).toHaveLength(4096);
    expect((await payReceipt(own, { body: [whole.slice(0, 2000), whole.slice(2000)] })).status).toBe(303);
    expect(store.read().ledger.payments).toHaveLength(1);
  });

  it.each([
    ["an empty id of the request", { pedido: "" }],
    ["an id of the request of 101 characters", { pedido: "p".repeat(101) }],
  ])("refuses a payment with %s with 400, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await payingServer();
    store.close();

    expect(await payReceipt(own, { fields })).toMatchObject({
      status: 400,
      headers: { "content-type": "text/plain; charset=utf-8" },
      body: "Pedido malformado.",
    });
  });

  it("refuses a payment with no movimento with 400, reading and writing nothing", async () => {
    const { store, own } = await payingServer();
    store.close();

    expect(await payReceipt(own, { body: [`pedido=p&chave=${secret}`] })).toMatchObject({
      status: 400,
      body: "Pedido malformado.",
    });
  });

  it("writes the secret only in the hidden fields of the forms of a document's page, never in an answer to a payment but a page refused, which carries the forms again, or in the records", async () => {
    const { store, own } = await payingServer();
    const page = (await ask(`${own}${receiptAt}`)).body;

    expect(page.split(secret).length - 1).toBe(3);
    expect(page.split(`<input type="hidden" name="chave" value="${secret}">`).length - 1).toBe(3);
    for (const [answer, status, carried] of [
      [await payReceipt(own), 303, false],
      [await payReceipt(own, { fields: { pedido: "pedido-2", movimento: "x" } }), 409, false],
      [await payReceipt(own, { fields: { pedido: "pedido-3", chave: "x" } }), 403, false],
    ] as const) {
      expect([answer.status, JSON.stringify(answer.headers).includes(secret), answer.body.includes(secret)]).toEqual([
        status,
        false,
        carried,
      ]);
    }
    expect(keptIn(store)).not.toContain(secret);
  });
});

// Answering, from A conferir over HTTP, whether the PIX to the depot paid its receipt: a pair, the secret fixed and the
// clock at `clock`.

/** The address of the pair of the receipt and the PIX to the depot, and where its answer goes back to. */
const pairAt = `/conferir/par/${codeOf(JSON.stringify([contents.gravel, "saldo", "pix-depot"]))}`;

/** The application serving the invented street beside a bank with only the PIX to the depot near the receipt: a pair. */
async function pairingServer() {
  const store = openStore(":memory:");
  store.change(() => ({ ok: true, value: payable([near("pix-depot", 15, { counterparty: "DEPOSITO EXEMPLO" })]) }));
  const running = await serving(store, { secret, now: () => new Date(clock) });
  return { store, own: `http://127.0.0.1:${new URL(running.url).port}` };
}

/** The pair's form, by its button `acao`, `fields` instead of its own, as the browser writes it. */
const pairFormOf = (acao: string, fields: Readonly<Record<string, string>> = {}) =>
  paymentOf({ volta: "conferir", acao, ...fields });

/** A POST of the pair's form, by `acao`, with `fields`, `headers` or `body`, to the application at `own`. */
const answerPair = (
  own: string,
  acao: string,
  options: {
    readonly fields?: Readonly<Record<string, string>>;
    readonly headers?: Readonly<Record<string, string | undefined>>;
    readonly body?: readonly (string | Buffer)[];
  } = {},
) =>
  ask(`${own}${receiptAt}`, {
    method: "POST",
    headers: fromPage(own, options.headers),
    body: options.body ?? [pairFormOf(acao, options.fields)],
  });

describe("accept-pair-answered: a pair is answered from its pane, written whole, once", () => {
  it.each([
    ["confirmar", "confirmed", "Pagamento registrado.", 1],
    ["recusar", "rejected", "Anotado: não é o pagamento.", 0],
  ])(
    "takes the pane's %s as the owner's answer at the server's clock, and goes back to Pagamentos saying it",
    async (acao, state, words, payments) => {
      const { store, own } = await pairingServer();
      const page = (await ask(`${own}${pairAt}?tipo=pagamentos`)).body;
      const fields = { pedido: String(fieldIn(page, "pedido")), chave: String(fieldIn(page, "chave")) };
      const back = `/conferir?tipo=pagamentos&feito=${codeOf(`paid:${fields.pedido}`)}`;

      const answer = await answerPair(own, acao, { fields });

      expect(fieldIn(page, "volta")).toBe("conferir");
      expect(answer).toMatchObject({ status: 303, headers: { location: back } });
      expect(store.read().ledger.payments).toHaveLength(payments);
      expect(store.read().proposals.at(-1)).toMatchObject({
        id: `paid:${fields.pedido}`,
        state,
        decisions: [{ id: fields.pedido, author: "owner", at: clock }],
      });
      expect(mainOf((await ask(`${own}${back}`)).body)).toContain(
        `<div class="done-line" role="status"><span>${words}</span>`,
      );
      expect((await ask(`${own}${pairAt}`)).status).toBe(404);
    },
  );

  it("takes the same form sent twice, yes or no, as one answer", async () => {
    for (const acao of ["confirmar", "recusar"]) {
      const { store, own } = await pairingServer();
      const first = await answerPair(own, acao);
      const once = keptIn(store);

      expect(first.status).toBe(303);
      expect(await answerPair(own, acao)).toMatchObject({
        status: 303,
        headers: { location: String(first.headers.location) },
      });
      expect(keptIn(store)).toBe(once);
    }
  });

  it("answers a pair that is no pair any more with 409 and A conferir saying it changed, writing nothing", async () => {
    const { store, own } = await pairingServer();
    await answerPair(own, "recusar");
    const before = keptIn(store);
    const answer = await answerPair(own, "confirmar", { fields: { pedido: "pedido-2" } });

    expect(answer.status).toBe(409);
    expect(answer.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(answer.body).toContain(
      '<p class="alert" role="alert">Isto mudou enquanto você olhava. Confira de novo.</p>',
    );
    expect(keptIn(store)).toBe(before);
  });

  it("refuses a pair's form sent to the pair's address, writing nothing", async () => {
    const { store, own } = await pairingServer();
    const before = keptIn(store);
    const answer = await ask(`${own}${pairAt}`, {
      method: "POST",
      headers: fromPage(own),
      body: [pairFormOf("confirmar")],
    });

    expect(answer.status).toBe(400);
    expect(keptIn(store)).toBe(before);
  });
});

describe("accept-pay-only-from-own-page: a pair's answer is refused as a payment is, from anywhere but the application's own page", () => {
  it.each(elsewhere)("refuses a pair's answer with %s, reading and writing nothing", async (_what, headers) => {
    const { store, own } = await pairingServer();
    store.close();

    await refusedUnread(answerPair(own, "recusar", { headers: headers(own) }));
  });

  it.each(otherChaves)("refuses a pair's answer with %s, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await pairingServer();
    store.close();

    await refusedUnread(answerPair(own, "recusar", { fields }));
  });

  it.each(notForms)("refuses a pair's answer of %s with 415, reading and writing nothing", async (_what, type) => {
    const { store, own } = await pairingServer();
    store.close();

    expect(await answerPair(own, "recusar", { headers: { "content-type": type } })).toMatchObject({ status: 415 });
  });

  it.each(tooLong)(
    "refuses a pair's answer over 4096 bytes sent %s with 413, reading and writing nothing",
    async (_what, parts) => {
      const { store, own } = await pairingServer();
      store.close();

      expect(
        await answerPair(own, "recusar", { body: partsOf(`${pairFormOf("recusar")}&mais=${"x".repeat(4096)}`, parts) }),
      ).toMatchObject({ status: 413 });
    },
  );

  it.each([
    ["an address to go back to", { volta: "/conferir" }],
    ["an answer of no button", { acao: "desfazer" }],
  ])("refuses a pair's answer with %s with 400, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await pairingServer();
    store.close();

    expect(await answerPair(own, "recusar", { fields })).toMatchObject({ status: 400, body: "Pedido malformado." });
  });

  it("writes the secret only in the hidden field of the pane's form, never in an answer but a page refused, or in the records", async () => {
    const { store, own } = await pairingServer();
    const page = (await ask(`${own}${pairAt}`)).body;

    expect(page.split(secret).length - 1).toBe(1);
    expect(page.split(`<input type="hidden" name="chave" value="${secret}">`).length - 1).toBe(1);
    for (const [answer, status] of [
      [await answerPair(own, "recusar"), 303],
      [await answerPair(own, "confirmar", { fields: { pedido: "pedido-2" } }), 409],
    ] as const) {
      expect([answer.status, JSON.stringify(answer.headers).includes(secret), answer.body.includes(secret)]).toEqual([
        status,
        false,
        false,
      ]);
    }
    expect(keptIn(store)).not.toContain(secret);
  });
});

/** The application serving a contractor's conversation, the gravel's and the sand's receipts asked to be paid back. */
async function reimbursingServer() {
  const store = openStore(":memory:");
  store.change(() => ({ ok: true, value: { ...emptyRecords, ...booksOf() } }));
  const running = await serving(store, { secret, now: () => new Date(clock) });
  return { store, own: `http://127.0.0.1:${new URL(running.url).port}` };
}

/** The address of the question of the gravel's reimbursement. */
const reimbursementAt = `/conferir/pedido/${codeOf(gravelItem().id)}`;

/** A POST of the question's form, by `acao`, with `fields`, `headers` or `body`, to the application at `own`. */
const answerReimbursement = (
  own: string,
  acao: string,
  options: {
    readonly fields?: Readonly<Record<string, string>>;
    readonly headers?: Readonly<Record<string, string | undefined>>;
    readonly body?: readonly (string | Buffer)[];
  } = {},
) =>
  ask(`${own}${reimbursementAt}`, {
    method: "POST",
    headers: fromPage(own, options.headers),
    body: options.body ?? [
      new URLSearchParams({ pedido: "pedido-1", chave: secret, acao, ...options.fields }).toString(),
    ],
  });

describe("accept-reimbursement-answered: a reimbursement asked is answered from its pane, written whole, once", () => {
  it.each([
    ["confirmar", "confirmed", 1],
    ["recusar", "rejected", 0],
  ])("takes the pane's %s at the server's clock, once, and goes back to Pedidos", async (acao, state, obligations) => {
    const { store, own } = await reimbursingServer();
    const page = (await ask(`${own}${reimbursementAt}?tipo=pedidos`)).body;
    const fields = { pedido: String(fieldIn(page, "pedido")), chave: String(fieldIn(page, "chave")) };

    const answer = await answerReimbursement(own, acao, { fields });
    const kept = keptIn(store);
    const again = await answerReimbursement(own, acao, { fields });

    expect([answer.status, answer.headers.location]).toEqual([
      303,
      `/conferir?tipo=pedidos&feito=${codeOf(`reimbursed:${fields.pedido}`)}`,
    ]);
    expect(store.read().proposals.map((each) => [each.state, each.decisions.map(({ at }) => at)])).toEqual([
      [state, [clock]],
    ]);
    expect(store.read().ledger.obligations).toHaveLength(obligations);
    expect([again.status, keptIn(store)]).toEqual([303, kept]);
    expect((await ask(`${own}${reimbursementAt}`)).status).toBe(404);
  });

  it("answers an answer to one no longer asked with 409, writing nothing", async () => {
    const { store, own } = await reimbursingServer();
    await answerReimbursement(own, "confirmar");
    const kept = keptIn(store);

    const answer = await answerReimbursement(own, "recusar", { fields: { pedido: "pedido-2" } });

    expect([answer.status, keptIn(store)]).toEqual([409, kept]);
    expect(answer.body).toContain(
      '<p class="alert" role="alert">Isto mudou enquanto você olhava. Confira de novo.</p>',
    );
  });
});

describe("accept-decide-only-from-own-page: an answer to a reimbursement asked is refused as a decision is, from anywhere but the application's own page", () => {
  it.each(elsewhere)("refuses an answer with %s, reading and writing nothing", async (_what, headers) => {
    const { store, own } = await reimbursingServer();
    store.close();

    await refusedUnread(answerReimbursement(own, "confirmar", { headers: headers(own) }));
  });

  it.each(otherChaves)("refuses an answer with %s, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await reimbursingServer();
    store.close();

    await refusedUnread(answerReimbursement(own, "confirmar", { fields }));
  });

  it.each(notForms)("refuses an answer of %s with 415, reading and writing nothing", async (_what, type) => {
    const { store, own } = await reimbursingServer();
    store.close();

    expect(await answerReimbursement(own, "confirmar", { headers: { "content-type": type } })).toMatchObject({
      status: 415,
    });
  });

  it.each([
    ["an answer of no button", { acao: "depois" }],
    ["no request", { pedido: "" }],
  ])("refuses an answer with %s with 400, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await reimbursingServer();
    store.close();

    expect(await answerReimbursement(own, "confirmar", { fields })).toMatchObject({
      status: 400,
      body: "Pedido malformado.",
    });
  });

  it("writes the secret only in the hidden field of the pane's form, never in an answer but a page refused, or in the records", async () => {
    const { store, own } = await reimbursingServer();
    const page = (await ask(`${own}${reimbursementAt}`)).body;

    expect(page.split(secret).length - 1).toBe(1);
    for (const [answer, status] of [
      [await answerReimbursement(own, "recusar"), 303],
      [await answerReimbursement(own, "confirmar", { fields: { pedido: "pedido-2" } }), 409],
    ] as const) {
      expect([answer.status, JSON.stringify(answer.headers).includes(secret)]).toEqual([status, false]);
    }
    expect(keptIn(store)).not.toContain(secret);
  });
});

/** The application serving the contractor's conversation, the transfer of the 25th told to cover three things. */
async function tellingServer() {
  const store = openStore(":memory:");
  store.change(() => ({ ok: true, value: { ...emptyRecords, ...noticeBooks() } }));
  const running = await serving(store, { secret, now: () => new Date(clock) });
  return { store, own: `http://127.0.0.1:${new URL(running.url).port}` };
}

/** The address of the question of the transfer told. */
const toldAt = `/conferir/aviso/${codeOf(JSON.stringify(["bank-payment:told", "2026-10-25", "m-8"]))}`;

/** A POST of the question's form, by `acao`, with `fields`, `headers` or `body`, to the application at `own`. */
const answerTold = (
  own: string,
  acao: string,
  options: {
    readonly fields?: Readonly<Record<string, string>>;
    readonly headers?: Readonly<Record<string, string | undefined>>;
    readonly body?: readonly (string | Buffer)[];
  } = {},
) =>
  ask(`${own}${toldAt}`, {
    method: "POST",
    headers: fromPage(own, options.headers),
    body: options.body ?? [
      new URLSearchParams({ pedido: "pedido-1", chave: secret, acao, ...options.fields }).toString(),
    ],
  });

describe("accept-payment-told-answered: a payment told is answered from its pane, written whole, once", () => {
  it.each([
    ["confirmar", "confirmed", 3],
    ["recusar", "rejected", 0],
  ])("takes the pane's %s at the server's clock, once, and goes back to Pedidos", async (acao, state, allocations) => {
    const { store, own } = await tellingServer();
    const page = (await ask(`${own}${toldAt}?tipo=pedidos`)).body;
    const fields = { pedido: String(fieldIn(page, "pedido")), chave: String(fieldIn(page, "chave")) };

    const answer = await answerTold(own, acao, { fields });
    const kept = keptIn(store);
    const again = await answerTold(own, acao, { fields });

    expect([answer.status, answer.headers.location]).toEqual([
      303,
      `/conferir?tipo=pedidos&feito=${codeOf(`told:${fields.pedido}`)}`,
    ]);
    expect(store.read().proposals.map((each) => [each.state, each.decisions.map(({ at }) => at)])).toEqual([
      [state, [clock]],
    ]);
    expect(store.read().ledger.allocations).toHaveLength(allocations);
    expect([again.status, keptIn(store)]).toEqual([303, kept]);
    expect((await ask(`${own}${toldAt}`)).status).toBe(404);
  });

  it("answers an answer to one no longer asked with 409, writing nothing", async () => {
    const { store, own } = await tellingServer();
    await answerTold(own, "confirmar");
    const kept = keptIn(store);

    const answer = await answerTold(own, "recusar", { fields: { pedido: "pedido-2" } });

    expect([answer.status, keptIn(store)]).toEqual([409, kept]);
    expect(answer.body).toContain(
      '<p class="alert" role="alert">Isto mudou enquanto você olhava. Confira de novo.</p>',
    );
  });
});

describe("accept-decide-only-from-own-page: an answer to a payment told is refused as a decision is, from anywhere but the application's own page", () => {
  it.each(elsewhere)("refuses an answer with %s, reading and writing nothing", async (_what, headers) => {
    const { store, own } = await tellingServer();
    store.close();

    await refusedUnread(answerTold(own, "confirmar", { headers: headers(own) }));
  });

  it.each(otherChaves)("refuses an answer with %s, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await tellingServer();
    store.close();

    await refusedUnread(answerTold(own, "confirmar", { fields }));
  });

  it.each(notForms)("refuses an answer of %s with 415, reading and writing nothing", async (_what, type) => {
    const { store, own } = await tellingServer();
    store.close();

    expect(await answerTold(own, "confirmar", { headers: { "content-type": type } })).toMatchObject({ status: 415 });
  });

  it.each([
    ["an answer of no button", { acao: "depois" }],
    ["no request", { pedido: "" }],
  ])("refuses an answer with %s with 400, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await tellingServer();
    store.close();

    expect(await answerTold(own, "confirmar", { fields })).toMatchObject({
      status: 400,
      body: "Pedido malformado.",
    });
  });

  it("writes the secret only in the hidden field of the pane's form, never in an answer, or in the records", async () => {
    const { store, own } = await tellingServer();
    const page = (await ask(`${own}${toldAt}`)).body;

    expect(page.split(secret).length - 1).toBe(1);
    for (const [answer, status] of [
      [await answerTold(own, "recusar"), 303],
      [await answerTold(own, "confirmar", { fields: { pedido: "pedido-2" } }), 409],
    ] as const) {
      expect([answer.status, JSON.stringify(answer.headers).includes(secret)]).toEqual([status, false]);
    }
    expect(keptIn(store)).not.toContain(secret);
  });
});

describe("accept-decide-nothing-else-writes: a payment told's address takes only a POST of its form", () => {
  it.each(["PUT", "PATCH", "DELETE", "OPTIONS"])(
    "refuses its form sent by %s with 405, and a GET carrying it writes nothing",
    async (method) => {
      const { store, own } = await tellingServer();
      const before = keptIn(store);
      const form = new URLSearchParams({ pedido: "pedido-1", chave: secret, acao: "confirmar" }).toString();

      expect(await ask(`${own}${toldAt}`, { method, headers: fromPage(own), body: [form] })).toMatchObject({
        status: 405,
      });
      expect((await ask(`${own}${toldAt}?${form}`, { headers: fromPage(own), body: [form] })).status).toBe(200);
      expect(keptIn(store)).toBe(before);
    },
  );
});

/** The application serving the contractor's conversation, an amount settled for a stage on the 22nd. */
async function agreeingServer() {
  const store = openStore(":memory:");
  store.change(() => ({ ok: true, value: { ...emptyRecords, ...stageBooks() } }));
  const running = await serving(store, { secret, now: () => new Date(clock) });
  return { store, own: `http://127.0.0.1:${new URL(running.url).port}` };
}

/** The address of the question of the stage settled. */
const agreementAt = `/conferir/acordo/${codeOf(JSON.stringify(["2026-10-22", "m-20"]))}`;

/** What the yes's form sends by default: the business pays the contractor R$ 6.000,00 for the kitchen. */
const servicing = { quem: "voce", valor: "6.000,00", obra: "cozinha" } as const;

/** A POST of the question's forms, by `acao`, with `fields`, `headers` or `body`, to the application at `own`. */
const answerAgreement = (
  own: string,
  acao: string,
  options: {
    readonly fields?: Readonly<Record<string, string>>;
    readonly headers?: Readonly<Record<string, string | undefined>>;
    readonly body?: readonly (string | Buffer)[];
  } = {},
) =>
  ask(`${own}${agreementAt}`, {
    method: "POST",
    headers: fromPage(own, options.headers),
    body: options.body ?? [
      new URLSearchParams({
        pedido: "pedido-1",
        chave: secret,
        acao,
        ...(acao === "confirmar" ? servicing : {}),
        ...options.fields,
      }).toString(),
    ],
  });

describe("accept-agreement-told-answered: an agreement told is answered from its pane, written whole, once", () => {
  it.each([
    ["confirmar", "confirmed", 1],
    ["recusar", "rejected", 0],
  ])("takes the pane's %s at the server's clock, once, and goes back to Pedidos", async (acao, state, obligations) => {
    const { store, own } = await agreeingServer();
    const page = (await ask(`${own}${agreementAt}?tipo=pedidos`)).body;
    const fields = { pedido: String(fieldIn(page, "pedido")), chave: String(fieldIn(page, "chave")) };

    const answer = await answerAgreement(own, acao, { fields });
    const kept = keptIn(store);
    const again = await answerAgreement(own, acao, { fields });

    expect([answer.status, answer.headers.location]).toEqual([
      303,
      `/conferir?tipo=pedidos&feito=${codeOf(`settled-amount:${fields.pedido}`)}`,
    ]);
    expect(store.read().proposals.map((each) => [each.state, each.decisions.map(({ at }) => at)])).toEqual([
      [state, [clock]],
    ]);
    expect(store.read().ledger.obligations).toHaveLength(obligations);
    expect([again.status, keptIn(store)]).toEqual([303, kept]);
    expect((await ask(`${own}${agreementAt}`)).status).toBe(404);
  });

  it("answers a value that cannot be taken with 422, and one no longer asked with 409, writing nothing", async () => {
    const { store, own } = await agreeingServer();
    const before = keptIn(store);

    const unreadable = await answerAgreement(own, "confirmar", { fields: { valor: "seis mil" } });
    expect([unreadable.status, keptIn(store)]).toEqual([422, before]);
    expect(unreadable.body).toContain('<p class="field-error" id="valor-erro">Escreva o valor como 1.234,56.</p>');

    await answerAgreement(own, "confirmar");
    const kept = keptIn(store);
    const answer = await answerAgreement(own, "recusar", { fields: { pedido: "pedido-2" } });

    expect([answer.status, keptIn(store)]).toEqual([409, kept]);
    expect(answer.body).toContain(
      '<p class="alert" role="alert">Isto mudou enquanto você olhava. Confira de novo.</p>',
    );
  });
});

describe("accept-decide-only-from-own-page: an answer to an agreement told is refused as a decision is, from anywhere but the application's own page", () => {
  it.each(elsewhere)("refuses an answer with %s, reading and writing nothing", async (_what, headers) => {
    const { store, own } = await agreeingServer();
    store.close();

    await refusedUnread(answerAgreement(own, "confirmar", { headers: headers(own) }));
  });

  it.each(otherChaves)("refuses an answer with %s, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await agreeingServer();
    store.close();

    await refusedUnread(answerAgreement(own, "confirmar", { fields }));
  });

  it.each(notForms)("refuses an answer of %s with 415, reading and writing nothing", async (_what, type) => {
    const { store, own } = await agreeingServer();
    store.close();

    expect(await answerAgreement(own, "confirmar", { headers: { "content-type": type } })).toMatchObject({
      status: 415,
    });
  });

  it.each([
    ["an answer of no button", { acao: "depois" }],
    ["no request", { pedido: "" }],
    ["who pays none of the choices", { quem: "ninguem" }],
  ])("refuses an answer with %s with 400, reading and writing nothing", async (_what, fields) => {
    const { store, own } = await agreeingServer();
    store.close();

    expect(await answerAgreement(own, "confirmar", { fields })).toMatchObject({
      status: 400,
      body: "Pedido malformado.",
    });
  });

  it("writes the secret only in the hidden fields of the pane's two forms, never in an answer, or in the records", async () => {
    const { store, own } = await agreeingServer();
    const page = (await ask(`${own}${agreementAt}`)).body;

    expect(page.split(secret).length - 1).toBe(2);
    for (const [answer, status] of [
      [await answerAgreement(own, "confirmar", { fields: { obra: "" } }), 422],
      [await answerAgreement(own, "recusar"), 303],
      [await answerAgreement(own, "confirmar", { fields: { pedido: "pedido-2" } }), 409],
    ] as const) {
      expect([answer.status, JSON.stringify(answer.headers).includes(secret)]).toEqual([status, false]);
    }
    expect(keptIn(store)).not.toContain(secret);
  });
});

describe("accept-decide-nothing-else-writes: an agreement told's address takes only a POST of its forms", () => {
  it.each(["PUT", "PATCH", "DELETE", "OPTIONS"])(
    "refuses its form sent by %s with 405, and a GET carrying it writes nothing",
    async (method) => {
      const { store, own } = await agreeingServer();
      const before = keptIn(store);
      const form = new URLSearchParams({ pedido: "pedido-1", chave: secret, acao: "confirmar", ...servicing });

      expect(await ask(`${own}${agreementAt}`, { method, headers: fromPage(own), body: [String(form)] })).toMatchObject(
        { status: 405 },
      );
      expect((await ask(`${own}${agreementAt}?${form}`, { headers: fromPage(own), body: [String(form)] })).status).toBe(
        200,
      );
      expect(keptIn(store)).toBe(before);
    },
  );
});
