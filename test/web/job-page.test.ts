import { describe, expect, it } from "vitest";
import { type Item, type Obligation, ownSide, type Payment } from "../../src/core/ledger.ts";
import { type Command, decide, type Proposal } from "../../src/core/proposals.ts";
import { demoBusiness, friday as demoFriday } from "../../src/demo/friday.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { respond } from "../../src/web/respond.ts";
import { stylesheet } from "../../src/web/stylesheet.ts";
import { hashOf } from "../core/conversation-support.ts";
import { bought, ledgerOf, owed, paid, reais } from "../core/support.ts";
import { paidStreet } from "./payment-support.ts";
import { amountOf, codeOf, contents, friday, holding, itemProposal, keys, mainOf, proposedItem } from "./support.ts";

// The jobs' pages over invented records: the invented Friday's documents, items recorded for an invented job, and
// proposals of items that wait or were decided. Every job, supplier, description and amount here is invented.

/** The answer to a GET of `address`, a path and maybe a query, of `records`, in the view of `business` when named. */
const ask = (address: string, records: Records, business?: string) => {
  const [path = "", query = ""] = address.split(/(?=\?)/);
  return respond(records, { business, file: holding({}), today: "2026-01-10", keys }, { method: "GET", path, query });
};

/** The address of the page of `job`: `/obras/` and the code of its name. */
const jobAt = (job: string) => `/obras/${codeOf(job)}`;

/** What the page at `address` holds inside its `main` element, without icons. */
const mainAt = async (address: string, records: Records, business?: string) =>
  mainOf(String((await ask(address, records, business)).body));

/** The items of the kitchen: gravel of a day, sand of an earlier day with two documents, paint of no day and no supplier. */
const gravel = () =>
  bought("gravel", 480, {
    job: "cozinha",
    description: "Brita 2 m³",
    day: "2026-01-14",
    supplierName: "Depósito Exemplo Ltda",
    evidence: [contents.gravel],
  });
const sand = () =>
  bought("sand", 320, {
    job: "cozinha",
    description: "Areia média",
    day: "2026-01-08",
    supplierName: "Areal Inventado",
    evidence: [contents.sand, contents.quote],
  });
const paint = () => bought("paint", 2410, { job: "cozinha", description: "Tinta acrílica 18 L" });
const tiles = () => bought("tiles", 100, { job: "banheiro", description: "Azulejo", day: "2026-01-20" });

/** An item's proposal for `job`, in `state`, from the file whose content is `hash`. */
const proposalFor = (hash: string, job: string, state: Proposal["state"] = "suggested") =>
  itemProposal(proposedItem(hash, { job }), state);

/**
 * The invented Friday's documents, the kitchen's three items kept in the order paint, gravel, sand, the bathroom's one,
 * and, waiting for the kitchen, the Friday's gravel and two more, one left for later; one for the bathroom; and one for
 * the kitchen already confirmed.
 */
const kitchen = (): Records => ({
  ...friday(),
  ledger: ledgerOf([], [], [], [paint(), gravel(), tiles(), sand()]),
  proposals: [
    ...friday().proposals,
    proposalFor(hashOf(0xb1), "cozinha", "pending"),
    proposalFor(hashOf(0xb2), "banheiro"),
    proposalFor(hashOf(0xb3), "cozinha", "confirmed"),
    proposalFor(hashOf(0xb4), "cozinha"),
  ],
});

const dash = '<span class="muted">—</span>';

/** A row of the table: its day, its supplier, its description, its amount and the links to its documents. */
const row = (day: string, supplier: string, description: string, value: string, documents: readonly string[]) =>
  `<tr role="row"><td class="date" role="cell">${day}</td><td class="who" role="cell">${supplier}</td>` +
  `<td class="desc" role="cell">${description}</td><td class="num" role="cell">${amountOf(value)}</td>` +
  `<td class="docs" role="cell">${documents
    .map((hash, index) => `<a href="/documentos/${hash}">Ver documento${index === 0 ? "" : ` ${index + 1}`}</a>`)
    .join(" ")}</td></tr>`;

const head =
  '<thead role="rowgroup"><tr role="row"><th role="columnheader">Data</th><th role="columnheader">Fornecedor</th>' +
  '<th role="columnheader">Descrição</th><th class="num" role="columnheader">Valor</th>' +
  '<th role="columnheader"><span class="sr-only">Documentos</span></th></tr></thead>';

/** The foot row of the table: how many items and what they add up to. */
const foot = (count: string, total: string) =>
  `<tfoot role="rowgroup"><tr role="row"><td colspan="3" role="cell">Total, ${count}</td>` +
  `<td class="num" role="cell">${amountOf(total)}</td><td role="cell"></td></tr></tfoot>`;

