import { describe, expect, it } from "vitest";
import { demoBusiness, friday } from "../../src/demo/friday.ts";
import { emptyRecords, type Records } from "../../src/store/store.ts";
import { respond } from "../../src/web/respond.ts";
import { bought, ledgerOf, owed, paid } from "../core/support.ts";

const noFile = async () => ({ ok: false, refusal: "no files here" }) as const;

const get = (path: string, records: Records = friday, business = demoBusiness) =>
  respond(records, { business, file: noFile }, { method: "GET", path });

/** The answer to a GET of `path` of the invented Friday when no business is named. */
const unnamed = (path: string) => respond(friday, { business: undefined, file: noFile }, { method: "GET", path });

const of = (ledger: Records["ledger"]): Records => ({ ...emptyRecords, ledger });

const summary = "/obras/Reforma%20da%20cozinha";

describe("accept-summary-shows-friday: the summary page shows the invented Friday, in Portuguese", () => {
  it("answers with a page in Portuguese, titled with the job", async () => {
    const page = await get(summary);

    expect(page.status).toBe(200);
    expect(page.type).toBe("text/html; charset=utf-8");
    expect(page.body).toMatch(/^<!doctype html>\n<html lang="pt-BR">/);
    expect(page.body).toContain("<title>Reforma da cozinha</title>");
    expect(page.body).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(page.body).toContain("<h1>Reforma da cozinha</h1>");
    expect(page.body).toContain('<link rel="stylesheet" href="/estilo.css">');
    expect(page.body).toContain('<body><main><p><a href="/">Obras</a></p>');
  });

  it("shows R$ 5.800,00 received: R$ 5.000,00 of contract price and R$ 800,00 of reimbursed material", async () => {
    expect((await get(summary)).body).toContain(
      '<section><h2>Recebido</h2><p class="total">R$ 5.800,00</p>' +
        "<dl><dt>Empreitada</dt><dd>R$ 5.000,00</dd><dt>Material reembolsado</dt><dd>R$ 800,00</dd></dl></section>",
    );
  });

  it("shows R$ 1.200,00 paid, marked as stated by the contractor with no bank confirmation", async () => {
    expect((await get(summary)).body).toContain(
      '<section><h2>Pago a fornecedores e equipe</h2><p class="total">R$ 1.200,00</p>' +
        "<dl><dt>Serviços</dt><dd>R$ 1.200,00</dd></dl>" +
        '<p class="note">Dos quais R$ 1.200,00 informados por você, sem confirmação do banco.</p>' +
        '<p class="note">Custos registrados até agora.</p></section>',
    );
  });

  it("shows the R$ 150,00 of material still to be reimbursed", async () => {
    expect((await get(summary)).body).toContain(
      '<section><h2>Adiantamentos a recuperar</h2><p class="total">R$ 150,00</p>' +
        '<p class="note">Material que você pagou e ainda não foi reembolsado.</p></section>',
    );
  });

  it("says that received and paid are not added into one result", async () => {
    expect((await get(summary)).body).toContain(
      '<p class="note">Recebido e pago aparecem lado a lado e não são somados em um resultado.</p>',
    );
  });

  it("shows a part only when there is an amount in it", async () => {
    const unexplained = of(
      ledgerOf([paid("transfer", 900)], [owed("documents", 850, { purpose: { kind: "service" } })]),
    );
    const page = (await get("/obras/kitchen", unexplained, "contractor")).body;

    expect(page).toContain("<dl><dt>A identificar</dt><dd>R$ 900,00</dd></dl></section>");
    expect((await get(summary)).body).not.toContain("A identificar");
  });

  it("names every part a flow can have, in both directions", async () => {
    const refund = owed("refund", 70, {
      debtor: "contractor",
      creditor: "helper",
      purpose: { kind: "reimbursement", item: "screws" },
    });
    const stage = owed("stage", 30, { debtor: "contractor", creditor: "helper" });
    const out = { payer: "contractor", receiver: "helper" };
    const ledger = ledgerOf(
      [paid("to-refund", 70, out), paid("to-stage", 30, out), paid("unexplained", 5, out)],
      [refund, stage],
      [
        { id: "a", payment: "to-refund", obligation: "refund", amount: refund.amount },
        { id: "b", payment: "to-stage", obligation: "stage", amount: stage.amount },
      ],
      [bought("screws", 70)],
    );

    expect((await get("/obras/kitchen", of(ledger), "contractor")).body).toContain(
      "<dl><dt>Empreitada</dt><dd>R$ 30,00</dd><dt>Reembolsos pagos</dt><dd>R$ 70,00</dd>" +
        "<dt>A identificar</dt><dd>R$ 5,00</dd></dl>",
    );
  });

  it("says the costs are not stated yet while nothing was paid, and marks nothing as a statement", async () => {
    const page = (await get("/obras/kitchen", of(ledgerOf([paid("transfer", 100)], [])), "contractor")).body;

    expect(page).toContain(
      '<section><h2>Pago a fornecedores e equipe</h2><p class="total">R$ 0,00</p><dl></dl>' +
        '<p class="note">Cobertura dos custos ainda não informada.</p></section>',
    );
    expect(page).not.toContain("informados por você");
  });

  it("marks a received amount known only from a statement", async () => {
    const inCash = of(ledgerOf([paid("in-cash", 40, { origin: "statement" })], []));

    expect((await get("/obras/kitchen", inCash, "contractor")).body).toContain(
      '<p class="note">Dos quais R$ 40,00 informados por você, sem confirmação do banco.</p></section>' +
        "<section><h2>Pago",
    );
  });
});

