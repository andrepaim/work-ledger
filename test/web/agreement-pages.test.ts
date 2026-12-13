import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ownSide } from "../../src/core/ledger.ts";
import { paymentsTold, tellPayment } from "../../src/core/notice-asks.ts";
import { decide, suggest } from "../../src/core/proposals.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { respond } from "../../src/web/respond.ts";
import { noticeBooks, proofFile } from "../core/notice-support.ts";
import { appearancesIn, contractor, told } from "../core/reimbursement-support.ts";
import { accepted, allocation, ledgerOf, owed, paid } from "../core/support.ts";
import { codeOf, holding, keys, mainOf } from "./support.ts";

const path = (id: string) => `/combinados/${codeOf(id)}`;
const receive = "/combinados";
const pay = "/combinados?lado=pagar";
const person = `/pessoas/${codeOf(`p:${contractor.id}`)}`;
const kitchen = `/obras/${codeOf("cozinha")}`;
const value = (n: string) => `<span class="amt"><span class="cur">R$ </span>${n}</span>`;
const tag = '<span class="tag">Único</span>';
const head =
  '<div class="head"><h1>Combinados</h1><a class="btn primary" href="/combinados?novo=1">Novo combinado</a></div>' +
  '<p class="lead">Tudo o que foi combinado com clientes e fornecedores.</p>';
const chips = (incoming: number, outgoing: number, out = false) =>
  '<div class="chips" role="group" aria-label="Filtrar combinados">' +
  `<a href="/combinados"${out ? "" : ' aria-current="true"'}>A receber<span class="n">${incoming}</span></a>` +
  `<a href="/combinados?lado=pagar"${out ? ' aria-current="true"' : ""}>A pagar<span class="n">${outgoing}</span></a></div>`;
const progress = (total: number, settled: number) =>
  `<progress aria-hidden="true" max="${total}" value="${settled}"></progress>`;

function records(): Records {
  const incoming = { job: "cozinha", debtor: contractor.id, creditor: ownSide };
  const partial = owed("parcial", 5000, incoming);
  const full = owed("quitado", 250, incoming);
  const outgoing = owed("serviço", 1200, {
    job: "banheiro",
    debtor: ownSide,
    creditor: "unknown-id",
    purpose: { kind: "service" },
  });
  const unrelated = owed("invisível", 99, { job: "fora" });
  const payment = paid("transferência", 2250, { job: "cozinha", payer: contractor.id, receiver: ownSide });
  const ledger = ledgerOf(
    [payment],
    [partial, full, outgoing, unrelated],
    [allocation(payment, partial, 2000), allocation(payment, full, 250)],
  );
  return { ...emptyRecords, ledger, people: [contractor] };
}

async function get(address: string, books: Records = records(), status = 200) {
  const [path = "", query = ""] = address.split(/(?=\?)/);
  const answer = await respond(
    books,
    { business: undefined, file: holding({}), keys, today: "2026-12-11" },
    { method: "GET", path, query },
  );
  expect([address, answer.status]).toEqual([address, status]);
  const html = String(answer.body);
  if (status === 200) expect(html).toContain('<a href="/combinados" aria-current="page">');
  return mainOf(html);
}