/** The figure of the section: the total of the items, how many, and what they show. */
const figure = (total: string, count: string) =>
  `<div class="figures"><div class="sheet figure-sheet"><p class="figure">${amountOf(total)}</p>` +
  `<p class="count">${count}</p><p class="note">O que os recibos confirmados mostram que foi comprado para esta ` +
  "obra. Não dizem quem pagou.</p></div></div>";

const kitchenTable =
  `<div class="sheet table"><table class="items" role="table">${head}<tbody role="rowgroup">` +
  row("14/01/2026", "Depósito Exemplo Ltda", "Brita 2 m³", "R$ 480,00", [contents.gravel]) +
  row("08/01/2026", "Areal Inventado", "Areia média", "R$ 320,00", [contents.sand, contents.quote]) +
  row(dash, dash, "Tinta acrílica 18 L", "R$ 2.410,00", []) +
  `</tbody>${foot("3 recibos", "R$ 3.210,00")}</table></div>`;

/** The line that says how many proposals of an item of the job wait, `said`, linking to them in A conferir. */
const waitingLine = (said: string) =>
  `<p class="line warn">${said} <a href="/conferir?tipo=itens">Ver em A conferir</a></p>`;

const section = (inside: string) =>
  `<section class="job-items"><h2 class="section-title">Recibos registrados</h2>${inside}</section>`;

/** One figure of the business's view of a job: its title, its amount, and what comes after it in its sheet. */
const money = (title: string, value: string, after: string) =>
  `<section class="sheet"><h2>${title}</h2><p class="figure">${amountOf(value)}</p>${after}</section>`;

/**
 * The business's view of a job, its three figures side by side and the line under them: what it received, what it paid
 * to suppliers and the team, each with its parts and the note of the costs, and the advances to recover.
 */
const view = (received: string, receivedParts: string, paidOut: string, paidParts: string, costs: string) =>
  '<div class="figures">' +
  money("Recebido", received, `<dl class="parts">${receivedParts}</dl>`) +
  money("Pago a fornecedores e equipe", paidOut, `<dl class="parts">${paidParts}</dl><p class="note">${costs}</p>`) +
  money(
    "Adiantamentos a recuperar",
    "R$ 0,00",
    '<p class="note">Material que você pagou e ainda não foi reembolsado.</p>',
  ) +
  '</div><p class="after">Recebido e pago aparecem lado a lado e não são somados em um resultado.</p>';

/** The business's own view of a job of which it received and paid nothing. */
const nothingMoved = view("R$ 0,00", "", "R$ 0,00", "", "Cobertura dos custos ainda não informada.");

const back = '<a class="back" href="/obras">Obras</a>';

describe("accept-jobs-from-items: the list of jobs names those of the items too, with or without a business", () => {
  it("lists each job, those only an item names after the others, each a row that opens its page with how many receipts and their total when it has any", async () => {
    const records: Records = {
      ...kitchen(),
      ledger: ledgerOf(
        [paid("transfer", 100, { job: "garagem" })],
        [owed("stage", 10, { job: "varanda" })],
        [],
        [paint(), gravel(), tiles(), sand(), bought("one", 15, { job: "varanda" })],
      ),
    };
    const rowOf = (job: string, line: string) =>
      `<li><a href="${jobAt(job)}"><span class="job">${job}${line === "" ? "" : `<span class="sub">${line}</span>`}` +
      "</span></a></li>";
    const list =
      '<main id="conteudo"><h1>Obras</h1><ul class="sheet rows">' +
      rowOf("garagem", "") +
      rowOf("varanda", `1 recibo · ${amountOf("R$ 15,00")}`) +
      rowOf("cozinha", `3 recibos · ${amountOf("R$ 3.210,00")}`) +
      rowOf("banheiro", `1 recibo · ${amountOf("R$ 100,00")}`) +
      "</ul></main>";

    expect(await mainAt("/obras", records)).toBe(list);
    expect(await mainAt("/obras", records, "Empreiteiro")).toBe(list);
  });

  it("marks each row with a mark that it opens, after the job and its line", async () => {
    expect(String((await ask("/obras", kitchen())).body)).toContain(
      `<span class="sub">1 recibo · ${amountOf("R$ 100,00")}</span></span><svg class="ic" viewBox="0 0 24 24" ` +
        'aria-hidden="true" focusable="false"><path d="m9 6 6 6-6 6"/></svg></a></li>',
    );
  });

  it("says so, quietly, when there is no job yet, with or without a business, and nothing of --business", async () => {
    for (const business of [undefined, "Empreiteiro"]) {
      expect(await mainAt("/obras", emptyRecords, business)).toBe(
        '<main id="conteudo"><h1>Obras</h1><p class="sheet empty">Nenhuma obra ainda.</p></main>',
      );
    }
  });

  it("does not take for a job one that only proposals that wait or were decided name, in the list or at its address", async () => {
    const records: Records = { ...kitchen(), ledger: ledgerOf([], [], [], [tiles()]) };

    expect(await mainAt("/obras", records)).not.toContain("cozinha");
    for (const business of [undefined, "Empreiteiro"]) {
      expect((await ask(jobAt("cozinha"), records, business)).status).toBe(404);
      expect((await ask(jobAt("banheiro"), records, business)).status).toBe(200);
    }
  });
});

