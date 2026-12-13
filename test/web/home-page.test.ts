import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Bank, recordImport } from "../../src/core/bank.ts";
import { type Conversations, emptyConversations, recordConversationImport } from "../../src/core/conversation.ts";
import { jobTimeZone } from "../../src/core/days.ts";
import type { ReadingRecord } from "../../src/core/kept-readings.ts";
import { centavos } from "../../src/core/money.ts";
import { moneyMoved } from "../../src/core/money-moved.ts";
import type { Change, Proposal, ProposalState } from "../../src/core/proposals.ts";
import { waitingByKind } from "../../src/core/waiting.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { signedAmount } from "../../src/web/markup.ts";
import { filterAddress, moneyQueryOf } from "../../src/web/money-query.ts";
import { periodQueryOf } from "../../src/web/period-query.ts";
import { respond } from "../../src/web/respond.ts";
import { chatReading, hashOf, supplier } from "../core/conversation-support.ts";
import { failedFile, readFile, unsupportedFile } from "../core/reading-support.ts";
import { accepted, nothingSaid, reading, weekMovements } from "../core/support.ts";
import {
  bankOf,
  invented,
  invested,
  lateFriday,
  recordsWith,
  someMovements,
  someQuery,
  week,
} from "./money-support.ts";
import { amountOf, itemProposal, keys, mainOf, proposedItem, readingOf } from "./support.ts";

// Hoje, served as the application serves it, for the invented week at the bank, the invented Friday's conversation and
// documents, and invented proposals. The day given as today is the invented Saturday unless a test says otherwise.
// Every movement, conversation, reading and proposal here is invented.

const saturday = "2026-01-10";
const noFile = async () => ({ ok: false, refusal: "no files here" }) as const;

/** The whole of Hoje answered for `query`, checked to answer 200 as a page. */
async function wholePage(query: string, records: Records = recordsWith(week()), today = saturday): Promise<string> {
  const answer = await respond(
    records,
    { business: undefined, file: noFile, today, keys },
    { method: "GET", path: "/", query },
  );
  expect(answer).toMatchObject({ status: 200, type: "text/html; charset=utf-8" });
  return String(answer.body);
}

/** What Hoje with `query` holds in its `main` element, without icons. */
async function homeAt(query: string, records: Records = recordsWith(week()), today = saturday): Promise<string> {
  return mainOf(await wholePage(query, records, today));
}

/** The whole money page for `query`, as the application serves it. */
async function moneyAt(query: string, records: Records, today: string): Promise<string> {
  const answer = await respond(
    records,
    { business: undefined, file: noFile, today, keys },
    { method: "GET", path: "/dinheiro", query },
  );
  return String(answer.body);
}

const choices = [
  ["dia", "Dia"],
  ["semana", "Semana"],
  ["15dias", "15 dias"],
  ["mes", "Mês"],
  ["total", "Total"],
  ["outro", "Outro"],
] as const;

/** Hoje's period control, `current` marked, every choice a link to Hoje. */
const control = (current: string) =>
  '<div class="seg" role="group" aria-label="Período">' +
  choices
    .map(
      ([choice, label]) =>
        `<a href="/?periodo=${choice}"${choice === current ? ' aria-current="true"' : ""}>${label}</a>`,
    )
    .join("") +
  "</div>";

/** Hoje's head: the title, the day in words under it, and the period control with what follows it. */
const headOf = (date: string, current: string, after: string) =>
  `<div class="head has-period"><div class="title"><h1>Hoje</h1><p class="date">${date}</p></div>` +
  `<div class="period">${control(current)}${after}</div></div>`;

/** The two figures, each a link to the money page with `period` and its filter, written as it is in an address. */
const figuresOf = (period: string, moneyIn: string, countIn: string, moneyOut: string, countOut: string) => {
  const figure = (label: string, filter: string, value: string, count: string) =>
    `<a class="sheet figure-link" href="/dinheiro?${period}&amp;filtro=${filter}"><span class="label">${label}</span>` +
    `<span class="sr-only">, </span><span class="figure">${amountOf(value)}</span><span class="sr-only">, </span>` +
    `<span class="count">${count}</span>${count === "nenhum movimento" ? "" : `<span class="count"> · ${count[0]} sem explicação</span>`}<span class="sr-only">: ver em Dinheiro</span></a>`;
  return (
    `<div class="figures two">${figure("Entrou", "entradas", moneyIn, countIn)}` +
    `${figure("Saiu", "saidas", moneyOut, countOut)}</div>`
  );
};

const nothingImported =
  '<div class="sheet empty"><p class="title">Nenhum extrato importado ainda.</p>' +
  "<p>Importe o período do banco com <code>npm run import:bank</code>.</p></div>";