describe("accept-agreement-list: Combinados shows the business's own agreements, one direction at a time", () => {
  it("lists receivables newest first, with both counts, links, allocated progress, balance and status", async () => {
    const page = await get(receive);
    expect(page).toBe(
      '<main id="conteudo">' +
        head +
        chips(2, 1) +
        '<div class="sheet table"><table class="deals" role="table"><thead role="rowgroup"><tr role="row">' +
        '<th role="columnheader">Combinado</th><th role="columnheader">Pessoa</th><th role="columnheader">Recebido</th>' +
        '<th role="columnheader" class="num">Em aberto</th><th role="columnheader">Situação</th></tr></thead><tbody role="rowgroup">' +
        '<tr role="row"><td role="cell">' +
        `<a class="deal-name" href="${path("quitado")}">cozinha</a>${tag}</td>` +
        `<td role="cell"><span class="agreed-with">com <a href="${person}">Joana Empreiteira</a></span></td>` +
        `<td role="cell" class="paid-part">R$ 250,00 de R$ 250,00${progress(25000, 25000)}</td>` +
        `<td role="cell" class="num">${value("0,00")}</td><td role="cell">Quitado</td></tr>` +
        '<tr role="row"><td role="cell">' +
        `<a class="deal-name" href="${path("parcial")}">cozinha</a>${tag}</td>` +
        `<td role="cell"><span class="agreed-with">com <a href="${person}">Joana Empreiteira</a></span></td>` +
        `<td role="cell" class="paid-part">R$ 2.000,00 de R$ 5.000,00${progress(500000, 200000)}</td>` +
        `<td role="cell" class="num">${value("3.000,00")}</td><td role="cell">Parcial</td></tr></tbody></table></div></main>`,
    );
  });
  it("shows payables only, leaves a missing person unnamed, and gives the unpaid amount", async () => {
    const page = await get(pay);
    expect(page).toContain(head + chips(2, 1, true));
    expect(page).toContain('<th role="columnheader">Pago</th>');
    expect(page).toContain(`href="${path("serviço")}">banheiro</a>${tag}`);
    expect(page).toContain("com alguém que não está registrado");
    expect(page).toContain(`R$ 0,00 de R$ 1.200,00${progress(120000, 0)}`);
    expect(page).toContain(`${value("1.200,00")}</td><td role="cell">Em aberto</td>`);
    expect(page).not.toMatch(/cozinha|fora|unknown-id/);
  });
  it("uses the first lado and defaults to A receber for anything except pagar", async () => {
    expect(await get(`${pay}&lado=receber`)).toEqual(await get(pay));
    expect(await get(`${receive}?lado=outro&lado=pagar`)).toEqual(await get(receive));
    expect(await get(`${receive}?tipo=pagar`)).toEqual(await get(receive));
  });
  it("explains where to record an agreement for each empty side", async () => {
    for (const [address, label, out] of [
      [receive, "a receber", false],
      [pay, "a pagar", true],
    ] as const) {
      expect(await get(address, emptyRecords)).toBe(
        '<main id="conteudo">' +
          head +
          chips(0, 0, out) +
          `<p class="sheet empty">Nenhum combinado ${label}. Para registrar um, escolha a pessoa em <a href="/pessoas">Pessoas</a>.</p></main>`,
      );
    }
  });
});