describe("accept-job-items: a job's page shows the items recorded for it", () => {
  it("shows under the back link and the title the section of the receipts: the total, how many and what they show, then the table", async () => {
    expect(await mainAt(jobAt("cozinha"), kitchen())).toBe(
      `<main id="conteudo">${back}<h1>cozinha</h1>` +
        section(
          `${figure("R$ 3.210,00", "3 recibos")}${waitingLine("3 recibos lidos desta obra esperam sua decisão.")}` +
            kitchenTable,
        ) +
        "</main>",
    );
  });

  it("lists the most recent day first, those with no day last, a day as dd/mm/aaaa and a dash for what is not known", async () => {
    const records: Records = {
      ...kitchen(),
      proposals: [],
      ledger: ledgerOf(
        [],
        [],
        [],
        [
          bought("late", 5, { job: "cozinha", description: "Sem dia 1" }),
          bought("first", 6, { job: "cozinha", description: "Primeiro", day: "2025-12-31" }),
          bought("again", 7, { job: "cozinha", description: "Último", day: "2026-02-01", supplierName: "Fornecedor" }),
          bought("same", 8, { job: "cozinha", description: "Primeiro também", day: "2025-12-31" }),
          bought("later", 9, { job: "cozinha", description: "Sem dia 2" }),
        ],
      ),
    };

    expect(await mainAt(jobAt("cozinha"), records)).toContain(
      `<tbody role="rowgroup">${row("01/02/2026", "Fornecedor", "Último", "R$ 7,00", [])}` +
        row("31/12/2025", dash, "Primeiro", "R$ 6,00", []) +
        row("31/12/2025", dash, "Primeiro também", "R$ 8,00", []) +
        row(dash, dash, "Sem dia 1", "R$ 5,00", []) +
        row(dash, dash, "Sem dia 2", "R$ 9,00", []) +
        `</tbody>${foot("5 recibos", "R$ 35,00")}`,
    );
  });

  it("says one receipt in the singular, under the figure and in the foot row", async () => {
    const main = await mainAt(jobAt("banheiro"), kitchen());

    expect(main).toContain(`<p class="count">1 recibo</p>`);
    expect(main).toContain(foot("1 recibo", "R$ 100,00"));
  });

  it("links to the page of each document of an item, numbering them after the first", async () => {
    const records: Records = {
      ...kitchen(),
      ledger: ledgerOf(
        [],
        [],
        [],
        [bought("three", 5, { job: "cozinha", evidence: [contents.quote, contents.gravel, contents.sand] })],
      ),
    };

    expect(await mainAt(jobAt("cozinha"), records)).toContain(
      `<td class="docs" role="cell"><a href="/documentos/${contents.quote}">Ver documento</a> ` +
        `<a href="/documentos/${contents.gravel}">Ver documento 2</a> ` +
        `<a href="/documentos/${contents.sand}">Ver documento 3</a></td>`,
    );
  });

  it("says in one line in place of the figure that no receipt is recorded, for a job known only by a payment", async () => {
    const records: Records = { ...emptyRecords, ledger: ledgerOf([paid("transfer", 100, { job: "garagem" })], []) };

    expect(await mainAt(jobAt("garagem"), records)).toBe(
      `<main id="conteudo">${back}<h1>garagem</h1>` +
        section('<p class="sheet empty">Nenhum recibo registrado nesta obra ainda.</p>') +
        "</main>",
    );
  });

  it("states the role of each part of the table, so that it is still read as one when its rows are drawn stacked", async () => {
    const main = await mainAt(jobAt("cozinha"), kitchen());
    const table = main.slice(main.indexOf("<table"), main.indexOf("</table>"));
    const roles: Readonly<Record<string, string>> = {
      table: "table",
      thead: "rowgroup",
      tbody: "rowgroup",
      tfoot: "rowgroup",
      tr: "row",
      th: "columnheader",
      td: "cell",
    };

    for (const tag of table.match(/<(table|thead|tbody|tfoot|tr|th|td)\b[^>]*>/g) ?? []) {
      const name = /^<(\w+)/.exec(tag)?.[1];
      expect(tag).toContain(` role="${roles[String(name)]}"`);
    }
  });
});