describe("the list of jobs", () => {
  it("links to the summary of each job, in the order they first appear", async () => {
    const ledger = ledgerOf(
      [paid("early", 10, { job: "a b" })],
      [owed("later", 10), owed("again", 10, { job: "a b" })],
    );
    const page = await get("/", of(ledger));

    expect(page.status).toBe(200);
    expect(page.body).toContain("<title>Obras</title>");
    expect(page.body).toContain(
      '<h1>Obras</h1><ul><li><a href="/obras/a%20b">a b</a></li><li><a href="/obras/kitchen">kitchen</a></li></ul>',
    );
  });

  it("says so when there is no job yet", async () => {
    expect((await get("/", emptyRecords)).body).toContain(
      '<h1>Obras</h1><p>Nenhuma obra ainda.</p><p><a href="/documentos">Documentos lidos</a></p>',
    );
  });

  it("links to the documents read after the jobs", async () => {
    expect((await get("/")).body).toContain(
      '<a href="/obras/Reforma%20da%20cozinha">Reforma da cozinha</a></li></ul>' +
        '<p><a href="/documentos">Documentos lidos</a></p></main>',
    );
  });

  it("leaves the jobs and their summaries out when no business is named, saying how to name one", async () => {
    expect((await unnamed("/")).body).toContain(
      "<body><main><h1>Obras</h1><p>Nenhum negócio foi informado: para ver o resumo das obras, abra a aplicação " +
        'com --business e o nome do negócio.</p><p><a href="/documentos">Documentos lidos</a></p></main>',
    );
    expect(await unnamed(summary)).toMatchObject({ status: 404 });
  });
});

describe("accept-page-shows-data-as-text: what comes from the data is shown as text, never as markup", () => {
  it("escapes the name of a job in the page and in its link", async () => {
    const hostile = `<script>alert("x")</script> & 'co'`;
    const records = of(ledgerOf([], [owed("stage", 10, { job: hostile })]));
    const written = "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;co&#39;";
    const link = "/obras/%3Cscript%3Ealert(%22x%22)%3C%2Fscript%3E%20%26%20&#39;co&#39;";

    expect((await get("/", records)).body).toContain(`<li><a href="${link}">${written}</a></li>`);
    expect((await get(`/obras/${encodeURIComponent(hostile)}`, records)).body).toContain(`<h1>${written}</h1>`);
    expect((await get(`/obras/${encodeURIComponent(hostile)}`, records)).body).toContain(`<title>${written}</title>`);
    expect((await get("/", records)).body).not.toContain("<script>");
  });
});

describe("requests the application does not serve", () => {
  const notFound = '<h1>Página não encontrada</h1><p><a href="/">Voltar para as obras</a></p>';

  it.each([
    ["a job that does not exist", "/obras/banheiro"],
    ["an address that is not a page", "/nada"],
    ["an address that only resembles a job's", "/outra/Reforma%20da%20cozinha"],
    ["an address that cannot be decoded", "/obras/%E0%A4%A"],
    ["the list of jobs under a longer address", "/obras"],
  ])("answers 404 for %s", async (_what, path) => {
    const page = await get(path);

    expect(page.status).toBe(404);
    expect(page.type).toBe("text/html; charset=utf-8");
    expect(page.body).toContain(notFound);
    expect(page.body).toContain("<title>Página não encontrada</title>");
  });

  it("answers 405 for anything but a GET", async () => {
    expect(await respond(friday, { business: demoBusiness, file: noFile }, { method: "POST", path: "/" })).toEqual({
      status: 405,
      type: "text/plain; charset=utf-8",
      body: "Método não permitido.",
    });
  });

  it("serves the stylesheet", async () => {
    const sheet = await get("/estilo.css");

    expect(sheet.status).toBe(200);
    expect(sheet.type).toBe("text/css; charset=utf-8");
    expect(sheet.body).toContain("font-family");
  });
});
