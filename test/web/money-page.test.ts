import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Bank, type Movement, recordImport } from "../../src/core/bank.ts";
import { isDay, jobTimeZone } from "../../src/core/days.ts";
import { centavos, sum } from "../../src/core/money.ts";
import { moneyMoved } from "../../src/core/money-moved.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { amount, signedAmount } from "../../src/web/markup.ts";
import { type MoneyFilter, moneyQueryOf } from "../../src/web/money-query.ts";
import { respond } from "../../src/web/respond.ts";
import { readFile } from "../core/reading-support.ts";
import { accepted, nothingSaid, pendingCard, reading, saturdayMovements, weekMovements } from "../core/support.ts";
import {
  bankOf,
  cardSide,
  invented,
  invested,
  lateFriday,
  recordsWith,
  someMovements,
  someQuery,
  week,
} from "./money-support.ts";
import { amountOf, contents, keys, mainOf, readingOf, readKind } from "./support.ts";

// The money page of the invented week, served as the application serves it. The day given as today is the invented
// Saturday unless a test says otherwise. Every movement here is invented.

const saturday = "2026-01-10";
const noFile = async () => ({ ok: false, refusal: "no files here" }) as const;

/** The whole page answered for the money page's address with `query`, checked to answer 200 as a page. */
async function wholePage(query: string, records: Records = recordsWith(week()), today = saturday): Promise<string> {
  const answer = await respond(
    records,
    { business: undefined, file: noFile, today, keys },
    { method: "GET", path: "/dinheiro", query },
  );
  expect(answer).toMatchObject({ status: 200, type: "text/html; charset=utf-8" });
  return String(answer.body);
}

/** What the money page with `query` holds in its `main` element, without icons. */
async function pageAt(query: string, bank: Bank = week(), today = saturday): Promise<string> {
  return mainOf(await wholePage(query, recordsWith(bank), today));
}

const theWeek = "?de=2026-01-05&ate=2026-01-11";

/** An amount as the page writes it in a column, with its sign: `+` for money in, `−` for money out. */
const plus = (written: string) => `<span class="amt">+<span class="cur">R$ </span>${written}</span>`;
const minus = (written: string) => `<span class="amt">−<span class="cur">R$ </span>${written}</span>`;

const badge =
  '<span class="badge bank"><svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><circle cx="6" cy="6" ' +
  'r="6"/><path d="M3.4 6.2 5.1 7.9 8.7 4.3"/></svg>No banco</span>';

const nobody = '<span class="muted">—</span>';
const card = '<span class="tag">No cartão</span>';
const own = (why: string) => `<span class="tag">Entre suas contas</span> <span class="why">${why}</span>`;

/** A row of the table, as the page writes it. */
function rowOf(fields: {
  readonly when: string;
  readonly who?: string;
  readonly description: string;
  readonly bank?: string;
  readonly in?: string;
  readonly out?: string;
  readonly counts?: boolean;
  readonly what?: string;
  readonly aside?: string;
}): string {
  const { when, who = nobody, description, bank, counts = true, what = "", aside = "" } = fields;
  const [day, time] = when.split(" ");
  const column = counts ? "num" : "num own";
  return (
    `<tr role="row"><td class="date" role="cell">${day} <span class="time">${time}</span></td>` +
    `<td class="who" role="cell">${who}</td><td class="desc" role="cell">${description}` +
    `${bank === undefined ? "" : `<span class="bank-text">${bank}</span>`}${aside}</td>` +
    `<td class="${column}" role="cell">${fields.in ?? ""}</td><td class="${column}" role="cell">${fields.out ?? ""}</td>` +
    `<td class="what" role="cell">${what}</td><td class="src" role="cell">${badge}</td></tr>`
  );
}

/** The rows of the invented week, newest first. */
const weekRows = {
  fuel: rowOf({
    when: "10/01/2026 07:20",
    description: "Posto Inventado",
    bank: "POSTO INVENTADO",
    out: minus("45,00"),
    what: card,
  }),
  toSavings: rowOf({
    when: "10/01/2026 06:00",
    description: "Transferência para a poupança inventada",
    bank: "TRANSF MESMA TITULARIDADE INVENTADA",
    out: minus("500,00"),
    counts: false,
    what: own("transferência, segundo o Saldo"),
  }),
  cardBill: rowOf({
    when: "10/01/2026 05:45",
    description: "Pagamento da fatura do cartão inventado",
    bank: "PAGAMENTO FATURA CARTAO INVENTADO",
    out: minus("300,00"),
    counts: false,
    what: own("fatura do cartão"),
  }),
  redemption: rowOf({
    when: "10/01/2026 05:30",
    description: "Resgate de aplicação inventada",
    bank: "RESGATE APLICACAO INVENTADA",
    in: plus("1.000,00"),
    counts: false,
    what: own("resgate de aplicação"),
  }),
  bill: rowOf({
    when: "09/01/2026 18:05",
    description: "Pagamento de boleto inventado",
    bank: "PAGAMENTO DE BOLETO INVENTADO",
    out: minus("89,90"),
  }),
  stage: rowOf({
    when: "09/01/2026 14:52",
    who: "Cliente Inventado",
    description: "Etapa 1 da cozinha",
    bank: "PIX RECEBIDO CLIENTE INVENTADO",
    in: plus("5.000,00"),
  }),
  transfer: rowOf({
    when: "09/01/2026 14:40",
    who: "Cliente Inventado",
    description: "Pix recebido de Cliente Inventado",
    bank: "PIX RECEBIDO CLIENTE INVENTADO",
    in: plus("800,00"),
  }),
};

