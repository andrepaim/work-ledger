import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { keptFile } from "../../src/connectors/kept-files.ts";
import { recordAttachment, recordConversationImport } from "../../src/core/conversation.ts";
import { dayIn, jobTimeZone } from "../../src/core/days.ts";
import { recordReading } from "../../src/core/kept-readings.ts";
import { type Payment, recordPayment } from "../../src/core/ledger.ts";
import { demoBusiness, friday } from "../../src/demo/friday.ts";
import { openStore, type Store } from "../../src/store/store.ts";
import type { Fonts } from "../../src/web/fonts.ts";
import { type Running, serve } from "../../src/web/server.ts";
import { fridayMessages } from "../connectors/wacli-support.ts";
import { chatReading, fetchedFile } from "../core/conversation-support.ts";
import { readFile } from "../core/reading-support.ts";
import { accepted, reais } from "../core/support.ts";
import { invented } from "../intake/dry-run.ts";
import { temporaryFolder } from "../temp.ts";
import { week } from "./money-support.ts";
import { amountOf, gravel, quote, readingOf } from "./support.ts";

// The databases here are in memory, and the kept files in a folder made for these tests: all hold invented data only,
// the invented Friday and the invented receipt's picture and PDF.

const root = temporaryFolder("server");
afterAll(() => rmSync(root, { recursive: true, force: true }));
let folders = 0;

type Answer = {
  readonly status: number;
  readonly headers: Readonly<Record<string, unknown>>;
  readonly body: string;
  readonly bytes: Buffer;
};

/** One request to the running application, with full control of the headers sent. */
function ask(url: string, options: { readonly method?: string; readonly host?: string } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const { method = "GET", host } = options;
    const sent = request(url, { method, headers: host === undefined ? {} : { host } }, (response) => {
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
    sent.end();
  });
}

/**
 * The content security policy of every page and every other text the application answers with: it loads only the
 * application's own, and sends a form only to it.
 */
const policy =
  "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; frame-src 'self'; base-uri 'none'; " +
  "form-action 'self'";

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
    const page = await ask(`${running.url}obras/Reforma%20da%20cozinha?de=2026-01-05`);

    expect(running.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
    expect(page.status).toBe(200);
    expect(page.body).toContain(`<h2>Recebido</h2><p class="figure">${amountOf("R$ 5.800,00")}</p>`);
  });

  it("shows what the database holds at the moment of each request", async () => {
    const { running, store } = await start();
    const before = await ask(`${running.url}obras/Reforma%20da%20cozinha`);
    store.change((records) => {
      const extra = { ...friday.ledger.payments[0], id: "another", amount: reais(100) } as Payment;
      const outcome = recordPayment(records.ledger, extra);
      return outcome.ok ? { ok: true, value: { ...records, ledger: outcome.value } } : outcome;
    });
    const after = await ask(`${running.url}obras/Reforma%20da%20cozinha`);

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

  it("tells the browser to load nothing but its own stylesheet, fonts, images and frames, keep no copy, and close the connection", async () => {
    const { running } = await start();

    expect((await ask(running.url)).headers).toMatchObject({
      "content-security-policy": policy,
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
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
  store.change(() => ({ ok: true, value: { ...friday, bank: week() } }));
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

  it("serves the documents without a business, and no summary", async () => {
    const { store } = keptFriday();
    const running = await serving(store);

    expect(await ask(`${running.url}documentos`)).toMatchObject({ status: 200 });
    expect((await ask(`${running.url}obras`)).body).toContain("Nenhum negócio foi informado");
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