const chooseDays = '<p class="sheet empty">Escolha o primeiro e o último dia do período e clique em Ver.</p>';

/** The text a screen reader reads of `markup`: its text, without the icons hidden from it. */
const spoken = (markup: string) => markup.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]*>/g, "");

/** Every address the page links to, its entities read back. */
const linksIn = (page: string) =>
  [...page.matchAll(/ href="([^"]*)"/g)].map((match) => String(match[1]).replaceAll("&amp;", "&"));

/** The part of `page` from its figures to the two columns, or nothing when it has none. */
const moneyPartOf = (page: string) =>
  /<\/div><\/div>(?:<p class="line">O período[^<]*<\/p>)?(.*?)<div class="cols">/.exec(page)?.[1];

/** The columns of `page`: everything that does not depend on the period. */
const columnsOf = (page: string) => /<div class="cols">.*<\/div><\/main>$/.exec(page)?.[0];

/** A proposal in `state` holding `changes`. */
const proposalOf = (id: string, changes: readonly Change[], state: ProposalState = "suggested"): Proposal => ({
  id,
  state,
  version: 1,
  changes,
  decisions: [],
});

const identifier = { kind: "name", value: "deposito exemplo" } as const;
const evidence = { id: "evidence", payment: "transfer", source: "saldo", transaction: "t-1" } as const;

/** Invented proposals of each kind, in `state`: an item, who is who, a payment to re-link, and another. */
const proposalsOfEachKind = (state: ProposalState = "suggested") => ({
  item: (id: string) => ({ ...itemProposal(proposedItem(hashOf(Number.parseInt(id, 36))), state), id }),
  people: (id: string) => proposalOf(id, [{ kind: "add-identifier", person: "depot", identifier }], state),
  relink: (id: string) => proposalOf(id, [{ kind: "relink-bank-evidence", evidence, replaces: "earlier" }], state),
  other: (id: string) => proposalOf(id, [{ kind: "assign-job", payment: "transfer", job: "cozinha" }], state),
});

/** The sheet A conferir of `page`. */
const waitingOf = (page: string) =>
  /<section class="sheet panel" aria-labelledby="a-conferir">.*?<\/section>/.exec(page)?.[0];

/** The sheet Fontes of `page`. */
const sourcesOf = (page: string) =>
  /<section class="sheet panel" aria-labelledby="fontes">.*?<\/section>/.exec(page)?.[0];

/** The sheet Últimos movimentos of `page`, if it has one. */
const latestOf = (page: string) =>
  /<section class="sheet panel" aria-labelledby="ultimos-movimentos">.*?<\/section>/.exec(page)?.[0];

/** Conversations kept from imports of `reads`, each a range of the kitchen group or another conversation. */
function conversationsOf(...reads: readonly Parameters<typeof chatReading>[2][]): Conversations {
  return reads.reduce<Conversations>(
    (kept, fields, index) => accepted(recordConversationImport(kept, chatReading(`read-${index}`, [], fields))),
    emptyConversations,
  );
}