const head =
  '<thead role="rowgroup"><tr role="row"><th role="columnheader">Data</th><th role="columnheader">Quem</th>' +
  '<th role="columnheader">Descrição</th><th class="num" role="columnheader">Entrou</th>' +
  '<th class="num" role="columnheader">Saiu</th><th role="columnheader">O que é</th>' +
  '<th role="columnheader"><span class="sr-only">Origem</span></th></tr></thead>';

/** The table of `rows`, with its foot row. */
const tableOf = (rows: readonly string[], foot: string) =>
  `<div class="sheet table"><table class="money" role="table">${head}<tbody role="rowgroup">${rows.join("")}</tbody>` +
  `${foot}</table></div>`;

/**
 * The foot row: what it says, then the sums in and out, each when it is not zero with the word that names it on a
 * phone, drawn as `column` draws them.
 */
const footOf = (words: string, sums: { readonly in?: string; readonly out?: string }, column = "num") =>
  `<tfoot role="rowgroup"><tr role="row"><td colspan="3" role="cell">${words}</td>` +
  `<td class="${column}" role="cell">${sums.in === undefined ? "" : `<span class="word">entrou </span>${sums.in}`}</td>` +
  `<td class="${column}" role="cell">${sums.out === undefined ? "" : `<span class="word">saiu </span>${sums.out}`}</td>` +
  '<td colspan="2" role="cell"></td></tr></tfoot>';

/** The two figures. */
const figuresOf = (moneyIn: string, countIn: string, moneyOut: string, countOut: string) =>
  `<div class="figures two"><section class="sheet"><h2>Entrou</h2><p class="figure">${amountOf(moneyIn)}</p>` +
  `<p class="count">${countIn}</p></section><section class="sheet"><h2>Saiu</h2>` +
  `<p class="figure">${amountOf(moneyOut)}</p><p class="count">${countOut}</p></section></div>`;

/** The period control, `current` marked, its links keeping `filter`, written as it is in an address. */
const control = (current: string, filter = "") =>
  '<div class="seg" role="group" aria-label="Período">' +
  [
    ["dia", "Dia"],
    ["semana", "Semana"],
    ["15dias", "15 dias"],
    ["mes", "Mês"],
    ["total", "Total"],
    ["outro", "Outro"],
  ]
    .map(
      ([choice, label]) =>
        `<a href="/dinheiro?periodo=${choice}${filter}"${choice === current ? ' aria-current="true"' : ""}>${label}</a>`,
    )
    .join("") +
  "</div>";

/** The tbody of `page`, or nothing when it has no table. */
const bodyOf = (page: string) => /<tbody role="rowgroup">(.*)<\/tbody>/.exec(page)?.[1];

/** Every address the page links to, its entities read back. */
const linksIn = (page: string) =>
  [...page.matchAll(/ href="([^"]*)"/g)].map((match) => String(match[1]).replaceAll("&amp;", "&"));

