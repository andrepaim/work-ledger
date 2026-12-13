import { describe, expect, it } from "vitest";
import { demoBusiness, friday } from "../../src/demo/friday.ts";
import { emptyRecords, type Records } from "../../src/store/store.ts";
import { respond } from "../../src/web/respond.ts";
import { bought, ledgerOf, owed, paid } from "../core/support.ts";
import { amountOf, codeOf, keys, mainOf } from "./support.ts";

const noFile = async () => ({ ok: false, refusal: "no files here" }) as const;

const get = (path: string, records: Records = friday, business = demoBusiness) =>
  respond(records, { business, file: noFile, today: "2026-01-10", keys }, { method: "GET", path, query: "" });

/** The answer to a GET of `path` of the invented Friday when no business is named. */
const unnamed = (path: string) =>
  respond(friday, { business: undefined, file: noFile, today: "2026-01-10", keys }, { method: "GET", path, query: "" });

const of = (ledger: Records["ledger"]): Records => ({ ...emptyRecords, ledger });

/** The address of the page of `job`: `/obras/` and the code of its name. */
const jobAt = (job: string) => `/obras/${codeOf(job)}`;

const summary = jobAt("Reforma da cozinha");

/** The content of the page at `path`, without icons. */
const contentAt = async (path: string, records?: Records, business?: string) =>
  mainOf(String((await get(path, records, business)).body));

const reais = amountOf;

describe("accept-summary-shows-friday: the summary page shows the invented Friday, in Portuguese", () => {
  it("answers with a page in Portuguese, titled with the job", async () => {
    const page = await get(summary);

    expect(page.status).toBe(200);
    expect(page.type).toBe("text/html; charset=utf-8");
    expect(page.body).toMatch(/^<!doctype html>\n<html lang="pt-BR">/);
    expect(page.body).toContain("<title>Reforma da cozinha · Work Ledger</title>");
    expect(page.body).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(page.body).toContain('<link rel="stylesheet" href="/estilo.css">');
    expect(await contentAt(summary)).toMatch(
      /^<main id="conteudo"><a class="back" href="\/obras">Obras<\/a><h1>Reforma da cozinha<\/h1><div class="figures">/,
    );
  });

  it("shows R$ 5.800,00 received: R$ 5.000,00 of contract price and R$ 800,00 of reimbursed material", async () => {
    expect(await contentAt(summary)).toContain(
      `<div class="figures"><section class="sheet"><h2>Recebido</h2><p class="figure">${reais("R$ 5.800,00")}</p>` +
        `<dl class="parts"><div><dt>Empreitada</dt><dd>${reais("R$ 5.000,00")}</dd></div>` +
        `<div><dt>Material reembolsado</dt><dd>${reais("R$ 800,00")}</dd></div></dl></section>`,
    );
  });

  it("shows R$ 1.200,00 paid, marked as stated by the contractor with no bank confirmation", async () => {
    expect(await contentAt(summary)).toContain(
      `<section class="sheet"><h2>Pago a fornecedores e equipe</h2><p class="figure">${reais("R$ 1.200,00")}</p>` +
        `<dl class="parts"><div><dt>Serviços</dt><dd>${reais("R$ 1.200,00")}</dd></div></dl>` +
        `<p class="note">Dos quais ${reais("R$ 1.200,00")} informados por você, sem confirmação do banco.</p>` +
        '<p class="note">Custos registrados até agora.</p></section>',
    );
  });

  it("shows the R$ 150,00 of material still to be reimbursed", async () => {
    expect(await contentAt(summary)).toContain(
      `<section class="sheet"><h2>Adiantamentos a recuperar</h2><p class="figure">${reais("R$ 150,00")}</p>` +
        '<p class="note">Material que você pagou e ainda não foi reembolsado.</p></section></div>',
    );
  });

  it("says that received and paid are not added into one result", async () => {
    expect(await contentAt(summary)).toContain(
      '</div><p class="after">Recebido e pago aparecem lado a lado e não são somados em um resultado.</p>' +
        '<section class="job-agreements"><h2 class="section-title">Combinados</h2>',
    );
  });

  it("shows a part only when there is an amount in it", async () => {
    const unexplained = of(
      ledgerOf([paid("transfer", 900)], [owed("documents", 850, { purpose: { kind: "service" } })]),
    );
    const page = await contentAt(jobAt("kitchen"), unexplained, "contractor");

    expect(page).toContain(`<dl class="parts"><div><dt>A identificar</dt><dd>${reais("R$ 900,00")}</dd></div></dl>`);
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

    expect(await contentAt(jobAt("kitchen"), of(ledger), "contractor")).toContain(
      `<dl class="parts"><div><dt>Empreitada</dt><dd>${reais("R$ 30,00")}</dd></div>` +
        `<div><dt>Reembolsos pagos</dt><dd>${reais("R$ 70,00")}</dd></div>` +
        `<div><dt>A identificar</dt><dd>${reais("R$ 5,00")}</dd></div></dl>`,
    );
  });

  it("says the costs are not stated yet while nothing was paid, and marks nothing as a statement", async () => {
    const page = await contentAt(jobAt("kitchen"), of(ledgerOf([paid("transfer", 100)], [])), "contractor");

    expect(page).toContain(
      `<section class="sheet"><h2>Pago a fornecedores e equipe</h2><p class="figure">${reais("R$ 0,00")}</p>` +
        '<dl class="parts"></dl><p class="note">Cobertura dos custos ainda não informada.</p></section>',
    );
    expect(page).not.toContain("informados por você");
  });

  it("marks a received amount known only from a statement", async () => {
    const inCash = of(ledgerOf([paid("in-cash", 40, { origin: "statement" })], []));

    expect(await contentAt(jobAt("kitchen"), inCash, "contractor")).toContain(
      `<p class="note">Dos quais ${reais("R$ 40,00")} informados por você, sem confirmação do banco.</p></section>` +
        '<section class="sheet"><h2>Pago',
    );
  });
});