describe("accept-job-items: the visual system keeps the jobs' pages in the same world as the money page", () => {
  it("draws the table ruled like the money page's, and on a phone each row as a stack with its amount in view and the foot row wrapped", () => {
    const sheet = stylesheet();
    const phone = sheet.slice(sheet.lastIndexOf("@media (max-width: 600px)"));

    expect(sheet).toContain("\n.section-title { font-size: 18px;");
    expect(sheet).toContain("\ntable.items td.docs a { white-space: nowrap; }");
    expect(phone).toContain("table.items, table.items tbody, table.items tfoot { display: block; min-width: 0; }");
    expect(phone).toMatch(/table\.items thead \{[^}]*clip-path: inset\(50%\);/);
    expect(phone).toMatch(/table\.items tbody tr \{[^}]*display: grid;[^}]*"desc desc amount"/);
    expect(phone).toContain("table.items td.num { grid-area: amount; white-space: nowrap; text-align: right; }");
    expect(phone).toMatch(/table\.items tfoot tr \{[^}]*display: flex;/);
  });

  it("draws a job's line under its name in the list muted and smaller", () => {
    expect(stylesheet()).toContain("\n.rows .sub { font-size: 13px; font-weight: 400; color: var(--ink-2); }");
  });
});

describe("accept-job-waiting-items: a job's page says how many items read for it wait, never counting them", () => {
  it("says it in the singular, linking to the items in A conferir", async () => {
    const records: Records = {
      ...kitchen(),
      proposals: [proposalFor(hashOf(0xb1), "cozinha", "pending"), proposalFor(hashOf(0xb2), "banheiro")],
    };

    expect(await mainAt(jobAt("cozinha"), records)).toContain(
      `${figure("R$ 3.210,00", "3 recibos")}${waitingLine("1 recibo lido desta obra espera sua decisão.")}` +
        '<div class="sheet table">',
    );
    expect(await mainAt(jobAt("banheiro"), records)).toContain(
      waitingLine("1 recibo lido desta obra espera sua decisão."),
    );
  });

  it("draws the clock of the design before the words", async () => {
    expect(String((await ask(jobAt("cozinha"), kitchen())).body)).toContain(
      '<p class="line warn"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>3 recibos lidos',
    );
  });

  it("says it under the line that no receipt is recorded, when none is", async () => {
    const records: Records = {
      ...kitchen(),
      ledger: ledgerOf([paid("transfer", 100, { job: "cozinha" })], []),
    };

    expect(await mainAt(jobAt("cozinha"), records)).toContain(
      section(
        '<p class="sheet empty">Nenhum recibo registrado nesta obra ainda.</p>' +
          waitingLine("3 recibos lidos desta obra esperam sua decisão."),
      ),
    );
  });

  it("says nothing when none waits, whatever was decided", async () => {
    const records: Records = { ...kitchen(), proposals: [proposalFor(hashOf(0xb3), "cozinha", "confirmed")] };

    expect(await mainAt(jobAt("cozinha"), records)).not.toMatch(/line warn|esper|A conferir/);
  });

  it("never counts what waits in the table, the figure or the list", async () => {
    const waiting = proposedItem(hashOf(0xb4), { job: "cozinha", amount: reais(999) });
    const records: Records = { ...kitchen(), proposals: [itemProposal(waiting)] };
    const main = await mainAt(jobAt("cozinha"), records);

    expect(main).toContain(foot("3 recibos", "R$ 3.210,00"));
    expect(main).not.toContain("999");
    expect(await mainAt("/obras", records)).toContain(`3 recibos · ${amountOf("R$ 3.210,00")}`);
  });
});