describe("accept-money-screen: the page lists the period's movements and says what came in and went out", () => {
  it("answers at /dinheiro, titled Dinheiro, in the shell with Dinheiro marked as the current screen", async () => {
    const page = await wholePage(theWeek);

    expect(page).toContain("<title>Dinheiro · Work Ledger</title>");
    expect(page).toMatch(/<a href="\/dinheiro" aria-current="page">.*Dinheiro<\/a>/);
    expect(mainOf(page)).toMatch(/^<main id="conteudo"><div class="head has-period"><h1>Dinheiro<\/h1>/);
  });

  it("lists the week's movements newest first, with day and time in São Paulo, who, the descriptions, the amount with its sign in its column, what each is and the No banco badge", async () => {
    expect(await pageAt(theWeek)).toContain(
      tableOf(
        Object.values(weekRows),
        footOf("Total que conta, 4 movimentos", { in: plus("5.800,00"), out: minus("134,90") }),
      ),
    );
  });

  it("shows, in this order, the head, the two figures, the line of the owner's accounts, the filters and the table", async () => {
    const days = "?de=2026-01-05&amp;ate=2026-01-11";
    expect(await pageAt(theWeek)).toBe(
      `<main id="conteudo"><div class="head has-period"><h1>Dinheiro</h1><div class="period">${control("outro")}` +
        '<p class="range">05/01 a 11/01/2026</p><form class="dates" method="get" action="/dinheiro"><label>De ' +
        '<input class="input" type="date" name="de" value="2026-01-05"></label><label>Até <input class="input" ' +
        'type="date" name="ate" value="2026-01-11"></label><button class="btn" type="submit">Ver</button></form>' +
        `</div></div><nav class="money-tabs" aria-label="Visões de Dinheiro"><a href="/dinheiro${days}" aria-current="true">Movimentos</a>` +
        `<a href="/dinheiro${days}&amp;lado=receber">A receber</a><a href="/dinheiro${days}&amp;lado=pagar">A pagar</a></nav>` +
        `${figuresOf("R$ 5.800,00", "2 movimentos", "R$ 134,90", "2 movimentos")}` +
        `<p class="line">3 movimentos entre suas contas ficam fora dessas somas: ${amountOf("R$ 1.000,00")} entraram ` +
        `e ${amountOf("R$ 800,00")} saíram. <a href="/dinheiro${days}&amp;filtro=suas-contas">Ver</a></p>` +
        '<div class="chips" role="group" aria-label="Filtrar movimentos">' +
        `<a href="/dinheiro${days}" aria-current="true">Tudo</a>` +
        `<a href="/dinheiro${days}&amp;filtro=sem-explicacao">Sem explicação</a>` +
        `<a href="/dinheiro${days}&amp;filtro=sugeridos">Sugeridos</a>` +
        `<a href="/dinheiro${days}&amp;filtro=entradas">Entradas</a>` +
        `<a href="/dinheiro${days}&amp;filtro=saidas">Saídas</a>` +
        `<a href="/dinheiro${days}&amp;filtro=suas-contas">Entre suas contas</a>` +
        `<a href="/dinheiro${days}&amp;filtro=cartao">No cartão</a></div>` +
        tableOf(
          Object.values(weekRows),
          footOf("Total que conta, 4 movimentos", { in: plus("5.800,00"), out: minus("134,90") }),
        ) +
        "</main>",
    );
  });

  it("puts a movement late in the evening in São Paulo on its São Paulo day, at its São Paulo time", async () => {
    const bank = bankOf([...weekMovements(), lateFriday()]);
    const late = rowOf({
      when: "09/01/2026 22:30",
      who: "Cliente Noturno",
      description: "Pix recebido à noite",
      bank: "PIX RECEBIDO CLIENTE NOTURNO",
      in: plus("150,00"),
    });

    expect(bodyOf(await pageAt("?periodo=dia", bank, "2026-01-09"))).toBe(
      `${late}${weekRows.bill}${weekRows.stage}${weekRows.transfer}`,
    );
    expect(bodyOf(await pageAt("?periodo=dia", bank, saturday))).not.toContain("Cliente Noturno");
  });

  it("shows the bank's own text under the description only when it differs from it", async () => {
    const bank = bankOf([invested()]);

    expect(await pageAt(theWeek, bank)).toContain(
      `<tbody role="rowgroup">${rowOf({
        when: "10/01/2026 06:10",
        description: "Aplicação inventada",
        out: minus("2.000,00"),
        counts: false,
        what: own("aplicação, segundo o Saldo"),
      })}</tbody>`,
    );
  });

  it("marks a card's bill on the card's side both as between the owner's accounts and as on the card", async () => {
    expect(bodyOf(await pageAt(theWeek, bankOf([cardSide()])))).toBe(
      rowOf({
        when: "10/01/2026 05:46",
        description: "Pagamento recebido",
        bank: "PAGAMENTO RECEBIDO",
        in: plus("300,00"),
        counts: false,
        what: `${own("fatura do cartão")} ${card}`,
      }),
    );
  });

  it.each([
    ["a card's bill paid from the bank account", { rail: "PIX", classification: "debt_payment" }, "fatura do cartão"],
    ["a transfer", { rail: undefined, classification: "internal_transfer" }, "transferência"],
    ["a redemption", { rail: "RESGATE_APLIC_FINANCEIRA", classification: "investment" }, "resgate de aplicação"],
  ])("says what said that %s is between the owner's accounts", async (_what, fields, why) => {
    const said = fields.rail === undefined || fields.rail === "PIX" ? `${why}, segundo o Saldo` : why;

    expect(bodyOf(await pageAt(theWeek, bankOf([invented("t", fields)])))).toContain(
      `<td class="what" role="cell">${own(said)}</td>`,
    );
  });

  it("says what came in and went out, counting only what counts, with how many movements each", async () => {
    expect(await pageAt(theWeek)).toContain(figuresOf("R$ 5.800,00", "2 movimentos", "R$ 134,90", "2 movimentos"));
    expect(await pageAt("?periodo=dia")).toContain(figuresOf("R$ 0,00", "nenhum movimento", "R$ 45,00", "1 movimento"));
  });

  it("says in one line what moved between the owner's accounts and stays out of those sums, with a link to them", async () => {
    expect(await pageAt(theWeek)).toContain(
      `<p class="line">3 movimentos entre suas contas ficam fora dessas somas: ${amountOf("R$ 1.000,00")} entraram ` +
        `e ${amountOf("R$ 800,00")} saíram. <a href="/dinheiro?de=2026-01-05&amp;ate=2026-01-11&amp;filtro=suas-contas">` +
        "Ver</a></p>",
    );
  });

  it("writes the line for one movement, and leaves out the side where nothing moved", async () => {
    const [redemption, , toSavings] = saturdayMovements();

    expect(await pageAt("?periodo=total", bankOf([toSavings]))).toContain(
      `<p class="line">1 movimento entre suas contas fica fora dessas somas: ${amountOf("R$ 500,00")} saíram. ` +
        '<a href="/dinheiro?periodo=total&amp;filtro=suas-contas">Ver</a></p>',
    );
    expect(await pageAt("?periodo=total&filtro=cartao", bankOf([redemption]))).toContain(
      `<p class="line">1 movimento entre suas contas fica fora dessas somas: ${amountOf("R$ 1.000,00")} entraram. ` +
        '<a href="/dinheiro?periodo=total&amp;filtro=suas-contas">Ver</a></p>',
    );
  });

  it.each([
    [1_00, "entrou", "saiu"],
    [1, "entrou", "saiu"],
    [2_00, "entraram", "saíram"],
    [1_01, "entraram", "saíram"],
    [99, "entraram", "saíram"],
  ])("agrees the verb with %i centavos: one real or one centavo, singular", async (value, cameIn, wentOut) => {
    const transfer = (transaction: string, direction: Movement["direction"]) =>
      invented(transaction, { amount: centavos(value), direction, classification: "internal_transfer" });
    const page = await pageAt("?periodo=total", bankOf([transfer("a", "in"), transfer("b", "out")]));
    const written = amountOf(`R$ ${(value / 100).toFixed(2).replace(".", ",")}`);

    expect(page).toContain(
      `2 movimentos entre suas contas ficam fora dessas somas: ${written} ${cameIn} e ${written} ${wentOut}.`,
    );
  });

  it("says nothing of the owner's accounts when nothing moved between them", async () => {
    const page = await pageAt("?periodo=dia", week(), "2026-01-09");

    expect(page).toContain(`${figuresOf("R$ 5.800,00", "2 movimentos", "R$ 89,90", "1 movimento")}<div class="chips"`);
    expect(page).not.toContain("entre suas contas ficam");
  });

  it("shows the counterparty and the descriptions as the bank gives them, as text", async () => {
    const hostile = invented("h", {
      counterparty: `<b onclick="x">Fornecedor & 'Filho'</b>`,
      description: "<script>alert(1)</script>",
      bankDescription: "<img src=x>",
    });

    expect(bodyOf(await pageAt(theWeek, bankOf([hostile])))).toBe(
      rowOf({
        when: "10/01/2026 09:00",
        who: "&lt;b onclick=&quot;x&quot;&gt;Fornecedor &amp; &#39;Filho&#39;&lt;/b&gt;",
        description: "&lt;script&gt;alert(1)&lt;/script&gt;",
        bank: "&lt;img src=x&gt;",
        in: plus("100,00"),
      }),
    );
  });

  it("says the role of its table, row groups, rows, column heads and cells, so that it is read as a table however it is drawn", async () => {
    const roles: Readonly<Record<string, string>> = {
      table: "table",
      thead: "rowgroup",
      tbody: "rowgroup",
      tfoot: "rowgroup",
      tr: "row",
      th: "columnheader",
      td: "cell",
    };
    const bank = bankOf([...weekMovements(), cardSide(), invested(), lateFriday()]);
    for (const filter of ["", "&filtro=entradas", "&filtro=saidas", "&filtro=suas-contas", "&filtro=cartao"]) {
      const page = await pageAt(`?periodo=total${filter}`, bank);
      const tags = [...page.matchAll(/<(table|thead|tbody|tfoot|tr|th|td)[ >][^>]*/g)];

      expect(tags.map((tag) => tag[1])).toEqual(expect.arrayContaining(Object.keys(roles)));
      for (const [tag, name] of tags) {
        expect(tag).toContain(` role="${roles[String(name)]}"`);
      }
    }
  });

  it("is not a page under a longer address, and no row is a link", async () => {
    for (const path of ["/dinheiro/", "/dinheiro/movimentos", "/Dinheiro"]) {
      const answer = await respond(
        recordsWith(week()),
        { business: undefined, file: noFile, today: saturday, keys },
        { method: "GET", path, query: "" },
      );
      expect(answer.status).toBe(404);
    }
    expect(bodyOf(await pageAt(theWeek))).not.toContain("<a ");
  });
});