describe("accept-home-is-today: / is Hoje, with today in words and the period in its address", () => {
  it("answers at /, titled Hoje, with Hoje marked as the current screen, then A conferir, Pessoas, Combinados and the jobs at /obras", async () => {
    const page = await wholePage("");

    expect(page).toContain("<title>Hoje · Work Ledger</title>");
    expect(page).toMatch(/<a href="\/" aria-current="page">.*Hoje<\/a>/);
    expect(page).toMatch(
      /<ul class="nav"><li><a href="\/" [^>]*>.*Hoje<\/a><\/li><li><a href="\/conferir">.*A conferir<\/a><\/li><li><a href="\/pessoas">.*Pessoas<\/a><\/li><li><a href="\/combinados">.*Combinados<\/a><\/li><li><a href="\/obras">.*Obras<\/a>/,
    );
    expect(mainOf(page)).toMatch(/^<main id="conteudo"><div class="head has-period"><div class="title"><h1>Hoje<\/h1>/);
  });

  it("says under the title the day given as today, in words, with the month by default in the period control", async () => {
    expect(await homeAt("")).toContain(
      headOf("sábado, 10 de janeiro de 2026", "mes", '<p class="range">01/01 a 10/01/2026</p>'),
    );
    expect(await homeAt("", recordsWith(week()), "2026-12-10")).toContain(
      headOf("quinta-feira, 10 de dezembro de 2026", "mes", '<p class="range">01/12 a 10/12/2026</p>'),
    );
  });

  it.each([
    ["dia", "10/01/2026"],
    ["semana", "05/01 a 10/01/2026"],
    ["15dias", "27/12/2025 a 10/01/2026"],
    ["mes", "01/01 a 10/01/2026"],
  ])("shows %s as that preset on today in the head", async (choice, range) => {
    expect(await homeAt(`?periodo=${choice}`)).toContain(
      headOf("sábado, 10 de janeiro de 2026", choice, `<p class="range">${range}</p>`),
    );
  });

  it("shows everything kept for Total, saying so in the head", async () => {
    expect(await homeAt("?periodo=total")).toContain(
      headOf("sábado, 10 de janeiro de 2026", "total", '<p class="range all">tudo o que foi importado</p>'),
    );
  });

  it("shows for Outro the form of its two days, sent to Hoje and keeping nothing else, and the hint in place of the figures", async () => {
    const form =
      '<form class="dates" method="get" action="/"><label>De <input class="input" type="date" name="de"></label>' +
      '<label>Até <input class="input" type="date" name="ate"></label><button class="btn" type="submit">Ver</button>' +
      "</form>";
    const page = await homeAt("?periodo=outro");

    expect(page).toContain(`${headOf("sábado, 10 de janeiro de 2026", "outro", form)}${chooseDays}<div class="cols">`);
  });

  it("shows two real days in order as the period Outro, keeping them in its form", async () => {
    expect(await homeAt("?de=2026-01-05&ate=2026-01-11")).toContain(
      headOf(
        "sábado, 10 de janeiro de 2026",
        "outro",
        '<p class="range">05/01 a 11/01/2026</p><form class="dates" method="get" action="/"><label>De <input ' +
          'class="input" type="date" name="de" value="2026-01-05"></label><label>Até <input class="input" ' +
          'type="date" name="ate" value="2026-01-11"></label><button class="btn" type="submit">Ver</button></form>',
      ),
    );
  });

  it.each([
    ["two days out of order", "?de=2026-01-11&ate=2026-01-05"],
    ["only one day", "?de=2026-01-05"],
    ["markup as a day", '?de="><b>&ate=2026-01-05'],
  ])("shows the month for %s, saying the period asked is not valid, before the figures", async (_what, query) => {
    const page = await homeAt(query);

    expect(page).toContain(
      '</form></div></div><p class="line">O período pedido não é válido; mostrando o mês.</p><div class="figures two">',
    );
    expect(page).toContain('<p class="range">01/01 a 10/01/2026</p>');
    expect(page).not.toContain("<b>");
  });

  it("shows the month, silently, for a period that is no choice, and reads no filter", async () => {
    for (const query of ["?periodo=ano", "?filtro=saidas", "?periodo=Dia&filtro=entradas"]) {
      const page = await homeAt(query);

      expect(page).toContain(control("mes"));
      expect(page).toBe(await homeAt(""));
    }
  });

  it("reads the period of its address as the money page does, and links every choice of its control to Hoje alone", async () => {
    const someAddress = fc.constantFrom(
      "",
      "?periodo=dia",
      "?periodo=total",
      "?periodo=outro",
      "?periodo=nada",
      "?de=2026-01-05&ate=2026-01-11",
      "?de=2026-01-11&ate=2026-01-05",
      "?ate=2026-01-09",
      "?de=%22%3E%3Cb%3E",
      "?periodo=semana&filtro=saidas",
    );

    await fc.assert(
      fc.asyncProperty(someAddress, fc.constantFrom(saturday, "2026-01-12"), async (query, today) => {
        const page = await homeAt(query, recordsWith(week()), today);
        const period = periodQueryOf(query, today);
        const { filter: _filter, ...money } = moneyQueryOf(query, today);
        const seg = /<div class="seg" role="group" aria-label="Período">.*?<\/div>/.exec(page)?.[0] ?? "";

        expect(money).toEqual(period);
        expect(linksIn(seg)).toEqual(choices.map(([choice]) => `/?periodo=${choice}`));
        for (const link of linksIn(page.replace(seg, "")).filter((each) =>
          each.startsWith("/dinheiro?periodo=total"),
        )) {
          expect(moneyQueryOf(link.slice("/dinheiro".length), today)).toMatchObject({ choice: "total" });
        }
        for (const link of linksIn(moneyPartOf(page) ?? "").filter((each) => !each.includes("periodo=total"))) {
          const { filter: _kept, ...read } = moneyQueryOf(link.slice("/dinheiro".length), today);
          expect(read).toEqual(period);
        }
      }),
    );
  });
});

