import { request } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { type Payment, recordPayment } from "../../src/core/ledger.ts";
import { demoBusiness, friday } from "../../src/demo/friday.ts";
import { openStore, type Store } from "../../src/store/store.ts";
import { type Running, serve } from "../../src/web/server.ts";
import { reais } from "../core/support.ts";

type Answer = { readonly status: number; readonly headers: Readonly<Record<string, unknown>>; readonly body: string };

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
        }),
      );
    });
    sent.on("error", reject);
    sent.end();
  });
}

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
    expect(page.body).toContain('<h2>Recebido</h2><p class="total">R$ 5.800,00</p>');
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

    expect(before.body).toContain('<h2>Recebido</h2><p class="total">R$ 5.800,00</p>');
    expect(after.body).toContain('<h2>Recebido</h2><p class="total">R$ 5.900,00</p>');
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

  it("tells the browser to load nothing from elsewhere, keep no copy, and close the connection", async () => {
    const { running } = await start();

    expect((await ask(running.url)).headers).toMatchObject({
      "content-security-policy": "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'",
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