const january = "2026-01-20";

/** The descriptions of the rows `page` lists, in their order. */
const listedIn = (page: string) =>
  [...(bodyOf(page) ?? "").matchAll(/<td class="desc" role="cell">(Movimento \d+)/g)].map((m) => m[1]);

/** The engine's movements for `query`, as the page reads the query. */
function engineFor(bank: Bank, query: string) {
  const { shown } = moneyQueryOf(query, january);
  return moneyMoved(bank, shown.kind === "days" ? shown.period : undefined, jobTimeZone, nothingSaid);
}

describe("accept-money-screen: the figures and the rows are the engine's, for any movements and period", () => {
  it("writes as the two figures what counts as money in and out, and lists every row of the engine once, in its order", async () => {
    await fc.assert(
      fc.asyncProperty(someMovements, someQuery, async (movements, query) => {
        const bank = bankOf(movements, { from: "2026-01-01", to: "2026-01-31" });
        const moved = engineFor(bank, query);
        const page = await pageAt(query, bank, january);

        expect(page).toContain(`<h2>Entrou</h2><p class="figure">${amount(moved.counted.in)}</p>`);
        expect(page).toContain(`<h2>Saiu</h2><p class="figure">${amount(moved.counted.out)}</p>`);
        expect(listedIn(page)).toEqual(moved.rows.map((row) => row.movement.description));
      }),
    );
  });
});