describe("accept-home-money: Hoje's figures are the money page's, each a link to it", () => {
  it("shows what came in and went out in the period, each sheet a link to the money page on the same period with its filter", async () => {
    expect(await homeAt("?de=2026-01-05&ate=2026-01-11")).toContain(
      figuresOf("de=2026-01-05&amp;ate=2026-01-11", "R$ 5.800,00", "2 movimentos", "R$ 134,90", "2 movimentos"),
    );
    expect(await homeAt("")).toContain(
      figuresOf("periodo=mes", "R$ 5.800,00", "2 movimentos", "R$ 134,90", "2 movimentos"),
    );
    expect(await homeAt("?periodo=dia")).toContain(
      figuresOf("periodo=dia", "R$ 0,00", "nenhum movimento", "R$ 45,00", "1 movimento"),
    );
  });

  it("names each figure's link, read aloud, by its label, its amount, its count and where it goes", async () => {
    const page = await wholePage("?periodo=semana");
    const links = [...page.matchAll(/<a class="sheet figure-link"[^>]*>.*?<\/a>/g)].map((match) => spoken(match[0]));

    expect(links).toEqual([
      "Entrou, R$ 5.800,00, 2 movimentos · 2 sem explicação: ver em Dinheiro",
      "Saiu, R$ 134,90, 2 movimentos · 2 sem explicação: ver em Dinheiro",
    ]);
  });

  it("marks each figure with the arrow of its direction, hidden from a screen reader", async () => {
    const page = await wholePage("");

    expect(page).toContain(
      '<span class="label">Entrou<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<path d="M17 7 7 17M7 9v8h8"/></svg></span>',
    );
    expect(page).toContain(
      '<span class="label">Saiu<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<path d="M7 17 17 7M9 7h8v8"/></svg></span>',
    );
  });

  it("says under the figures, as the money page does, what moved between the owner's accounts, linking to it on the money page", async () => {
    expect(await homeAt("?de=2026-01-05&ate=2026-01-11")).toContain(
      `</div><p class="line">3 movimentos entre suas contas ficam fora dessas somas: ${amountOf("R$ 1.000,00")} ` +
        `entraram e ${amountOf("R$ 800,00")} saíram. <a href="/dinheiro?de=2026-01-05&amp;ate=2026-01-11&amp;` +
        'filtro=suas-contas">Ver</a></p><div class="cols">',
    );
    expect(await homeAt("?periodo=dia", recordsWith(week()), "2026-01-09")).not.toContain("entre suas contas ficam");
  });

  it("says under the figures, as the money page does, when the period goes past the last day imported, linking to everything imported", async () => {
    expect(await wholePage("?periodo=dia", recordsWith(week()), "2026-01-12")).toContain(
      '<p class="line warn"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>O banco foi importado até 11/01/2026; ' +
        'depois disso nada aparece aqui. <a href="/dinheiro?periodo=total">Ver tudo o que foi importado</a></p>' +
        '<div class="cols">',
    );
  });

  it.each(["", "?periodo=total", "?periodo=outro", "?de=2026-01-05&ate=2026-01-11"])(
    "shows, with nothing imported from the bank, only that no statement was and how to import one, in place of the figures, for %s",
    async (query) => {
      const page = await homeAt(query, emptyRecords);

      expect(page).toContain(`</div></div>${nothingImported}<div class="cols">`);
      expect(page).not.toMatch(/class="figures|class="line|figure-link/);
    },
  );

  it("says the period asked is not valid also when nothing was imported", async () => {
    expect(await homeAt("?de=2026-01-11&ate=2026-01-05", emptyRecords)).toContain(
      `</div></div><p class="line">O período pedido não é válido; mostrando o mês.</p>${nothingImported}`,
    );
  });

  it("shows below the figures the same columns, whatever the period and whether the bank was imported", async () => {
    const records = (bank: Bank): Records => ({
      ...recordsWith(bank),
      proposals: [itemProposal(proposedItem(hashOf(1)))],
    });
    const columns = columnsOf(await homeAt("", records(week())));

    expect(columns).toContain("Itens lidos de recibos");
    for (const query of ["?periodo=outro", "?de=2026-01-11&ate=2026-01-05", "?periodo=dia", "?periodo=total"]) {
      expect(columnsOf(await homeAt(query, records(week())))).toBe(columns);
    }
    expect(columnsOf(await homeAt("", records(emptyRecords.bank)))).toContain("Itens lidos de recibos");
  });

  it("writes the same figures, counts and lines as the money page for any movements and period, each linking to it with its filter", async () => {
    const january = "2026-01-20";

    await fc.assert(
      fc.asyncProperty(someMovements, someQuery, async (movements, query) => {
        const records = recordsWith(bankOf(movements, { from: "2026-01-01", to: "2026-01-31" }));
        const home = mainOf(await wholePage(query, records, january));
        const money = mainOf(await moneyAt(query, records, january));
        const period = periodQueryOf(query, january);
        const homeFigures = [
          ...home.matchAll(
            /<span class="label">(\w+)<\/span><span class="sr-only">, <\/span><span class="figure">(.*?)<\/span><span class="sr-only">, <\/span><span class="count">(.*?)<\/span>/g,
          ),
        ].map((match) => match.slice(1));
        const moneyFigures = [
          ...money.matchAll(/<h2>(\w+)<\/h2><p class="figure">(.*?)<\/p><p class="count">(.*?)<\/p>/g),
        ].map((match) => match.slice(1));
        const lines = (page: string) => page.match(/<p class="line[^"]*">.*?<\/p>/g);

        expect(homeFigures).toEqual(moneyFigures);
        expect(homeFigures.map(([label]) => label)).toEqual(["Entrou", "Saiu"]);
        expect(lines(home)).toEqual(lines(money));
        expect(
          linksIn(home).filter((link) => link.includes("filtro=entradas") || link.includes("filtro=saidas")),
        ).toEqual([filterAddress(period, "entradas"), filterAddress(period, "saidas")]);
      }),
    );
  });
});

