import { describe, expect, it } from "vitest";
import { allocate, type Obligation, ownSide, type Payment } from "../../src/core/ledger.ts";
import type { Person } from "../../src/core/people.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { respond } from "../../src/web/respond.ts";
import { stylesheet } from "../../src/web/stylesheet.ts";
import { accepted, allocation, ledgerOf, owed, paid, reais } from "../core/support.ts";
import { bankOf, invented } from "./money-support.ts";
import { codeOf, holding, keys, mainOf, withoutIcons } from "./support.ts";

// What the business and each person owe each other, on a person's page, in the list of Pessoas and on Hoje, over an
// invented business: a client who owes it, a supplier it owes with one payment put towards it, a painter with something
// open each way, a neighbour with everything settled and a friend with nothing agreed. Every name, id, amount and job is
// invented.

const person = (id: string, name: string): Person => ({ id: `person:${id}`, name, identifiers: [] });

const client = person("cliente", "Clara Cliente");
const supplier = person("deposito", "Depósito Fornecedor");
const painter = person("pintor", "Paulo Pintor");
const neighbour = person("vizinha", "Vera Vizinha");
const friend = person("amigo", "Abel Amigo");
const own: Person = { id: ownSide, name: "Empreiteiro Inventado", identifiers: [] };

/** An obligation of `amount` reais: `who` owing the business when `way` is `in`, the business owing them when `out`. */
const agreed = (id: string, who: Person, way: "in" | "out", amount: number, job = "cozinha"): Obligation =>
  owed(id, amount, {
    debtor: way === "in" ? who.id : ownSide,
    creditor: way === "in" ? ownSide : who.id,
    job,
  });

/** A payment of `amount` reais towards `obligation`, from its debtor to its creditor, for its job. */
const towards = (id: string, obligation: Obligation, amount: number): Payment =>
  paid(id, amount, { payer: obligation.debtor, receiver: obligation.creditor, job: obligation.job });

/** The business described at the top, with `fields` in place of what it holds. */
function business(fields: Partial<Records> = {}): Records {
  const kitchen = agreed("o1", client, "in", 4200);
  const bathroom = agreed("o2", client, "in", 800, "banheiro");
  const cement = agreed("o3", supplier, "out", 1500);
  const paint = agreed("o4", painter, "out", 650);
  const refund = agreed("o5", painter, "in", 120);
  const fence = agreed("o6", neighbour, "in", 300);
  const deposit = towards("p1", cement, 1000);
  const whole = towards("p2", fence, 300);
  const ledger = ledgerOf(
    [deposit, whole],
    [kitchen, bathroom, cement, paint, refund, fence],
    [allocation(deposit, cement, 1000), allocation(whole, fence, 300)],
  );
  return { ...emptyRecords, ledger, people: [client, supplier, painter, neighbour, friend, own], ...fields };
}

/** The `main` of the page at `address` of `records`, without icons, checked to answer 200. */
async function mainAt(address: string, records: Records = business()): Promise<string> {
  const [path = "", query = ""] = address.split(/(?=\?)/);
  const answer = await respond(
    records,
    { business: undefined, file: holding({}), today: "2026-01-10", keys },
    { method: "GET", path, query },
  );
  expect([address, answer.status]).toEqual([address, 200]);
  return withoutIcons(mainOf(String(answer.body)));
}

/** The address of the page of `who`. */
const pageOf = (who: Person) => `/pessoas/${codeOf(`p:${who.id}`)}`;

/** The head of the page of `who` in `records`. */
async function headOf(who: Person, records?: Records): Promise<string> {
  const page = await mainAt(pageOf(who), records);
  const head = page.slice(page.indexOf('<div class="person-head">'));
  return head.slice(0, head.search(/<details|<section/));
}

const reaisOf = (amount: string) => `<span class="amt"><span class="cur">R$ </span>${amount}</span>`;

/** One side of the page's figure: its tag, its label, its amount and how many agreements are open on it. */
const side = (way: "due" | "owe", label: string, amount: string, count: string) =>
  `<div class="balance ${way}"><span class="label">${label}</span><span class="figure">${reaisOf(amount)}</span>` +
  `<span class="count">${count}</span></div>`;