describe("accept-money-filters: what each filter lists and what its foot row adds up", () => {
  it.each([
    [
      "entradas",
      [weekRows.stage, weekRows.transfer],
      footOf("Total que conta, 2 movimentos", { in: plus("5.800,00") }),
    ],
    ["saidas", [weekRows.fuel, weekRows.bill], footOf("Total que conta, 2 movimentos", { out: minus("134,90") })],
    [
      "suas-contas",
      [weekRows.toSavings, weekRows.cardBill, weekRows.redemption],
      footOf("Entre suas contas, 3 movimentos", { in: plus("1.000,00"), out: minus("800,00") }, "num own"),
    ],
    ["cartao", [weekRows.fuel], footOf("Total que conta, 1 movimento", { out: minus("45,00") })],
  ])("lists under %s the week's movements it should, with its foot row", async (filter, rows, foot) => {
    expect(await pageAt(`${theWeek}&filtro=${filter}`)).toContain(tableOf(rows, foot));
  });

  it("lists under No cartão a card's movement that does not count, and adds up only what counts", async () => {
    const bank = bankOf([...weekMovements(), cardSide()]);

    expect(bodyOf(await pageAt(`${theWeek}&filtro=cartao`, bank))).toContain("Pagamento recebido");
    expect(await pageAt(`${theWeek}&filtro=cartao`, bank)).toContain(
      footOf("Total que conta, 1 movimento", { out: minus("45,00") }),
    );
    expect(await pageAt(`${theWeek}&filtro=cartao`, bankOf([cardSide()]))).toContain(
      footOf("Total que conta, nenhum movimento", {}),
    );
  });

  it("keeps the figures and the line of the owner's accounts of the whole period whatever the filter", async () => {
    const all = await pageAt(theWeek);
    for (const filter of ["entradas", "saidas", "suas-contas", "cartao"]) {
      const page = await pageAt(`${theWeek}&filtro=${filter}`);

      expect(page).toContain(figuresOf("R$ 5.800,00", "2 movimentos", "R$ 134,90", "2 movimentos"));
      expect(page).toContain(/<p class="line">.*<\/p>/.exec(all)?.[0]);
    }
  });

  it("shows the filters as a row of links, each keeping the period, the current one marked", async () => {
    expect(await pageAt(`${theWeek}&filtro=saidas`)).toContain(
      '<div class="chips" role="group" aria-label="Filtrar movimentos">' +
        '<a href="/dinheiro?de=2026-01-05&amp;ate=2026-01-11">Tudo</a>' +
        '<a href="/dinheiro?de=2026-01-05&amp;ate=2026-01-11&amp;filtro=sem-explicacao">Sem explicação</a>' +
        '<a href="/dinheiro?de=2026-01-05&amp;ate=2026-01-11&amp;filtro=sugeridos">Sugeridos</a>' +
        '<a href="/dinheiro?de=2026-01-05&amp;ate=2026-01-11&amp;filtro=entradas">Entradas</a>' +
        '<a href="/dinheiro?de=2026-01-05&amp;ate=2026-01-11&amp;filtro=saidas" aria-current="true">Saídas</a>' +
        '<a href="/dinheiro?de=2026-01-05&amp;ate=2026-01-11&amp;filtro=suas-contas">Entre suas contas</a>' +
        '<a href="/dinheiro?de=2026-01-05&amp;ate=2026-01-11&amp;filtro=cartao">No cartão</a></div>',
    );
    expect(await pageAt("?periodo=semana")).toContain(
      '<a href="/dinheiro?periodo=semana" aria-current="true">Tudo</a>',
    );
  });

  it("says when the period has no movement, and when the filter leaves none of its movements", async () => {
    expect(await pageAt("?de=2026-01-06&ate=2026-01-08")).toContain(
      '<p class="sheet empty">Nenhum movimento neste período.</p>',
    );
    expect(await pageAt("?de=2026-01-06&ate=2026-01-08&filtro=entradas")).toContain(
      '<p class="sheet empty">Nenhum movimento neste período.</p>',
    );
    expect(await pageAt("?periodo=dia&filtro=entradas")).toContain(
      '<p class="sheet empty">Nenhum movimento com este filtro.</p>',
    );
    expect(await pageAt("?periodo=dia&filtro=entradas")).not.toContain("<table");
    expect(await pageAt("?de=2026-01-06&ate=2026-01-08")).toContain(
      figuresOf("R$ 0,00", "nenhum movimento", "R$ 0,00", "nenhum movimento"),
    );
  });

  it("splits the engine's rows into Entradas, Saídas and Entre suas contas, lists the card's under No cartão, and adds up each filter's foot", async () => {
    const filters: readonly MoneyFilter[] = [
      "tudo",
      "entradas",
      "saidas",
      "suas-contas",
      "cartao",
      "sem-explicacao",
      "sugeridos",
    ];

    await fc.assert(
      fc.asyncProperty(someMovements, someQuery, async (movements, query) => {
        const bank = bankOf(movements, { from: "2026-01-01", to: "2026-01-31" });
        const { rows } = engineFor(bank, query);
        const pages = await Promise.all(filters.map((filter) => pageAt(`${query}&filtro=${filter}`, bank, january)));
        const [all, entering, leaving, between, onCard, unexplained, suggested] = pages.map(listedIn);
        const described = (keep: (row: (typeof rows)[number]) => boolean) =>
          rows.filter(keep).map((row) => row.movement.description);

        expect(entering).toEqual(described((row) => row.own === undefined && row.movement.direction === "in"));
        expect(leaving).toEqual(described((row) => row.own === undefined && row.movement.direction === "out"));
        expect(between).toEqual(described((row) => row.own !== undefined));
        expect(onCard).toEqual(described((row) => row.movement.accountKind === "card"));
        expect(unexplained).toEqual(described((row) => row.own === undefined));
        expect(suggested).toEqual([]);
        expect([...(entering ?? []), ...(leaving ?? []), ...(between ?? [])].toSorted()).toEqual(all?.toSorted());

        filters.forEach((filter, index) => {
          const listed = rows.filter((row) =>
            (pages[index] ?? "").includes(`<td class="desc" role="cell">${row.movement.description}<`),
          );
          const added = listed.filter((row) => (row.own !== undefined) === (filter === "suas-contas"));
          const total = (direction: Movement["direction"]) =>
            sum(added.filter((row) => row.movement.direction === direction).map((row) => row.movement.amount));
          const column = filter === "suas-contas" ? "num own" : "num";
          const words = { in: "entrou", out: "saiu" };
          const cell = (direction: Movement["direction"]) =>
            total(direction) === 0
              ? ""
              : `<span class="word">${words[direction]} </span>${signedAmount(total(direction), direction)}`;
          if (listed.length > 0) {
            expect(pages[index]).toContain(
              `<td class="${column}" role="cell">${cell("in")}</td><td class="${column}" role="cell">${cell("out")}</td>` +
                '<td colspan="2" role="cell"></td></tr></tfoot>',
            );
          }
        });
      }),
    );
  });
});