describe("accept-home-waiting: A conferir counts what waits by kind", () => {
  it("says how many decisions wait, linking to A conferir, then one row per kind that has any, in order, each linking to A conferir listing it", async () => {
    const { item, people, relink, other } = proposalsOfEachKind();
    const pending = proposalsOfEachKind("pending");
    const proposals = [
      other("o1"),
      people("p1"),
      item("i1"),
      relink("r1"),
      pending.item("i2"),
      people("p2"),
      other("o2"),
    ];
    const page = await homeAt("", { ...recordsWith(week()), proposals });

    expect(waitingOf(page)).toBe(
      '<section class="sheet panel" aria-labelledby="a-conferir"><div class="sheet-head"><h2 id="a-conferir">' +
        'A conferir</h2><a href="/conferir">Ver todas</a></div><p class="lead-line">7 decisões esperam por você.</p>' +
        '<ul class="kinds"><li><a href="/conferir?tipo=itens"><span>Itens lidos de recibos</span><span class="n">2</span>' +
        '</a></li><li><a href="/conferir?tipo=pessoas"><span>Quem é quem</span><span class="n">2</span></a></li>' +
        '<li><a href="/conferir?tipo=religar"><span>Pagamentos a religar ao banco</span><span class="n">1</span></a></li>' +
        '<li><a href="/conferir?tipo=outras"><span>Outras</span><span class="n">2</span></a></li></ul></section>',
    );
  });

  it("says one decision waits in the singular, and leaves out the kinds that have none", async () => {
    const { people } = proposalsOfEachKind();
    const page = await homeAt("", { ...recordsWith(week()), proposals: [people("p1")] });

    expect(waitingOf(page)).toContain(
      '<p class="lead-line">1 decisão espera por você.</p><ul class="kinds"><li><a href="/conferir?tipo=pessoas">' +
        '<span>Quem é quem</span><span class="n">1</span></a></li></ul>',
    );
  });

  it("marks each row with a mark that it opens", async () => {
    const { item, other } = proposalsOfEachKind();
    const page = await wholePage("", { ...recordsWith(week()), proposals: [item("i1"), other("o1")] });
    const opens =
      '<span class="n">1</span><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path d="m9 6 6 6-6 6"/></svg></a></li>';

    expect(page).toContain(`<span>Itens lidos de recibos</span>${opens}`);
    expect(page).toContain(`<span>Outras</span>${opens}`);
  });

  it("does not count a decided proposal, and says there is nothing to check when none waits, with a quiet check mark", async () => {
    const decided = (state: ProposalState) => {
      const { item, people, relink, other } = proposalsOfEachKind(state);
      return [item("i"), people("p"), relink("r"), other("o")].map((each) => ({ ...each, id: `${state}-${each.id}` }));
    };
    const proposals = [...decided("confirmed"), ...decided("corrected"), ...decided("rejected")];
    const empty =
      '<section class="sheet panel" aria-labelledby="a-conferir"><div class="sheet-head"><h2 id="a-conferir">' +
      'A conferir</h2></div><div class="empty-state"><p class="title">Nada a conferir.</p></div></section>';

    expect(waitingOf(await homeAt("", { ...recordsWith(week()), proposals }))).toBe(empty);
    expect(waitingOf(await homeAt("", recordsWith(week())))).toBe(empty);
    expect(await wholePage("", emptyRecords)).toContain(
      '<div class="empty-state"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<circle cx="12" cy="12" r="8.5"/><path d="m8.2 12.3 2.7 2.7 5-5.2"/></svg><p class="title">Nada a conferir.</p>',
    );
  });

  it("counts on the page, for any proposals, what waits of each kind as the engine counts it", async () => {
    const someProposals = fc.array(
      fc.record({
        kind: fc.constantFrom("item" as const, "people" as const, "relink" as const, "other" as const),
        state: fc.constantFrom<ProposalState>("suggested", "pending", "confirmed", "corrected", "rejected"),
      }),
      { maxLength: 12 },
    );

    await fc.assert(
      fc.asyncProperty(someProposals, async (drawn) => {
        const proposals = drawn.map(({ kind, state }, index) => proposalsOfEachKind(state)[kind](`p${index}`));
        const waiting = waitingByKind(proposals);
        const sheet = waitingOf(await homeAt("", { ...recordsWith(week()), proposals })) ?? "";
        const shown = Object.fromEntries(
          [...sheet.matchAll(/<span>([^<]*)<\/span><span class="n">(\d+)<\/span>/g)].map((match) => [
            match[1],
            Number(match[2]),
          ]),
        );
        const expected = Object.fromEntries(
          [
            ["Itens lidos de recibos", waiting.items],
            ["Quem é quem", waiting.people],
            ["Pagamentos a religar ao banco", waiting.relinks],
            ["Outras", waiting.others],
          ].filter(([, count]) => count !== 0),
        );

        expect(shown).toEqual(expected);
        expect(sheet.includes(" esperam por você.") || sheet.includes(" espera por você.")).toBe(waiting.total > 0);
        if (waiting.total > 1) {
          expect(sheet).toContain(`${waiting.total} decisões esperam por você.`);
        }
      }),
    );
  });
});