describe("accept-jobs-from-items: the list of jobs, at /obras", () => {
  it("links to the page of each job, in the order they first appear, each a row of a sheet", async () => {
    const ledger = ledgerOf(
      [paid("early", 10, { job: "a b" })],
      [owed("later", 10), owed("again", 10, { job: "a b" })],
    );
    const page = await get("/obras", of(ledger));

    expect(page.status).toBe(200);
    expect(page.body).toContain("<title>Obras · Work Ledger</title>");
    expect(mainOf(String(page.body))).toBe(
      '<main id="conteudo"><h1>Obras</h1><ul class="sheet rows">' +
        `<li><a href="${jobAt("a b")}"><span class="job">a b</span></a></li>` +
        `<li><a href="${jobAt("kitchen")}"><span class="job">kitchen</span></a></li></ul></main>`,
    );
  });

  it("marks each row with a mark that it opens, after the job's name and its line", async () => {
    expect((await get("/obras")).body).toContain(
      `<li><a href="${summary}"><span class="job">Reforma da cozinha<span class="sub">3 recibos · ` +
        `${reais("R$ 950,00")}</span></span><svg class="ic" viewBox="0 0 24 24" ` +
        'aria-hidden="true" focusable="false"><path d="m9 6 6 6-6 6"/></svg></a></li>',
    );
  });

  it("says so, quietly, when there is no job yet", async () => {
    expect(await contentAt("/obras", emptyRecords)).toBe(
      '<main id="conteudo"><h1>Obras</h1><p class="sheet empty">Nenhuma obra ainda.</p></main>',
    );
  });

  it("lists the jobs and opens their pages when no business is named too", async () => {
    expect(mainOf(String((await unnamed("/obras")).body))).toBe(await contentAt("/obras"));
    expect(await unnamed(summary)).toMatchObject({ status: 200 });
  });
});

describe("accept-page-shows-data-as-text: what comes from the data is shown as text, never as markup", () => {
  it("escapes the name of a job in the page, and links to it by the code of its name", async () => {
    const hostile = `<script>alert("x")</script> & 'co'`;
    const records = of(ledgerOf([], [owed("stage", 10, { job: hostile })]));
    const written = "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;co&#39;";

    expect(await contentAt("/obras", records)).toContain(
      `<li><a href="${jobAt(hostile)}"><span class="job">${written}</span></a></li>`,
    );
    expect((await get(jobAt(hostile), records)).body).toContain(`<h1>${written}</h1>`);
    expect((await get(jobAt(hostile), records)).body).toContain(`<title>${written} · Work Ledger</title>`);
    expect((await get("/obras", records)).body).not.toContain("<script>");
  });
});

describe("requests the application does not serve", () => {
  const notFound = '<main id="conteudo"><h1>Página não encontrada</h1></main>';

  it.each([
    ["a job that does not exist", jobAt("banheiro")],
    ["an address that is not a page", "/nada"],
    ["an address that only resembles a job's", `/outra/${codeOf("Reforma da cozinha")}`],
    ["the job's name through encodeURIComponent, its old address", "/obras/Reforma%20da%20cozinha"],
    ["the job's name as it is", "/obras/Reforma da cozinha"],
    ["the code of its name in capitals", `/obras/${codeOf("Reforma da cozinha").toUpperCase()}`],
    ["the code of its name cut short", `/obras/${codeOf("Reforma da cozinha").slice(0, 31)}`],
    ["the code of its name followed by more", `${jobAt("Reforma da cozinha")}/`],
    ["an address that cannot be decoded", "/obras/%E0%A4%A"],
    ["the list of jobs under a longer address", "/obras/"],
  ])("answers 404 for %s", async (_what, path) => {
    const page = await get(path);

    expect(page.status).toBe(404);
    expect(page.type).toBe("text/html; charset=utf-8");
    expect(page.body).toContain(notFound);
    expect(page.body).toContain("<title>Página não encontrada · Work Ledger</title>");
  });

  it("answers 405 for anything but a GET", async () => {
    expect(
      await respond(
        friday,
        { business: demoBusiness, file: noFile, today: "2026-01-10", keys },
        { method: "POST", path: "/", query: "" },
      ),
    ).toEqual({
      status: 405,
      type: "text/plain; charset=utf-8",
      body: "Método não permitido.",
    });
  });

  it("serves the stylesheet", async () => {
    const sheet = await get("/estilo.css");

    expect(sheet.status).toBe(200);
    expect(sheet.type).toBe("text/css; charset=utf-8");
    expect(sheet.body).toContain("--font-ui:");
  });
});