describe("accept-money-bank-reach-told: the page says when nothing was imported and when the period goes beyond it", () => {
  it.each(["", "?periodo=total", theWeek, "?periodo=outro", "?de=x", "?filtro=entradas"])(
    "shows only that no statement was imported, and how to import one, with nothing imported, for %s",
    async (query) => {
      const page = await pageAt(query, emptyRecords.bank);

      expect(page).toContain(
        '<div class="sheet empty"><p class="title">Nenhum extrato importado ainda.</p>' +
          "<p>Importe o período do banco com <code>npm run import:bank</code>.</p></div></main>",
      );
      expect(page).not.toMatch(/<table|class="figures|class="chips|class="line warn"|entre suas contas|Ver tudo/);
    },
  );

  it.each([
    ["the month, today after the last day imported", "", "2026-01-12"],
    ["a week ending after the last day imported", "?de=2026-01-06&ate=2026-01-12", saturday],
    ["the day after it", "?periodo=dia", "2026-01-12"],
  ])("says how far the bank was imported for %s, with a link to everything imported", async (_what, query, today) => {
    expect(await pageAt(query, week(), today)).toContain(
      '<p class="line warn">O banco foi importado até 11/01/2026; depois disso nada aparece aqui. ' +
        '<a href="/dinheiro?periodo=total">Ver tudo o que foi importado</a></p>',
    );
  });

  it("keeps the filter in the link to everything imported", async () => {
    expect(await pageAt("?de=2026-01-06&ate=2026-01-12&filtro=cartao")).toContain(
      'nada aparece aqui. <a href="/dinheiro?periodo=total&amp;filtro=cartao">Ver tudo o que foi importado</a></p>',
    );
  });

  it("marks the line with a clock", async () => {
    expect(await wholePage("?periodo=dia", recordsWith(week()), "2026-01-12")).toContain(
      '<p class="line warn"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>O banco foi importado até',
    );
  });

  it("puts the line after the figures and the line of the owner's accounts, before the filters", async () => {
    expect(await pageAt("?de=2026-01-05&ate=2026-01-12")).toMatch(
      /<\/div><p class="line">3 movimentos .*<\/p><p class="line warn">.*<\/p><div class="chips"/,
    );
  });

  it.each([
    ["a period ending on the last day imported", theWeek],
    ["a period ending before it", "?de=2026-01-05&ate=2026-01-09"],
    ["Total", "?periodo=total"],
    ["Outro with no days yet", "?periodo=outro"],
  ])("says nothing of how far the bank was imported for %s", async (_what, query) => {
    expect(await pageAt(query)).not.toContain("O banco foi importado");
  });

  it("takes the last day any import covered", async () => {
    const both = accepted(recordImport(week(), reading("later", [], { from: "2026-01-12", to: "2026-01-20" })));

    expect(await pageAt("?de=2026-01-05&ate=2026-01-21", both)).toContain("importado até 20/01/2026;");
    expect(await pageAt("?de=2026-01-05&ate=2026-01-20", both)).not.toContain("importado até");
  });
});