describe("accept-home-sources: Fontes says how far each source reaches", () => {
  /** The row of `label` in the sheet Fontes of `page`. */
  const rowOf = (page: string, label: string) =>
    new RegExp(`<li>(?:(?!</li>).)*<strong>${label}</strong>.*?</li>`).exec(sourcesOf(page) ?? "")?.[0];

  const row = (inside: string, path?: string) =>
    path === undefined ? `<li><div>${inside}</div></li>` : `<li><a href="${path}">${inside}</a></li>`;

  it("says of the bank the last day imported and when its data was available, in São Paulo, linking to everything imported", async () => {
    expect(rowOf(await homeAt(""), "Banco")).toBe(
      row(
        '<span class="source"><strong>Banco</strong><span>importado até 11/01/2026</span>' +
          '<span class="more">dados disponíveis até 10/01/2026 às 08:58</span></span>',
        "/dinheiro?periodo=total",
      ),
    );
  });

  it.each([
    ["at UTC with a Z", "2026-12-09T12:39:00Z", "09/12/2026 às 09:39"],
    ["with milliseconds", "2026-12-09T12:39:59.999Z", "09/12/2026 às 09:39"],
    ["with an offset of its own", "2026-12-09T09:39:00-03:00", "09/12/2026 às 09:39"],
    ["late in the evening in São Paulo, the next day at UTC", "2026-12-10T02:30:00+00:00", "09/12/2026 às 23:30"],
    // São Paulo kept its local mean time, 3h06m28s behind UTC, until 1914.
    ["at the first second of the year 0000 in São Paulo", "0000-01-01T03:06:28Z", "01/01/0000 às 00:00"],
    ["at the last second of the year 9999 at UTC", "9999-12-31T23:59:59Z", "31/12/9999 às 20:59"],
    ["at that second with an offset of its own", "9999-12-31T20:59:59-03:00", "31/12/9999 às 20:59"],
  ])("reads the time the data was available written %s", async (_how, availableUpTo, written) => {
    const bank = accepted(recordImport(emptyRecords.bank, reading("r", weekMovements(), { availableUpTo })));

    expect(rowOf(await homeAt("", recordsWith(bank)), "Banco")).toContain(
      `<span class="more">dados disponíveis até ${written}</span>`,
    );
  });

  it.each([
    ["not said", undefined],
    ["written in a form it does not read", "09/12/2026 09:39"],
    ["written without its offset", "2026-12-09T09:39:00"],
    ["in the year before 0000 in São Paulo, though in 0000 at UTC", "0000-01-01T03:06:27Z"],
    ["at the first instant of the year 0000 at UTC, still the year before in São Paulo", "0000-01-01T00:00:00Z"],
    ["in the year 0000 by its own offset, the year before at UTC", "0000-01-01T00:00:00+14:00"],
    ["in the year 10000 at UTC, though still in 9999 in São Paulo", "9999-12-31T21:00:00-03:00"],
    ["in the year 9999 by its own offset, the year after at UTC", "9999-12-31T23:59:59-12:00"],
  ])("leaves out when the data was available when it is %s", async (_how, availableUpTo) => {
    const bank = accepted(recordImport(emptyRecords.bank, reading("r", weekMovements(), { availableUpTo })));

    expect(rowOf(await homeAt("", recordsWith(bank)), "Banco")).toBe(
      row(
        '<span class="source"><strong>Banco</strong><span>importado até 11/01/2026</span></span>',
        "/dinheiro?periodo=total",
      ),
    );
  });

  it("says of the bank that nothing was imported, still linking to the money page", async () => {
    expect(rowOf(await homeAt("", emptyRecords), "Banco")).toBe(
      row(
        '<span class="source"><strong>Banco</strong><span>nada importado ainda</span></span>',
        "/dinheiro?periodo=total",
      ),
    );
  });

  it("says of WhatsApp how many conversations were read and the last day in São Paulo their latest range covers", async () => {
    const one = { ...emptyRecords, conversations: conversationsOf({}) };
    const three = {
      ...emptyRecords,
      conversations: conversationsOf(
        {},
        { conversation: supplier, from: "2026-01-09T03:00:00Z", to: "2026-01-10T03:00:01Z" },
        { from: "2025-12-01T03:00:00Z", to: "2025-12-02T03:00:00Z" },
        { conversation: "550000000000-1700000099@g.us", from: "2026-01-01T03:00:00Z", to: "2026-01-02T03:00:00Z" },
      ),
    };

    expect(rowOf(await homeAt("", one), "WhatsApp")).toBe(
      row('<span class="source"><strong>WhatsApp</strong><span>1 conversa, lida até 09/01/2026</span></span>'),
    );
    expect(rowOf(await homeAt("", three), "WhatsApp")).toBe(
      row('<span class="source"><strong>WhatsApp</strong><span>3 conversas, lidas até 10/01/2026</span></span>'),
    );
  });

  it("says of WhatsApp that nothing was imported", async () => {
    expect(rowOf(await homeAt("", emptyRecords), "WhatsApp")).toBe(
      row('<span class="source"><strong>WhatsApp</strong><span>nada importado ainda</span></span>'),
    );
  });

  it.each([
    ["none", [], "nenhum ainda"],
    ["one read", [readFile(hashOf(1), readingOf())], "1 lido"],
    ["two read", [readFile(hashOf(1), readingOf()), readFile(hashOf(2), readingOf())], "2 lidos"],
    [
      "read, failed and unsupported",
      [
        readFile(hashOf(1), readingOf()),
        readFile(hashOf(2), readingOf()),
        failedFile(hashOf(3)),
        unsupportedFile(hashOf(4)),
      ],
      "2 lidos, 2 sem leitura",
    ],
    ["only one failed", [failedFile(hashOf(3))], "nenhum lido, 1 sem leitura"],
    ["read and unsupported", [readFile(hashOf(1), readingOf()), unsupportedFile(hashOf(4))], "1 lido, 1 sem leitura"],
  ] as const)("says of the documents, with %s, %s, linking to them", async (_what, readings, words) => {
    const records = { ...emptyRecords, readings: readings as readonly ReadingRecord[] };

    expect(rowOf(await homeAt("", records), "Documentos")).toBe(
      row(`<span class="source"><strong>Documentos</strong><span>${words}</span></span>`, "/documentos"),
    );
  });

  it("puts the bank first, then WhatsApp, then the documents, each with its icon, the rows that link with a mark that they open", async () => {
    const page = await wholePage("");
    const sheet = /<section class="sheet panel" aria-labelledby="fontes">.*?<\/section>/.exec(page)?.[0] ?? "";
    const iconOf = (strokes: string) =>
      `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${strokes}</svg>`;
    const right = iconOf('<path d="m9 6 6 6-6 6"/>');

    expect(sheet).toMatch(
      /^<section class="sheet panel" aria-labelledby="fontes"><div class="sheet-head"><h2 id="fontes">Fontes<\/h2><\/div><ul class="sources">/,
    );
    expect([...sheet.matchAll(/<strong>(\w+)<\/strong>/g)].map((match) => match[1])).toEqual([
      "Banco",
      "WhatsApp",
      "Documentos",
    ]);
    expect(sheet).toContain(
      `<li><a href="/dinheiro?periodo=total">${iconOf(
        '<path d="M3.5 9.5 12 4.5l8.5 5"/><path d="M5 10v7.5M9.5 10v7.5M14.5 10v7.5M19 10v7.5M3.5 20h17"/>',
      )}<span class="source"><strong>Banco</strong>`,
    );
    expect(sheet).toContain(
      "</span></span>" +
        `${right}</a></li><li><div>${iconOf(
          '<path d="M5 18.5V6.8A1.8 1.8 0 0 1 6.8 5h10.4A1.8 1.8 0 0 1 19 6.8v7.4a1.8 1.8 0 0 1-1.8 1.8H8.5z"/>' +
            '<path d="M9 9.5h6M9 12.5h4"/>',
        )}<span class="source"><strong>WhatsApp</strong>`,
    );
    expect(sheet).toMatch(/<li><a href="\/documentos"><svg class="ic"[^>]*><path d="M7 3\.5h7l4 4V19/);
    expect(sheet).toMatch(
      new RegExp(`</span></span>${right.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</a></li></ul></section>$`),
    );
  });
});

describe("accept-home-latest-movements: the five latest movements that count, of everything kept", () => {
  /** A row of the latest movements, as the page writes it. */
  const rowOf = (who: string, signed: string, day: string) =>
    `<li><span class="who">${who}</span><span class="amount">${signed}</span><span class="date">${day}</span>` +
    '<span class="badge-cell"><span class="badge bank"><svg viewBox="0 0 12 12" aria-hidden="true" focusable="false">' +
    '<circle cx="6" cy="6" r="6"/><path d="M3.4 6.2 5.1 7.9 8.7 4.3"/></svg>No banco</span></span></li>';
  const plus = (written: string) => `<span class="amt">+<span class="cur">R$ </span>${written}</span>`;
  const minus = (written: string) => `<span class="amt">−<span class="cur">R$ </span>${written}</span>`;

  it("lists the five latest that count, newest first, by who or what each says, with its day, its signed amount and the bank's badge", async () => {
    const bank = bankOf([...weekMovements(), lateFriday(), invested()]);
    const early = invented("early", {
      date: "2026-01-05T12:00:00.000Z",
      description: "Mais antigo",
      counterparty: "X",
    });

    expect(latestOf(await homeAt("", recordsWith(bankOf([...weekMovements(), lateFriday(), invested(), early]))))).toBe(
      '<section class="sheet panel" aria-labelledby="ultimos-movimentos"><div class="sheet-head"><h2 ' +
        'id="ultimos-movimentos">Últimos movimentos</h2><a href="/dinheiro?periodo=total">Ver todos</a></div>' +
        '<ul class="latest">' +
        rowOf("Posto Inventado", minus("45,00"), "10/01/2026") +
        rowOf("Cliente Noturno", plus("150,00"), "09/01/2026") +
        rowOf("Pagamento de boleto inventado", minus("89,90"), "09/01/2026") +
        rowOf("Cliente Inventado", plus("5.000,00"), "09/01/2026") +
        rowOf("Cliente Inventado", plus("800,00"), "09/01/2026") +
        "</ul></section>",
    );
    expect(latestOf(await homeAt("", recordsWith(bank)))).not.toContain("Mais antigo");
  });

  it("lists the same whatever the period, even one with no movement", async () => {
    const latest = latestOf(await homeAt(""));

    expect(latest).toContain(rowOf("Posto Inventado", minus("45,00"), "10/01/2026"));
    for (const query of ["?periodo=dia", "?periodo=outro", "?de=2025-01-01&ate=2025-01-02", "?de=x"]) {
      expect(latestOf(await homeAt(query, recordsWith(week()), "2026-03-01"))).toBe(latest);
    }
  });

  it("is left out when no movement counts, or none is kept", async () => {
    const own = bankOf([invested(), invented("t", { classification: "internal_transfer" })]);
    for (const records of [recordsWith(own), emptyRecords, recordsWith(bankOf([]))]) {
      const page = await homeAt("", records);

      expect(page).not.toContain("Últimos movimentos");
      expect(page).toMatch(/<\/section><\/div><\/div><\/main>$/);
    }
  });

  it("lists, for any movements kept, the five latest the engine says count, newest first", async () => {
    await fc.assert(
      fc.asyncProperty(someMovements, someQuery, async (movements, query) => {
        const bank = bankOf(movements, { from: "2026-01-01", to: "2026-01-31" });
        const sheet = latestOf(await homeAt(query, recordsWith(bank), "2026-01-20")) ?? "";
        const expected = moneyMoved(bank, undefined, jobTimeZone, nothingSaid)
          .rows.filter((row) => row.own === undefined)
          .slice(0, 5)
          .map(({ movement }) => [
            movement.counterparty ?? movement.description,
            signedAmount(movement.amount, movement.direction),
          ]);

        expect(
          [
            ...sheet.matchAll(
              /<span class="who">([^<]*)<\/span><span class="amount">(.*?)<\/span><span class="date">/g,
            ),
          ].map((match) => match.slice(1)),
        ).toEqual(expected);
      }),
    );
  });

  it("writes the amount of a movement that counts with the sign of its direction, never a zero", async () => {
    const bank = bankOf([
      invented("small", { amount: centavos(1), direction: "out", counterparty: "Banco Inventado" }),
    ]);

    expect(latestOf(await homeAt("", recordsWith(bank)))).toContain(
      rowOf("Banco Inventado", minus("0,01"), "10/01/2026"),
    );
  });
});