describe("accept-job-without-business: a job's page says nothing of --business, with a business named or not", () => {
  it("shows with no business named the figures, when something is recorded for the own side, then the receipts, and ends there", async () => {
    const main = await mainAt(jobAt("cozinha"), gravelPaidBeside());

    expect(main).toMatch(
      /^<main id="conteudo"><a class="back" href="\/obras">Obras<\/a><h1>cozinha<\/h1><div class="figures">/,
    );
    expect(main).toMatch(/<\/table><\/div><\/section><\/main>$/);
    expect(main).not.toMatch(/--business|Para ver o que foi recebido/);
    expect(await mainAt(jobAt("cozinha"), kitchen())).not.toMatch(/--business|Para ver o que foi recebido/);
  });

  it("shows with a business named what was received and paid, as before, then the receipts, and nothing of --business", async () => {
    const records: Records = { ...demoFriday, conversations: friday().conversations, readings: friday().readings };
    const main = await mainAt(jobAt("Reforma da cozinha"), records, demoBusiness);

    expect(main).toMatch(
      new RegExp(
        '^<main id="conteudo"><a class="back" href="/obras">Obras</a><h1>Reforma da cozinha</h1><div class="figures">' +
          '<section class="sheet"><h2>Recebido</h2>[\\s\\S]*</div><p class="after">Recebido e pago aparecem lado a ' +
          'lado e não são somados em um resultado.</p><section class="job-agreements">',
      ),
    );
    expect(main).toContain(
      '<section class="job-items"><h2 class="section-title">Recibos registrados</h2>' +
        `${figure("R$ 950,00", "3 recibos")}<div class="sheet table">`,
    );
    expect(main).toMatch(/<\/section><\/main>$/);
    expect(main).not.toContain("--business");
  });
});

/** `records` after the owner's `action` on the proposal `id`, at the version it has, at an invented instant. */
function taken(records: Records, id: string, action: Exclude<Command["action"], "correct">): Records {
  const proposal = records.proposals.find((each) => each.id === id) as Proposal;
  const outcome = decide(records, {
    id: `${action}-${id}-${proposal.version}`,
    proposal: id,
    expectedVersion: proposal.version,
    author: "owner",
    at: "2026-12-10T17:05:00.000Z",
    action,
  });
  if (!outcome.ok) {
    throw new Error(`refused: ${JSON.stringify(outcome.refusal)}`);
  }
  return { ...records, ...outcome.value };
}

describe("accept-item-seen-in-job: an item confirmed in A conferir is seen in its job, and leaves it once undone", () => {
  /** The Friday's documents and two items proposed for the kitchen, from the gravel's receipt and from the quote. */
  const proposed = (): Records => ({
    ...friday(),
    proposals: [proposalFor(contents.gravel, "cozinha"), proposalFor(contents.quote, "cozinha")],
  });
  const gravelId = () => proposalFor(contents.gravel, "cozinha").id;
  const quoteId = () => proposalFor(contents.quote, "cozinha").id;
  const proposedRow = (hash: string) => row("14/01/2026", "Depósito Exemplo Ltda", "Brita 2 m³", "R$ 480,00", [hash]);
  const toJob = `<a class="to-job" href="${jobAt("cozinha")}">Ver na obra</a>`;

  it("makes the job of a confirmed item a job, with the item in its table and total, and counts what still waits", async () => {
    const before = proposed();

    expect((await ask(jobAt("cozinha"), before)).status).toBe(404);
    const once = taken(before, gravelId(), "confirm");

    expect(await mainAt("/obras", once)).toContain(`1 recibo · ${amountOf("R$ 480,00")}`);
    expect(await mainAt(jobAt("cozinha"), once)).toContain(
      section(
        `${figure("R$ 480,00", "1 recibo")}${waitingLine("1 recibo lido desta obra espera sua decisão.")}` +
          `<div class="sheet table"><table class="items" role="table">${head}<tbody role="rowgroup">` +
          `${proposedRow(contents.gravel)}</tbody>${foot("1 recibo", "R$ 480,00")}</table></div>`,
      ),
    );
    const twice = taken(once, quoteId(), "confirm");

    expect(await mainAt("/obras", twice)).toContain(`2 recibos · ${amountOf("R$ 960,00")}`);
    expect(await mainAt(jobAt("cozinha"), twice)).toContain(
      `${figure("R$ 960,00", "2 recibos")}<div class="sheet table">`,
    );
    expect(await mainAt(jobAt("cozinha"), twice)).toContain(
      `<tbody role="rowgroup">${proposedRow(contents.gravel)}${proposedRow(contents.quote)}</tbody>` +
        foot("2 recibos", "R$ 960,00"),
    );
  });

  it("takes an undone item out of its job, counting it as waiting again, and the job out when nothing else names it", async () => {
    const both = taken(taken(proposed(), gravelId(), "confirm"), quoteId(), "confirm");
    const undone = taken(both, gravelId(), "undo");
    const main = await mainAt(jobAt("cozinha"), undone);

    expect(main).toContain(
      `${figure("R$ 480,00", "1 recibo")}${waitingLine("1 recibo lido desta obra espera sua decisão.")}` +
        `<div class="sheet table"><table class="items" role="table">${head}<tbody role="rowgroup">` +
        `${proposedRow(contents.quote)}</tbody>`,
    );
    expect((await ask(jobAt("cozinha"), taken(undone, quoteId(), "undo"))).status).toBe(404);
  });

  it("links from the line of a confirmation just made, before Desfazer, to the job's page", async () => {
    const once = taken(proposed(), gravelId(), "confirm");
    const main = await mainAt(`/conferir?tipo=itens&feito=${codeOf(gravelId())}`, once);

    expect(main).toMatch(
      new RegExp(
        '<div class="done-line" role="status"><span>Decidido: Registrar.</span> <a href="[^"]*">[^<]*</a> ' +
          `${toJob}<form class="undo" `,
      ),
    );
  });

  it("links from a confirmed item's decided page, under how it was decided, to the job's page", async () => {
    const once = taken(proposed(), gravelId(), "confirm");
    const main = await mainAt(`/conferir/${codeOf(gravelId())}?tipo=decididas`, once);

    expect(main).toContain(
      `<p class="decided-line">Já decidida: confirmada em 10/12/2026 às 14:05</p><p class="to-job-line">${toJob}</p>` +
        '<form class="undo" ',
    );
  });

  it("links from neither once undone, rejected or left for later, nor when the item is not in the ledger", async () => {
    const once = taken(proposed(), gravelId(), "confirm");
    const away: Records = { ...once, ledger: { ...once.ledger, items: [] } };
    const rejected = taken(proposed(), gravelId(), "reject");
    const rejectedHeld: Records = { ...rejected, ledger: ledgerOf([], [], [], [proposedItem(contents.gravel)]) };
    const cases = [
      taken(once, gravelId(), "undo"),
      away,
      rejected,
      rejectedHeld,
      taken(proposed(), gravelId(), "defer"),
    ];
    for (const records of cases) {
      for (const address of [`/conferir?feito=${codeOf(gravelId())}`, `/conferir/${codeOf(gravelId())}`]) {
        expect(await mainAt(address, records)).not.toContain("Ver na obra");
      }
    }
  });

  it("links to the job of the item as the ledger keeps it, by the code of its name", async () => {
    const once = taken(proposed(), gravelId(), "confirm");
    const moved: Item = { ...proposedItem(contents.gravel), job: "Obra & Cia / 2" };
    const records: Records = { ...once, ledger: ledgerOf([], [], [], [moved]) };

    expect(await mainAt(`/conferir/${codeOf(gravelId())}`, records)).toContain(
      `<a class="to-job" href="${jobAt("Obra & Cia / 2")}">Ver na obra</a>`,
    );
    expect((await ask(jobAt("Obra & Cia / 2"), records)).status).toBe(200);
  });
});