describe("accept-person-balance-shown: a person's page says, right of their name, what is open with them each way", () => {
  it("says what a person owes the business, as the page's figure, with how many agreements are open", async () => {
    expect(await headOf(client)).toContain(
      '<p class="status">registrada</p></div><div class="person-balance">' +
        `${side("due", "A receber", "5.000,00", "de 2 combinados em aberto")}</div></div>`,
    );
  });

  it("says what the business owes a person, after what was paid towards it, one agreement in the singular", async () => {
    expect(await headOf(supplier)).toContain(
      `<div class="person-balance">${side("owe", "A pagar", "500,00", "em 1 combinado em aberto")}</div>`,
    );
  });

  it("says both sides apart, side by side, the one to receive first, and no total", async () => {
    const head = await headOf(painter);

    expect(head).toContain(
      `<div class="person-balance">${side("due", "A receber", "120,00", "de 1 combinado em aberto")}` +
        `${side("owe", "A pagar", "650,00", "em 1 combinado em aberto")}</div>`,
    );
    expect(head).not.toMatch(/530,00|770,00/);
  });

  it("says Em dia, in the secondary look, when everything agreed was paid", async () => {
    expect(await headOf(neighbour)).toContain(
      '<div class="person-balance"><div class="balance settled"><span class="figure">Em dia</span>' +
        '<span class="count">tudo o que foi combinado está quitado</span></div></div>',
    );
  });

  it("shows nothing of it, never a zero, with nothing agreed, nor on the business's own page or an entry not recorded", async () => {
    for (const who of [friend, own]) {
      const page = await mainAt(pageOf(who));
      expect(page).not.toContain("person-balance");
      expect(page).not.toContain("Em dia");
    }
    const records = business({ people: [own] });
    expect(await mainAt(pageOf(own), records)).not.toContain("person-balance");
  });

  it("follows the allocations: a payment put towards the last of an agreement leaves the person Em dia", async () => {
    const records = business();
    const rest = paid("p3", 500, { payer: ownSide, receiver: supplier.id, job: "cozinha" });
    const ledger = accepted(
      allocate(
        { ...records.ledger, payments: [...records.ledger.payments, rest] },
        {
          id: "a3",
          payment: "p3",
          obligation: "o3",
          amount: reais(500),
        },
      ),
    );

    expect(await headOf(supplier, { ...records, ledger })).toContain('<div class="balance settled">');
  });

  it("puts the figure right of the name block, and under it on a phone, the amounts in the colours of their side", () => {
    const css = stylesheet();

    expect(css).toContain(".person-head:has(> .person-balance) { grid-template-columns: auto minmax(0, 1fr) auto; }");
    expect(css).toContain(".balance.due .figure .amt { color: var(--receive); }");
    expect(css).toContain(".balance.owe .figure .amt { color: var(--pay); }");
    expect(css).toContain(".balance.settled .figure { color: var(--ink-2);");
    expect(css).toMatch(/@media \(max-width: 600px\) \{[^}]*\{[\s\S]*\.person-balance \{ grid-column: 1 \/ -1;/);
  });
});

/** The cell of the column Saldo in the row of the list at `address` for the entry whose name is `name`. */
async function cellOf(name: string, address = "/pessoas", records?: Records): Promise<string | undefined> {
  const page = await mainAt(address, records);
  const row = page.split("<tr ").find((each) => each.includes(`>${name}</a>`)) ?? "";
  return /<td class="num standing" role="cell">.*?<\/td>/.exec(row)?.[0];
}

const dash = '<span class="muted">—</span>';

describe("accept-people-balance-column: the list of Pessoas says what is open with each person, and lists those with something open", () => {
  it("has the column Saldo after Saiu and before Última vez", async () => {
    expect(await mainAt("/pessoas")).toContain(
      '<th class="num" role="columnheader">Entrou</th><th class="num" role="columnheader">Saiu</th>' +
        '<th class="num" role="columnheader">Saldo</th><th role="columnheader">Última vez</th>',
    );
  });

  it("says a receber and a pagar, each on its line, em dia when settled, and a dash with nothing agreed", async () => {
    const line = (way: "due" | "owe", word: string, amount: string) =>
      `<span class="side ${way}"><span class="side-word">${word.replace(" ", "\u00a0")} </span>${reaisOf(amount)}</span>`;

    expect(await cellOf(client.name)).toBe(
      `<td class="num standing" role="cell">${line("due", "a receber", "5.000,00")}</td>`,
    );
    expect(await cellOf(supplier.name)).toBe(
      `<td class="num standing" role="cell">${line("owe", "a pagar", "500,00")}</td>`,
    );
    expect(await cellOf(painter.name)).toBe(
      `<td class="num standing" role="cell">${line("due", "a receber", "120,00")}${line("owe", "a pagar", "650,00")}</td>`,
    );
    expect(await cellOf(neighbour.name)).toBe(
      '<td class="num standing" role="cell"><span class="settled">em dia</span></td>',
    );
    expect(await cellOf(friend.name)).toBe(`<td class="num standing" role="cell">${dash}</td>`);
  });

  it("gives an entry nobody recorded a dash, as it has no balance", async () => {
    const shop = invented("m1", { counterparty: "Loja Inventada", direction: "out", classification: "expense" });

    expect(await cellOf("Loja Inventada", "/pessoas", business({ bank: bankOf([shop]) }))).toBe(
      `<td class="num standing" role="cell">${dash}</td>`,
    );
  });

  it("offers the chip Com saldo after the others, with how many people have something open either way", async () => {
    const page = await mainAt("/pessoas");

    expect(page).toContain(
      '<a href="/pessoas?mostrar=registradas">Registradas<span class="n">5</span></a>' +
        '<a href="/pessoas?mostrar=saldo">Com saldo<span class="n">3</span></a></div>',
    );
  });

  it("lists under mostrar=saldo only the people with something open, the chip marked as current", async () => {
    const page = await mainAt("/pessoas?mostrar=saldo");
    const names = [...page.matchAll(/<span class="person-text"><a href="[^"]*">([^<]*)<\/a>/g)].map(
      (match) => match[1],
    );

    expect(names).toEqual([client.name, supplier.name, painter.name]);
    expect(page).toContain(
      '<a href="/pessoas?mostrar=saldo" aria-current="true">Com saldo<span class="n">3</span></a>',
    );
    expect(page).toMatch(/^<main id="conteudo"><h1 class="people-title">Pessoas<span class="n">3<\/span><\/h1>/);
  });

  it("has no chip when nobody has anything open, and says nobody is listed when the filter is asked for", async () => {
    const records = business({ people: [neighbour, friend] });

    expect(await mainAt("/pessoas", records)).not.toContain("Com saldo");
    expect(await mainAt("/pessoas?mostrar=saldo", records)).toContain(
      '<p class="sheet empty">Ninguém com essa situação. <a href="/pessoas">Ver todas</a></p>',
    );
  });

  it("stacks the balance on a phone where the money goes, in the same look, nothing scrolling sideways", () => {
    const css = stylesheet();
    const stacked = css.slice(css.indexOf(" * The list of Pessoas is drawn stacked"));

    expect(stacked).toMatch(
      /^[^@]*@media \(max-width: 723px\), \(min-width: 900px\) and \(max-width: 979px\) \{\n {2}table\.people, /,
    );

    expect(stacked).toContain('grid-template-areas: "who ask" "where date" "in out" "balance balance";');
    expect(stacked).toContain("table.people td.standing { grid-area: balance; text-align: left; }");
    expect(css).toContain("table.people td.standing { white-space: normal; }");
    expect(css).toContain(
      "@media (min-width: 601px) and (max-width: 1199px) {\n  table.people th, table.people td { padding-left: 6px;",
    );
    expect(css).toContain("table.people td.standing .side { display: block; }");
  });
});

/** The sheet Combinados em aberto of Hoje for `records`, if it has one. */
async function openSheetOf(records: Records = business()): Promise<string | undefined> {
  const page = await mainAt("/", records);
  return /<section class="sheet panel" aria-labelledby="em-aberto">.*?<\/section>/.exec(page)?.[0];
}

describe("accept-home-open-agreements: Hoje says what is open of what was agreed, each way, over everyone", () => {
  const note = '<p class="note open-note">Só o que foi combinado e registrado aqui. Não é o saldo do banco.</p>';
  const line = (way: "due" | "owe", label: string, amount: string, people: string) =>
    `<li><a href="/pessoas?mostrar=saldo"><span class="open-label">${label}</span>` +
    `<span class="open-amount ${way}">${reaisOf(amount)}</span><span class="open-count">${people}</span></a></li>`;

  it("totals each side over the people, with how many people, each line a link to the people with something open", async () => {
    expect(await openSheetOf()).toBe(
      '<section class="sheet panel" aria-labelledby="em-aberto"><div class="sheet-head"><h2 id="em-aberto">' +
        'Combinados em aberto</h2></div><ul class="open-sides">' +
        `${line("due", "A receber", "5.120,00", "de 2 pessoas")}${line("owe", "A pagar", "1.150,00", "a 2 pessoas")}` +
        `</ul>${note}</section>`,
    );
  });

  it("shows a side only when it has something, one person in the singular", async () => {
    expect(await openSheetOf(business({ people: [supplier] }))).toContain(
      `<ul class="open-sides">${line("owe", "A pagar", "500,00", "a 1 pessoa")}</ul>`,
    );
    expect(await openSheetOf(business({ people: [client] }))).toContain(
      `<ul class="open-sides">${line("due", "A receber", "5.000,00", "de 1 pessoa")}</ul>`,
    );
  });

  it("comes after A conferir in the main column", async () => {
    expect(await mainAt("/")).toMatch(
      /<div class="cols"><div class="stack"><section class="sheet panel" aria-labelledby="a-conferir">.*?<\/section><section class="sheet panel" aria-labelledby="em-aberto">/,
    );
  });

  it("is absent when nothing is open: everything settled, nothing agreed, or only with the business's own record", async () => {
    expect(await openSheetOf(business({ people: [neighbour, friend] }))).toBeUndefined();
    expect(await openSheetOf(emptyRecords)).toBeUndefined();
    const page = await mainAt("/", business({ people: [neighbour] }));
    expect(page).not.toContain("em-aberto");
    expect(page).toMatch(
      /<div class="cols"><div class="stack"><section class="sheet panel" aria-labelledby="a-conferir">.*?<\/section><\/div><div class="stack">/,
    );
  });
});