describe("accept-agreement-page: one agreement links to its person, job and the evidence of what has been paid", () => {
  it("shows the part of each payment put towards the agreement and what is left", async () => {
    const page = await get(path("parcial"));
    expect(page).toBe(
      '<main id="conteudo"><a class="back" href="/combinados">Combinados</a>' +
        `<h1>cozinha</h1><p class="lead deal-about">${tag} A receber <span class="agreed-with">com <a href="${person}">Joana Empreiteira</a></span></p>` +
        `<div class="figures"><section class="sheet"><h2>Combinado</h2><p class="figure">${value("5.000,00")}</p></section>` +
        `<section class="sheet"><h2>Recebido</h2><p class="figure">${value("2.000,00")}</p></section>` +
        `<section class="sheet"><h2>Em aberto</h2><p class="figure">${value("3.000,00")}</p></section></div>` +
        `<p class="deal-state">Parcial${progress(500000, 200000)}</p>` +
        '<section class="sheet deal-payments"><h2>Pagamentos</h2><ul class="settled-lines"><li>R$ 2.000,00 de um pagamento de R$ 2.250,00</li></ul></section>' +
        `<p class="after">Obra · <a class="agreed-job" href="${kitchen}">cozinha</a></p></main>`,
    );
    expect(await get(path("quitado"))).toContain(`Quitado${progress(25000, 25000)}`);
  });
  it("returns to A pagar for a payable and shows no invented payment or person", async () => {
    const page = await get(path("serviço"));
    expect(page).toContain(`<a class="back" href="${pay}">Combinados</a>`);
    expect(page).toContain('A pagar <span class="agreed-with">com alguém que não está registrado');
    expect(page).toContain(`<h2>Pago</h2><p class="figure">${value("0,00")}`);
    expect(page).toContain('<p class="muted">Nenhum pagamento ligado a este combinado.</p>');
    expect(page).not.toContain("unknown-id");
  });
  it("lists all shares in payment order, regardless of when they were allocated", async () => {
    const before = records();
    const { ledger } = before;
    const partial = ledger.obligations[0];
    if (!partial) throw new Error("missing test agreement");
    const second = paid("second", 3000, { job: partial.job, payer: contractor.id, receiver: ownSide });
    const after = {
      ...before,
      ledger: {
        ...ledger,
        payments: [...ledger.payments, second],
        allocations: [allocation(second, partial, 3000), ...ledger.allocations],
      },
    };
    const page = await get(path("parcial"), after);
    expect(page).toContain(`Quitado${progress(500000, 500000)}`);
    expect(page).toContain(
      '<ul class="settled-lines"><li>R$ 2.000,00 de um pagamento de R$ 2.250,00</li><li>R$ 3.000,00</li></ul>',
    );
  });
  it("drops withdrawn allocations and redraws both list and detail from the remaining ones", async () => {
    const books = records();
    const ledger = { ...books.ledger, withdrawals: ["transferência-to-parcial"] };
    const after = { ...books, ledger };
    expect(await get(receive, after)).toContain(progress(500000, 0));
    expect(await get(path("parcial"), after)).toContain("Nenhum pagamento ligado");
    expect(await get(path("quitado"), after)).toContain("R$ 250,00 de um pagamento de R$ 2.250,00");
  });
  it("links only the decision that actually allocated this share, including a correction", async () => {
    const before = records();
    const { allocations } = before.ledger;
    const [partial, full] = allocations;
    if (!partial || !full) throw new Error("missing test shares");
    const initial = { ...before, ledger: { ...before.ledger, allocations: [] } };
    const change = { kind: "allocate", allocation: partial } as const;
    const waiting = accepted(suggest(initial, { id: "waiting", changes: [change] }));
    const suggested = accepted(suggest(waiting, { id: "paid", changes: [change] }));
    const corrected = accepted(
      decide(suggested, {
        action: "correct",
        id: "correction",
        proposal: "paid",
        expectedVersion: 1,
        author: "owner",
        at: "2026-12-11T13:00:00.000Z",
        changes: [{ kind: "allocate", allocation: full }],
      }),
    );
    const final = accepted(suggest(corrected, { id: "part", changes: [change] }));
    const books = {
      ...before,
      ...accepted(
        decide(final, {
          action: "confirm",
          id: "confirmation",
          proposal: "part",
          expectedVersion: 1,
          author: "owner",
          at: "2026-12-11T13:01:00.000Z",
        }),
      ),
    };
    for (const [id, decision] of [
      ["quitado", "paid"],
      ["parcial", "part"],
    ] as const) {
      expect(await get(path(id), books)).toContain(
        ` · <a href="/conferir/${codeOf(decision)}?tipo=decididas">Ver a decisão</a>`,
      );
    }
  });
  it("titles the detail with the job name", async () => {
    const answer = await respond(
      records(),
      { business: undefined, file: holding({}), keys, today: "2026-12-11" },
      { method: "GET", path: path("parcial"), query: "" },
    );
    expect(answer.body).toContain("<title>cozinha · Combinados · Work Ledger</title>");
    expect(answer.body).toContain('<path d="m15 6-6 6 6 6"/></svg>Combinados</a>');
  });
  it("shows each reimbursement's name and the matching share of a single payment, its proof and decision", async () => {
    const books = noticeBooks();
    const [payment] = paymentsTold(books, appearancesIn(books), told);
    if (!payment) throw new Error("no payment");
    const after = {
      ...emptyRecords,
      ...books,
      ...accepted(
        tellPayment(books, payment, { request: "pedido-1", author: "owner", at: "2026-12-11T13:00:00.000Z" }),
      ),
    };
    const page = await get(path("reimbursement:gravel"), after);
    expect(await get(pay, after)).toContain("reembolso de Brita 2 m³");
    expect(page).toContain("reembolso de Brita 2 m³");
    expect(page).toContain("25/10/2026 · R$ 176,79 de um pagamento de R$ 400,00");
    expect(page).toContain(`<a href="/documentos/${proofFile}#no-banco">Comprovante de pagamento`);
    expect(page).toContain(` · <a href="/conferir/${codeOf("told:pedido-1")}?tipo=decididas">Ver a decisão</a>`);
    expect(page).not.toMatch(/Areia média|95,00/);
  });
  it.each([
    "/combinados/",
    path("invisível"),
    path("unknown"),
    "/combinados/parcial",
    path("parcial").toUpperCase(),
    `${path("parcial")}/extra`,
  ])("returns 404 for %s", async (address) => {
    await get(address, records(), 404);
  });
  it("accept-no-raw-ids-on-screen: keeps free text as text in both pages, and private ids out of links", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string({ maxLength: 25 }), async (text) => {
        const name = `<i>Loja & ${text}</i>`;
        const job = `<b>Serviço "${text}"</b>`;
        const id = `private-agreement:${text}`;
        const books = {
          ...emptyRecords,
          people: [{ ...contractor, name }],
          ledger: ledgerOf([], [owed(id, 100, { debtor: contractor.id, creditor: ownSide, job })]),
        };
        for (const address of [receive, path(id)]) {
          const page = await get(address, books);
          expect(page).toContain("&lt;i&gt;Loja &amp; ");
          expect(page).toContain("&lt;b&gt;Serviço &quot;");
          expect(page).not.toMatch(/<i>|<b>|private-agreement|person:contractor/);
        }
      }),
    );
  });
});