describe("accept-item-seen-in-job: the link to the job is drawn as the line and the decided page draw their actions", () => {
  it("draws Ver na obra in white in the line of what was decided, and under how a proposal was decided as Desfazer is", () => {
    const sheet = stylesheet();

    expect(sheet).toContain("\n.done-line .to-job { color: #fff; font-weight: 600; }");
    expect(sheet).toContain("\n.q-detail .undo, .q-detail .undo-none, .q-detail .to-job-line { margin: -16px 0 0; }");
    expect(sheet).toContain("\n.to-job-line { font-size: 14px; font-weight: 500; }");
  });
});

/** The kitchen's sand, recorded from its own receipt, which nothing says was paid. */
const sandItem = () => proposedItem(contents.sand, { id: "item:sand", amount: reais(320), description: "Areia média" });

/** The street with the gravel paid by the PIX to the depot of 15 January, as the owner said it, beside `items`. */
const gravelPaidBeside = (items: readonly Item[] = [sandItem()]) => paidStreet("pix-depot", items);

/** The line under an item's description that says who paid it, its words `inside`. */
const paidBy = (inside: string) => `<span class="paid">${inside}</span>`;

/** The words that say who paid an item, as a link to the payment on the receipt's page. */
const toGravel = (words: string) => `<a href="/documentos/${contents.gravel}#no-banco">${words}</a>`;