describe("accept-money-period-in-address: the period is in the address, the presets of today", () => {
  it.each([
    ["dia", "10/01/2026", ["fuel", "toSavings", "cardBill", "redemption"]],
    ["semana", "05/01 a 10/01/2026", Object.keys(weekRows)],
    ["15dias", "27/12/2025 a 10/01/2026", Object.keys(weekRows)],
    ["mes", "01/01 a 10/01/2026", Object.keys(weekRows)],
  ] as const)("shows %s as that preset on today in the header, and its movements", async (choice, range, rows) => {
    const page = await pageAt(`?periodo=${choice}`);

    expect(page).toContain(
      `<div class="head has-period"><h1>Dinheiro</h1><div class="period">${control(choice)}<p class="range">${range}</p></div></div>`,
    );
    expect(bodyOf(page)).toBe(rows.map((row) => weekRows[row as keyof typeof weekRows]).join(""));
  });

  it("follows the day given as today", async () => {
    expect(bodyOf(await pageAt("?periodo=dia", week(), "2026-01-09"))).toBe(
      `${weekRows.bill}${weekRows.stage}${weekRows.transfer}`,
    );
    expect(await pageAt("?periodo=semana", week(), "2026-01-12")).toContain('<p class="range">12/01/2026</p>');
    expect(await pageAt("?periodo=semana", week(), "2026-01-12")).toContain(
      '<p class="sheet empty">Nenhum movimento neste período.</p>',
    );
  });

  it("shows the month by default, and for a period that is not a choice, saying nothing of it", async () => {
    for (const query of ["", "?periodo=ano", "?periodo=Dia&filtro=nada"]) {
      const page = await pageAt(query);

      expect(page).toContain(`${control("mes")}<p class="range">01/01 a 10/01/2026</p></div></div>`);
      expect(page).not.toContain("não é válido");
    }
  });

  it("shows everything kept for Total, saying so in the header", async () => {
    const page = await pageAt("?periodo=total&filtro=cartao", bankOf([...weekMovements(), lateFriday()], {}));

    expect(page).toContain(
      `${control("total", "&amp;filtro=cartao")}<p class="range all">tudo o que foi importado</p></div></div>`,
    );
    expect(await pageAt("?periodo=total")).toContain(Object.values(weekRows).join(""));
  });

  it("shows for Outro with no days the form to choose them, and no movements yet", async () => {
    expect(await pageAt("?periodo=outro")).toBe(
      `<main id="conteudo"><div class="head has-period"><h1>Dinheiro</h1><div class="period">${control("outro")}` +
        '<form class="dates" method="get" action="/dinheiro"><label>De <input class="input" type="date" name="de">' +
        '</label><label>Até <input class="input" type="date" name="ate"></label>' +
        '<button class="btn" type="submit">Ver</button></form></div></div>' +
        '<nav class="money-tabs" aria-label="Visões de Dinheiro"><a href="/dinheiro?periodo=outro" aria-current="true">Movimentos</a>' +
        '<a href="/dinheiro?periodo=outro&amp;lado=receber">A receber</a><a href="/dinheiro?periodo=outro&amp;lado=pagar">A pagar</a></nav>' +
        '<p class="sheet empty">Escolha o primeiro e o último dia do período e clique em Ver.</p></main>',
    );
  });

  it("keeps in the form the filter chosen, and the two days of the period Outro shown", async () => {
    expect(await pageAt(`${theWeek}&filtro=suas-contas`)).toContain(
      `${control("outro", "&amp;filtro=suas-contas")}<p class="range">05/01 a 11/01/2026</p>` +
        '<form class="dates" method="get" action="/dinheiro"><label>De <input class="input" type="date" name="de" ' +
        'value="2026-01-05"></label><label>Até <input class="input" type="date" name="ate" value="2026-01-11">' +
        '</label><input type="hidden" name="filtro" value="suas-contas"><button class="btn" type="submit">Ver</button>' +
        "</form></div></div>",
    );
  });

  it.each([
    ["two days out of order", "?de=2026-01-11&ate=2026-01-05", ' value="2026-01-11"', ' value="2026-01-05"'],
    ["only one day", "?de=2026-01-05", ' value="2026-01-05"', ""],
    ["a day that does not exist and a real one", "?de=2026-02-30&ate=2026-01-05", "", ' value="2026-01-05"'],
    ["markup as a day", '?de="><b>&ate=2026-01-05', "", ' value="2026-01-05"'],
    ["two empty days", "?de=&ate=", "", ""],
  ])(
    "shows the month for %s, says the period asked is not valid, and keeps in the form only real days",
    async (_what, query, from, to) => {
      const page = await pageAt(query);

      expect(page).toContain(
        `${control("outro")}<p class="range">01/01 a 10/01/2026</p><form class="dates" method="get" ` +
          `action="/dinheiro"><label>De <input class="input" type="date" name="de"${from}></label><label>Até ` +
          `<input class="input" type="date" name="ate"${to}></label><button class="btn" type="submit">Ver</button>` +
          '</form></div></div><nav class="money-tabs"',
      );
      expect(page).toContain(
        '</nav><p class="line">O período pedido não é válido; mostrando o mês.</p><div class="figures two">',
      );
      expect(bodyOf(page)).toBe(Object.values(weekRows).join(""));
      expect(page).not.toContain("<b>");
    },
  );

  it("says the period asked is not valid also when nothing was imported", async () => {
    expect(await pageAt("?de=2026-01-11&ate=2026-01-05", emptyRecords.bank)).toContain(
      '</nav><p class="line">O período pedido não é válido; mostrando o mês.</p><div class="sheet empty">',
    );
  });

  it("keeps the other choice in every link the page writes: a period link the filter, a filter link the period", async () => {
    const someAddress = fc.record({
      period: fc.constantFrom(
        "periodo=dia",
        "periodo=total",
        "periodo=outro",
        "periodo=nada",
        "de=2026-01-05&ate=2026-01-11",
        "de=2026-01-11&ate=2026-01-05",
        "ate=2026-01-09",
        "de=%22%3E%3Cb%3E",
        "",
      ),
      filter: fc.constantFrom(
        "",
        "filtro=sem-explicacao",
        "filtro=sugeridos",
        "filtro=entradas",
        "filtro=saidas",
        "filtro=suas-contas",
        "filtro=cartao",
        "filtro=x",
      ),
    });
    const someToday = fc.constantFrom(saturday, "2026-01-12");
    const readingOn = (today: string) => (link: string) => {
      expect(link).toMatch(/^\/dinheiro\?/);
      return moneyQueryOf(link.slice("/dinheiro".length), today);
    };

    await fc.assert(
      fc.asyncProperty(someAddress, someToday, async ({ period, filter }, today) => {
        const query = `?${[period, filter].filter((part) => part !== "").join("&")}`;
        const asked = moneyQueryOf(query, today);
        const readLink = readingOn(today);
        const page = await pageAt(query, week(), today);
        const control = /<div class="seg" role="group" aria-label="Período">.*?<\/div>/.exec(page)?.[0] ?? "";
        const reach = /<p class="line warn">.*?<\/p>/.exec(page)?.[0] ?? "";
        const others = linksIn(page.replace(control, "").replace(reach, ""));

        const { filter: _asked, ...wanted } = asked;

        expect(
          linksIn(control)
            .map(readLink)
            .map(({ choice, filter: kept }) => [choice, kept]),
        ).toEqual(["dia", "semana", "15dias", "mes", "total", "outro"].map((choice) => [choice, asked.filter]));
        expect(linksIn(reach).map(readLink)).toEqual(
          reach === "" ? [] : [expect.objectContaining({ choice: "total", filter: asked.filter })],
        );
        const ownLink = page.includes("fora dessas somas") ? 1 : 0;
        expect(others.length).toBe(asked.shown.kind === "nothing" ? 3 : 10 + ownLink);
        expect(others.map(readLink).map(({ filter: _filter, ...kept }) => kept)).toEqual(others.map(() => wanted));
      }),
    );
  });

  it("writes in the form only what is a real day", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string(), fc.string(), async (from, to) => {
        const page = await pageAt(`?${new URLSearchParams({ de: from, ate: to })}`);
        const values = [...page.matchAll(/ value="([^"]*)"/g)].map((match) => String(match[1]));

        for (const value of values) {
          expect(isDay(value)).toBe(true);
        }
      }),
    );
  });
});

/** The invented R$ 480,00 that went out on the Sunday, at noon in São Paulo, to an invented depot. */
const sunday = () =>
  invented("sunday-480", {
    date: "2026-01-11T15:00:00.000Z",
    amount: centavos(480_00),
    direction: "out",
    description: "Pix enviado",
    bankDescription: "Pix enviado",
    counterparty: "Depósito Exemplo",
    classification: "expense",
  });