describe("accept-job-own-side: a job's page shows the money as the business's own side sees it, unless a business is named", () => {
  it("counts under Pago a fornecedores e equipe, with no business named, a payment the owner said from a receipt's page", async () => {
    const main = await mainAt(jobAt("cozinha"), gravelPaidBeside());

    expect(main).toContain(
      `<main id="conteudo">${back}<h1>cozinha</h1>` +
        view(
          "R$ 0,00",
          "",
          "R$ 480,00",
          `<div><dt>A identificar</dt><dd>${amountOf("R$ 480,00")}</dd></div>`,
          "Custos registrados até agora.",
        ),
    );
  });

  it("counts under Recebido one the owner said came in for a receipt", async () => {
    const main = await mainAt(jobAt("cozinha"), paidStreet("from-market"));

    expect(main).toContain(
      view(
        "R$ 480,00",
        `<div><dt>A identificar</dt><dd>${amountOf("R$ 480,00")}</dd></div>`,
        "R$ 0,00",
        "",
        "Cobertura dos custos ainda não informada.",
      ),
    );
  });

  it("still shows the job as the business named sees it: nothing, when nothing is recorded for it, though the own side paid", async () => {
    expect(await mainAt(jobAt("cozinha"), gravelPaidBeside(), "contractor")).toContain(
      '<h1>cozinha</h1><section class="job-items">',
    );
  });

  it("shows no figure, not even a zero, while nothing of the job is recorded for the side viewed, and starts at the receipts", async () => {
    const elsewhere: Records = {
      ...kitchen(),
      ledger: ledgerOf(
        [paid("other-job", 100, { payer: ownSide, job: "banheiro" }), paid("others", 100, { job: "cozinha" })],
        [owed("owed", 100, { job: "cozinha" })],
        [],
        kitchen().ledger.items,
      ),
    };

    for (const records of [kitchen(), elsewhere]) {
      const main = await mainAt(jobAt("cozinha"), records);

      expect(main).toMatch(
        /^<main id="conteudo"><a class="back" href="\/obras">Obras<\/a><h1>cozinha<\/h1><section class="job-items">/,
      );
      expect(main).not.toMatch(/R\$ <\/span>0,00|Recebido|Pago a fornecedores|Adiantamentos/);
    }
  });

  it("shows all three, zeros included, once one payment or one obligation of the job names the side viewed", async () => {
    const own = (fields: Partial<Payment>) => ({
      ...kitchen(),
      ledger: ledgerOf([paid("p", 100, { job: "cozinha", ...fields })], [], [], kitchen().ledger.items),
    });
    const owing = (fields: Partial<Obligation>) => ({
      ...kitchen(),
      ledger: ledgerOf([], [owed("o", 100, { job: "cozinha", ...fields })], [], kitchen().ledger.items),
    });

    expect(await mainAt(jobAt("cozinha"), own({ payer: ownSide }))).toContain(
      view(
        "R$ 0,00",
        "",
        "R$ 100,00",
        `<div><dt>A identificar</dt><dd>${amountOf("R$ 100,00")}</dd></div>`,
        "Custos registrados até agora.",
      ),
    );
    for (const records of [own({ receiver: ownSide }), owing({ debtor: ownSide }), owing({ creditor: ownSide })]) {
      expect(await mainAt(jobAt("cozinha"), records)).toContain(`<h1>cozinha</h1><div class="figures">`);
    }
    expect(await mainAt(jobAt("cozinha"), owing({ creditor: ownSide }))).toContain(
      `<h1>cozinha</h1>${nothingMoved}<section class="job-agreements"><h2 class="section-title">Combinados</h2>`,
    );
    expect(await mainAt(jobAt("cozinha"), own({ payer: "contractor", receiver: "client" }), "contractor")).toContain(
      `<h1>cozinha</h1><div class="figures">`,
    );
  });
});