const sundayRow = (aside: string) =>
  rowOf({
    when: "11/01/2026 12:00",
    who: "Depósito Exemplo",
    description: "Pix enviado",
    out: minus("480,00"),
    aside,
  });

/**
 * The invented week with the Sunday's R$ 480,00, beside a proof of payment and the gravel's receipt, both of R$ 480,00
 * of 14 January 2026, the proof kept first, and the quote of the same total and date, in the order `readings` gives.
 */
const weekWithDocuments = (readings: readonly ("proof" | "quote" | "gravel")[] = ["proof", "quote", "gravel"]) => {
  const read = {
    proof: readFile(contents.late, readingOf({ kind: readKind("payment-proof") })),
    quote: readFile(contents.quote, readingOf({ kind: readKind("quote") })),
    gravel: readFile(contents.gravel, readingOf()),
  };
  return {
    ...emptyRecords,
    bank: bankOf([...weekMovements(), sunday()]),
    readings: readings.map((each) => read[each]),
  };
};

const proofLink = `<a href="/documentos/${contents.late}#no-banco">Comprovante de pagamento de 14/01/2026</a>`;
const gravelLink = `<a href="/documentos/${contents.gravel}#no-banco">Recibo de 14/01/2026</a>`;

describe("accept-movement-near-documents: a movement in the money page's table says which documents it is near", () => {
  it("puts one quiet line under the description, Parece com and a link to each document's section of the bank, in the order the readings are kept", async () => {
    const page = mainOf(await wholePage(theWeek, weekWithDocuments()));

    expect(bodyOf(page)).toBe(
      sundayRow(`<span class="near">Parece com: ${proofLink}, ${gravelLink}</span>`) + Object.values(weekRows).join(""),
    );
  });

  it("names each document as the list of documents does, with its own date, and a single one alone", async () => {
    const page = mainOf(await wholePage(theWeek, weekWithDocuments(["gravel"])));

    expect(bodyOf(page)).toContain(sundayRow(`<span class="near">Parece com: ${gravelLink}</span>`));
  });

  it("writes no line for a movement no document is near, nor for any movement when no document is", async () => {
    expect(bodyOf(mainOf(await wholePage(theWeek, weekWithDocuments(["quote"]))))).toBe(
      sundayRow("") + Object.values(weekRows).join(""),
    );
  });

  it("keeps the line under every filter that lists the movement, and calls nothing a payment made or proven", async () => {
    const page = mainOf(await wholePage(`${theWeek}&filtro=saidas`, weekWithDocuments()));

    expect(bodyOf(page)).toContain(sundayRow(`<span class="near">Parece com: ${proofLink}, ${gravelLink}</span>`));
    expect(page).not.toMatch(/Pago|Comprovado|Confirmado|é o pagamento/);
  });
});

describe("accept-pending-cards-shown: Dinheiro shows provisional purchases separately from bank totals", () => {
  const title = "Compras pendentes no cartão";
  const withCard = () => bankOf([], { pendingCards: [pendingCard()] });
  it("shows a pending purchase without claiming any money moved or offering a match", async () => {
    const html = await pageAt("?periodo=total", withCard());
    expect(html).toContain(title);
    expect(html).toContain("Estas compras ficam fora dos totais até a confirmação do banco.");
    expect(html).toContain(
      '<section class="sheet panel pending-cards"><div class="sheet-head"><h2>Compras pendentes no cartão</h2></div>' +
        '<p class="lead-line">Estas compras ficam fora dos totais até a confirmação do banco.</p>' +
        '<ul class="latest"><li><span class="who">Loja de Materiais Inventada</span>' +
        `<span class="amount">${amount(centavos(152_90))}</span>` +
        '<span class="date">06/01/2026</span><span class="badge-cell"><span class="badge ask">Pendente</span></span></li></ul></section>',
    );
    expect(html.match(/0,00/g)).toHaveLength(2);
    expect(html).not.toMatch(/Parece com|No banco|Pagamento|Nenhum movimento neste período/);
  });

  it("shows the card view and respects the selected São Paulo days, bank status and filters", async () => {
    const older = {
      ...pendingCard(),
      transaction: "older",
      date: "2026-01-09T03:00:00.000Z",
      description: "<Mercado & Cia>",
    };
    const latest = { ...pendingCard(), date: "2026-01-10T02:59:59.999Z" };
    const bank = bankOf(weekMovements(), { pendingCards: [older, latest] });
    const html = await pageAt("?de=2026-01-09&ate=2026-01-09&filtro=cartao", bank);
    expect(html).toContain(title);
    expect(html).toContain('</li><li><span class="who">&lt;Mercado &amp; Cia&gt;</span>');
    expect(html).not.toContain("<Mercado");
    expect(html).toContain("Loja de Materiais Inventada");
    expect(html.indexOf("Loja de Materiais Inventada")).toBeLessThan(html.indexOf("&lt;Mercado"));
    expect(html).not.toContain("Nenhum movimento com este filtro");
    expect(await pageAt("?periodo=dia", bank)).not.toContain(title);
    expect(await pageAt("?periodo=outro", bank)).not.toContain(title);
    for (const filter of ["sem-explicacao", "sugeridos", "entradas", "saidas", "suas-contas"]) {
      expect(await pageAt(`?periodo=total&filtro=${filter}`, bank)).not.toContain(title);
    }
    const after = accepted(recordImport(bank, reading("later", [latest])));
    expect(await pageAt("?periodo=total", after)).not.toContain(title);
    const both = await pageAt("?periodo=total", bank);
    expect(both).toContain("Loja de Materiais Inventada");
    expect(both).toContain("Posto Inventado");
    expect(both).toContain("134,90");
  });
});