describe("accept-job-paid-receipts: a job's receipts say who paid them, and the business's paid figure", () => {
  it("says under a receipt the business paid, linking to the payment on its document's page, that it did and on which day", async () => {
    const main = await mainAt(jobAt("cozinha"), gravelPaidBeside());

    expect(main).toContain(
      `<td class="desc" role="cell">Brita 2 m³${paidBy(toGravel("Pago por você em 15/01/2026"))}</td>`,
    );
    expect(main).toContain('<td class="desc" role="cell">Areia média</td>');
  });

  it("names a payer recorded as a person, linking to their page, and says only that it was paid when the payer is no one recorded", async () => {
    const market = await mainAt(jobAt("cozinha"), paidStreet("from-market"));
    const records = gravelPaidBeside([]);
    const payment = records.ledger.payments[0] as Payment;
    const gone = { ...records, ledger: { ...records.ledger, payments: [{ ...payment, payer: "person:gone" }] } };
    const marketPage = `/pessoas/${codeOf(`p:person:${JSON.stringify({ kind: "name", value: "mercado central" })}`)}`;

    expect(market).toContain(
      `Brita 2 m³${paidBy(`Pago por <a href="${marketPage}">Mercado Central</a> em 14/01/2026`)}</td>`,
    );
    expect(await mainAt(jobAt("cozinha"), gone)).toContain(`Brita 2 m³${paidBy(toGravel("Pago em 15/01/2026"))}</td>`);
  });

  it("leaves the day out when the payment has no movement the bank keeps", async () => {
    const records = gravelPaidBeside([]);
    const unlinked = { ...records, ledger: { ...records.ledger, bankEvidence: [] } };

    expect(await mainAt(jobAt("cozinha"), unlinked)).toContain(`Brita 2 m³${paidBy(toGravel("Pago por você"))}</td>`);
  });

  it("draws the line as a fact, in the text's colour, small, with the check mark", async () => {
    const sheet = stylesheet();

    expect(String((await ask(jobAt("cozinha"), gravelPaidBeside())).body)).toContain(
      '<span class="paid"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<circle cx="12" cy="12" r="8.5"/><path d="m8.2 12.3 2.7 2.7 5-5.2"/></svg><a href=',
    );
    expect(sheet).toContain("\nspan.paid { display: block; margin-top: 2px; font-size: 12px; color: var(--ink); }");
    expect(sheet).toContain("\nspan.paid .ic {");
    expect(sheet).toContain("\n.paid-count { margin-top: 2px; font-size: 13px; color: var(--ink); }");
  });

  it("says under the count what the business paid of the receipts, and how many, in the singular too", async () => {
    const one = await mainAt(jobAt("cozinha"), gravelPaidBeside());

    expect(one).toContain(
      `<p class="count">2 recibos</p><p class="paid-count">${amountOf("R$ 480,00")} pagos por você, em 1 recibo</p>`,
    );
    const two = ledgerOf([], [], [], [proposedItem(contents.gravel), sandItem()]);
    const records = gravelPaidBeside();
    const both: Records = {
      ...records,
      ledger: {
        ...records.ledger,
        items: two.items,
        payments: [...records.ledger.payments, paid("sand-paid", 2020, { payer: ownSide, documents: [contents.sand] })],
      },
    };
    expect(await mainAt(jobAt("cozinha"), both)).toContain(
      `<p class="count">2 recibos</p><p class="paid-count">${amountOf("R$ 800,00")} pagos por você, em 2 recibos</p>`,
    );
  });

  it("leaves that line out when the business paid none, though someone else paid one", async () => {
    expect(await mainAt(jobAt("cozinha"), kitchen())).not.toContain("paid-count");
    expect(await mainAt(jobAt("cozinha"), paidStreet("from-market", [sandItem()]))).not.toContain("paid-count");
  });

  it("says the receipts do not say who paid while none has a payment, that those without one do not when some have, and nothing of it when all have", async () => {
    const shows = "O que os recibos confirmados mostram que foi comprado para esta obra.";

    expect(await mainAt(jobAt("cozinha"), kitchen())).toContain(`<p class="note">${shows} Não dizem quem pagou.</p>`);
    expect(await mainAt(jobAt("cozinha"), paidStreet("from-market", [sandItem()]))).toContain(
      `<p class="note">${shows} Os recibos sem pagamento ligado não dizem quem pagou.</p>`,
    );
    expect(await mainAt(jobAt("cozinha"), gravelPaidBeside([]))).toContain(`<p class="note">${shows}</p></div></div>`);
  });

  it("links only to the application's own pages, the document's section and the payer's page, which answer", async () => {
    const records = paidStreet("from-market");
    const main = await mainAt(jobAt("cozinha"), records);
    const links = [...main.matchAll(/<span class="paid">.*?<\/span>/g)].flatMap(([line]) =>
      [...line.matchAll(/href="([^"]+)"/g)].map((match) => match[1] ?? ""),
    );

    expect(links).toHaveLength(1);
    for (const address of [...links, `/documentos/${contents.gravel}`]) {
      const [path = "", query = ""] = address.split(/(?=[?#])/);
      expect((await ask(`${path}${query.startsWith("?") ? query : ""}`, records)).status).toBe(200);
    }
  });
});

describe("accept-pages-show-text-as-text: who paid a receipt is shown on a job's page as text", () => {
  it("writes the name of the person who paid as text, whatever it holds", async () => {
    const records = paidStreet("from-market");
    const payer = (records.ledger.payments[0] as Payment).payer;
    const people = records.people.map((each) =>
      each.id === payer ? { ...each, name: '<b>"Mercado" & Cia</b>' } : each,
    );

    expect(await mainAt(jobAt("cozinha"), { ...records, people })).toContain(
      '">&lt;b&gt;&quot;Mercado&quot; &amp; Cia&lt;/b&gt;</a> em 14/01/2026</span>',
    );
  });
});
