import { describe, expect, it } from "vitest";
import type { Message } from "../../src/core/conversation.ts";
import { centavos } from "../../src/core/money.ts";
import type { Identifier, Person } from "../../src/core/people.ts";
import type { Change, Proposal } from "../../src/core/proposals.ts";
import type { Records } from "../../src/store/rows.ts";
import { chooseDays } from "../../src/web/money-period.ts";
import { respond } from "../../src/web/respond.ts";
import { stylesheet } from "../../src/web/stylesheet.ts";
import { fetchedFile } from "../core/conversation-support.ts";
import { absent, readFile } from "../core/reading-support.ts";
import { bankOf, invented } from "./money-support.ts";
import {
  codeOf,
  contents,
  gravel,
  holding,
  kept,
  keys,
  late,
  mainOf,
  png,
  quote,
  readingOf,
  recordsOf,
  sand,
  withoutIcons,
} from "./support.ts";

// Pessoas over an invented town: Marina recorded, writing in the chat, paying at the bank and named on a receipt; the
// contractor and a sender with no name in the chat; the depot on the receipt; two shops at the bank; and questions of
// who is who that wait. Every name, number, amount and text here is invented.

const name = (value: string): Identifier => ({ kind: "name", value });
const tax = (value: string): Identifier => ({ kind: "tax-number", value });
const chat = (value: string): Identifier => ({ kind: "chat-sender", source: "wacli", value });

const marinaChat = "5500000000021@s.whatsapp.net";
const strangerChat = "5500000000033@s.whatsapp.net";
const depotTax = "00000000000000";

const marina: Person = {
  id: "person:marina",
  name: "Marina Lopes",
  identifiers: [chat(marinaChat), name("cliente inventado")],
};

/** A message of words, `n`, at `at`, from `sender` under `senderName`. */
const said = (n: number, at: string, sender: string, senderName: string | undefined): Message => ({
  ...sand,
  message: `3EB0INVENTED${n}`,
  at,
  sender,
  senderName,
  text: "Bom dia",
  attachment: undefined,
});

/** A proposal under `id` that waits, holding `changes`. */
const proposalOf = (id: string, changes: readonly Change[]): Proposal => ({
  id,
  state: "suggested",
  version: 1,
  changes,
  decisions: [],
});

const proposals = {
  depot: proposalOf("who-is-who:depot", [{ kind: "add-identifier", person: marina.id, identifier: tax(depotTax) }]),
  stranger: proposalOf("who-is-who:stranger", [
    { kind: "record-person", person: { id: "person:vizinho", name: "Vizinho", identifiers: [chat(strangerChat)] } },
  ]),
};

/** The town: the records described at the top. */
function town(): Records {
  const messages = [
    gravel,
    said(1, "2026-01-05T12:10:00Z", marinaChat, "Marina"),
    said(2, "2026-01-10T02:30:00Z", marinaChat, "Marina"),
    said(3, "2026-01-08T11:00:00Z", strangerChat, undefined),
  ];
  const reading = readingOf({
    payer: {
      name: { state: "read", value: "Cliente Inventado", excerpt: "Cliente: Cliente Inventado" },
      taxNumber: absent,
    },
  });
  return {
    ...recordsOf({
      observations: messages.map((message) => kept(message)),
      attachments: [fetchedFile(gravel, contents.gravel)],
      readings: [readFile(contents.gravel, reading)],
      proposals: [proposals.depot, proposals.stranger],
    }),
    bank: bankOf([
      invented("m1", {
        counterparty: "Cliente Inventado",
        amount: centavos(5_000_00),
        date: "2026-01-06T15:00:00.000Z",
      }),
      invented("m2", {
        counterparty: "Cliente Inventado",
        amount: centavos(200_00),
        direction: "out",
        classification: "expense",
        date: "2026-01-09T12:00:00.000Z",
      }),
      invented("p1", {
        counterparty: "Auto Posto Avenida",
        amount: centavos(129_90),
        direction: "out",
        classification: "expense",
        date: "2026-01-08T14:00:00.000Z",
      }),
      invented("p2", {
        counterparty: "Mercado Central",
        amount: centavos(45_10),
        direction: "out",
        classification: "expense",
        date: "2026-01-10T10:20:00.000Z",
      }),
      invented("u1", { counterparty: undefined }),
    ]),
    people: [marina],
  };
}

/** The answer to a GET of `address`, a path and maybe a query, of `records`, on the invented Saturday. */
const get = (address: string, records: Records = town()) => {
  const [path = "", query = ""] = address.split(/(?=\?)/);
  return respond(
    records,
    { business: "Empreiteiro", file: holding({ [contents.gravel]: png }), today: "2026-01-10", keys },
    { method: "GET", path, query },
  );
};

/** The `main` of the page at `address`, without icons, checked to answer 200. */
async function mainAt(address: string, records?: Records): Promise<string> {
  const answer = await get(address, records);
  expect(answer.status).toBe(200);
  return withoutIcons(mainOf(String(answer.body)));
}

/** The address of the entry whose key is `key`: `/pessoas/` and the code of the key. */
const entryAt = (key: string, query = "") => `/pessoas/${codeOf(key)}${query}`;

/** The key of the entry of nobody's listed under `identifier`. */
const keyOfNobody = (identifier: Identifier) => `n:${JSON.stringify(identifier, ["kind", "source", "value"])}`;

const marinaPath = entryAt("p:person:marina");
const contractorKey = keyOfNobody(chat(String(gravel.sender)));
const strangerKey = keyOfNobody(chat(strangerChat));
const depotKey = keyOfNobody(tax(depotTax));
const postKey = keyOfNobody(name("auto posto avenida"));
const marketKey = keyOfNobody(name("mercado central"));

/** The names of the entries the list at `address` shows, in order. */
async function namesAt(address: string, records?: Records): Promise<readonly string[]> {
  return [...(await mainAt(address, records)).matchAll(/<span class="person-text"><a href="[^"]*">([^<]*)<\/a>/g)].map(
    (match) => String(match[1]),
  );
}

/** The row of the list of `records` for the entry whose key is `key`, without its avatar and name. */
async function rowOf(key: string, records?: Records): Promise<string> {
  const page = await mainAt("/pessoas", records);
  const start = page.indexOf(`<a href="${entryAt(key)}">`);
  return page.slice(page.indexOf("</a>", start) + 4, page.indexOf("</tr>", start));
}

const reais = (amount: string) => `<span class="amt"><span class="cur">R$ </span>${amount}</span>`;
const dash = '<span class="muted">—</span>';

describe("accept-people-list: /pessoas lists everyone the business deals with, the people recorded first, each a link to their page", () => {
  it("is titled Pessoas, marked in the navigation after A conferir, with how many it lists", async () => {
    const answer = await get("/pessoas");
    const page = String(answer.body);

    expect(answer.status).toBe(200);
    expect(page).toContain("<title>Pessoas · Work Ledger</title>");
    expect(page).toMatch(/<a href="\/conferir">.*A conferir.*<\/a><\/li><li><a href="\/pessoas" aria-current="page">/);
    expect(await mainAt("/pessoas")).toMatch(
      /^<main id="conteudo"><h1 class="people-title">Pessoas<span class="n">6<\/span><\/h1>/,
    );
  });

  it("lists the people recorded first, then those in the chat, in the documents and only at the bank, each by money, then by name", async () => {
    expect(await namesAt("/pessoas")).toEqual([
      "Marina Lopes",
      "Empreiteiro Inventado",
      "Remetente sem nome",
      "Depósito Exemplo Ltda",
      "Auto Posto Avenida",
      "Mercado Central",
    ]);
  });

  it("states the role of each part of the table, so that it reads as one when drawn stacked on a phone", async () => {
    expect(await mainAt("/pessoas")).toContain(
      '<div class="sheet table"><table class="people" role="table"><thead role="rowgroup"><tr role="row">' +
        '<th role="columnheader">Pessoa</th><th role="columnheader">Onde aparece</th>' +
        '<th class="num" role="columnheader">Entrou</th><th class="num" role="columnheader">Saiu</th>' +
        '<th class="num" role="columnheader">Saldo</th><th role="columnheader">Última vez</th>' +
        '<th class="num" role="columnheader">A conferir</th></tr></thead>' +
        '<tbody role="rowgroup"><tr class="link" role="row"><td class="who" role="cell"><span class="person">' +
        '<span class="av t6" aria-hidden="true">ML</span><span class="person-text">' +
        `<a href="${marinaPath}">Marina Lopes</a><span class="status">registrada</span></span></span></td>`,
    );
  });

  it("shows where a person appears, what came in and went out at the bank, the last day seen and what waits", async () => {
    expect(await rowOf("p:person:marina")).toBe(
      '<span class="status">registrada</span></span></span></td>' +
        '<td class="where" role="cell">2\u00a0mensagens\u00a0· 2\u00a0movimentos\u00a0· 1\u00a0documento</td>' +
        `<td class="num in" role="cell"><span class="word">entrou </span>${reais("5.000,00")}</td>` +
        `<td class="num out" role="cell"><span class="word">saiu </span>${reais("200,00")}</td>` +
        `<td class="num standing" role="cell">${dash}</td>` +
        '<td class="date" role="cell">09/01/2026</td><td class="num ask" role="cell"><span class="pill">1</span></td>',
    );
  });

  it("shows a dash for money and the last day where they are not known, one message or movement in the singular, and nothing when nothing waits", async () => {
    expect(await rowOf(contractorKey)).toBe(
      '<span class="status">ainda não registrada</span></span></span></td>' +
        '<td class="where" role="cell">1\u00a0mensagem</td>' +
        `<td class="num in" role="cell">${dash}</td><td class="num out" role="cell">${dash}</td>` +
        `<td class="num standing" role="cell">${dash}</td>` +
        '<td class="date" role="cell">09/01/2026</td><td class="num ask" role="cell"></td>',
    );
    expect(await rowOf(depotKey)).toContain(
      `<td class="where" role="cell">1\u00a0documento</td><td class="num in" role="cell">${dash}</td>` +
        `<td class="num out" role="cell">${dash}</td><td class="num standing" role="cell">${dash}</td>` +
        `<td class="date" role="cell">${dash}</td>`,
    );
    expect(await rowOf(postKey)).toContain(
      '<td class="where" role="cell">1\u00a0movimento</td>' +
        `<td class="num in zero" role="cell"><span class="word">entrou </span>${reais("0,00")}</td>` +
        `<td class="num out" role="cell"><span class="word">saiu </span>${reais("129,90")}</td>` +
        `<td class="num standing" role="cell">${dash}</td><td class="date" role="cell">08/01/2026</td>`,
    );
    expect(await rowOf(marketKey)).toContain('<td class="date" role="cell">10/01/2026</td>');
  });

  it("marks a side of the money with nothing on it as zero, to be drawn quiet, but not an amount or a dash", async () => {
    const cells = async (key: string, records?: Records) =>
      [...(await rowOf(key, records)).matchAll(/<td class="(num (?:in|out)[^"]*)"/g)].map((match) => match[1]);

    expect(await cells(postKey)).toEqual(["num in zero", "num out"]);
    expect(await cells("p:person:marina")).toEqual(["num in", "num out"]);
    expect(await cells(contractorKey)).toEqual(["num in", "num out"]);
    const paidIn = {
      ...town(),
      bank: bankOf([invented("m1", { counterparty: "Auto Posto Avenida", amount: centavos(10_00) })]),
    };
    expect(await cells(postKey, paidIn)).toEqual(["num in", "num out zero"]);
  });

  it("names one with no name as a sender with no name, its circle a question mark, never by its id", async () => {
    const page = await mainAt("/pessoas");

    expect(page).toContain(
      '<span class="av unknown" aria-hidden="true">?</span><span class="person-text">' +
        `<a href="${entryAt(strangerKey)}">Remetente sem nome</a><span class="status">ainda não registrada</span>`,
    );
    expect(page.replace(/<[^>]*>/g, " ")).not.toMatch(/whatsapp|5500000000|person:/);
  });

  it("says, in one muted line, what has no identity, each part only when there is any", async () => {
    expect(await mainAt("/pessoas")).toContain(
      '</table></div><p class="note unidentified">Sem identificação: 1 movimento sem nome de quem pagou ou recebeu.</p></main>',
    );
    const records = town();
    const unnamed = (message: Message) => ({ ...message, sender: undefined, senderName: undefined });
    const many = {
      ...records,
      conversations: {
        ...records.conversations,
        observations: records.conversations.observations.map((each) => ({ ...each, message: unnamed(each.message) })),
      },
      bank: bankOf([invented("u1"), invented("u2")]),
      readings: [
        readFile(
          contents.gravel,
          readingOf({ payer: { name: absent, taxNumber: absent }, receiver: { name: absent, taxNumber: absent } }),
        ),
      ],
    };
    expect(await mainAt("/pessoas", many)).toContain(
      '<p class="note unidentified">Sem identificação: 4 mensagens de remetentes sem identificação, 2 movimentos sem ' +
        "nome de quem pagou ou recebeu, 2 partes de documentos sem nome.</p>",
    );
  });

  it("says what to import when nobody appears, with no chips and no table", async () => {
    expect(await mainAt("/pessoas", recordsOf({}))).toBe(
      '<main id="conteudo"><h1 class="people-title">Pessoas<span class="n">0</span></h1>' +
        '<p class="sheet empty">Ninguém ainda: importe uma conversa ou o extrato do banco.</p></main>',
    );
  });

  it("lists, initials aside, the people recorded who appear nowhere, with a dash for where", async () => {
    const records = {
      ...recordsOf({}),
      people: [{ id: "person:ana", name: "Ana da Silva", identifiers: [name("ana")] }],
    };

    expect(await mainAt("/pessoas", records)).toContain(
      `<span class="av t1" aria-hidden="true">AS</span><span class="person-text"><a href="${entryAt("p:person:ana")}">` +
        `Ana da Silva</a><span class="status">registrada</span></span></span></td><td class="where" role="cell">${dash}</td>`,
    );
  });
});

describe("accept-people-filters: the chips list the people recorded, those in the chat, in the documents or only at the bank", () => {
  it("shows Todas and each filter that lists anyone, with how many, the one listed marked", async () => {
    expect(await mainAt("/pessoas")).toContain(
      '<div class="chips" role="group" aria-label="Filtrar pessoas"><a href="/pessoas" aria-current="true">Todas' +
        '<span class="n">6</span></a><a href="/pessoas?mostrar=registradas">Registradas<span class="n">1</span></a>' +
        '<a href="/pessoas?mostrar=conversa">Na conversa<span class="n">3</span></a>' +
        '<a href="/pessoas?mostrar=documentos">Nos documentos<span class="n">2</span></a>' +
        '<a href="/pessoas?mostrar=banco">Só no banco<span class="n">2</span></a></div>',
    );
    expect(await mainAt("/pessoas?mostrar=banco")).toContain('<a href="/pessoas">Todas<span class="n">6</span></a>');
    expect(await mainAt("/pessoas?mostrar=banco")).toContain(
      '<a href="/pessoas?mostrar=banco" aria-current="true">Só no banco<span class="n">2</span></a>',
    );
  });

  it.each([
    ["registradas", ["Marina Lopes"]],
    ["conversa", ["Marina Lopes", "Empreiteiro Inventado", "Remetente sem nome"]],
    ["documentos", ["Marina Lopes", "Depósito Exemplo Ltda"]],
    ["banco", ["Auto Posto Avenida", "Mercado Central"]],
    [
      "nada",
      [
        "Marina Lopes",
        "Empreiteiro Inventado",
        "Remetente sem nome",
        "Depósito Exemplo Ltda",
        "Auto Posto Avenida",
        "Mercado Central",
      ],
    ],
  ])("lists under ?mostrar=%s those it says, in the list's order, counted in the title", async (filter, names) => {
    const page = await mainAt(`/pessoas?mostrar=${filter}`);

    expect(await namesAt(`/pessoas?mostrar=${filter}`)).toEqual(names);
    expect(page).toContain(`<h1 class="people-title">Pessoas<span class="n">${names.length}</span></h1>`);
  });

  it("leaves out a chip that lists nobody, and says so with a way back when its address is asked for", async () => {
    const records = { ...town(), people: [] };
    const page = await mainAt("/pessoas?mostrar=registradas", records);

    expect(page).not.toContain(">Registradas<");
    expect(page).toContain(
      '<div class="chips" role="group" aria-label="Filtrar pessoas"><a href="/pessoas">Todas<span class="n">7</span></a>' +
        '<a href="/pessoas?mostrar=conversa">Na conversa',
    );
    expect(page).toContain(
      '<a href="/pessoas?mostrar=banco">Só no banco<span class="n">2</span></a></div>' +
        '<p class="sheet empty">Ninguém com essa situação. <a href="/pessoas">Ver todas</a></p>',
    );
  });
});

describe("accept-person-page: /pessoas/<code of a key> is one entry: who, whether recorded, and how it appears", () => {
  it("heads a person's page with the way back, their circle, their name and that they are recorded, titled by their name", async () => {
    const answer = await get(marinaPath);

    expect(String(answer.body)).toContain("<title>Marina Lopes · Work Ledger</title>");
    expect(String(answer.body)).toMatch(/<a href="\/pessoas" aria-current="page">/);
    expect(await mainAt(marinaPath)).toMatch(
      new RegExp(
        '^<main id="conteudo"><a class="back" href="/pessoas">Pessoas</a><div class="person-head">' +
          '<span class="av t6 lg" aria-hidden="true">ML</span><div class="person-id"><h1>Marina Lopes</h1>' +
          '<p class="status">registrada</p></div></div>',
      ),
    );
  });

  it("shows how a person appears, as the cards of A conferir, then the identifiers in words", async () => {
    expect(await mainAt(marinaPath)).toContain(
      '<section class="person-part"><h2 class="section-title">Como aparece</h2><div class="cards">' +
        '<div class="ev-card"><span class="ev-ic"></span><span class="ev-text"><span class="t">Na conversa</span>' +
        '<span class="m">Marina</span><span class="m">2 mensagens</span></span></div>' +
        '<div class="ev-card"><span class="ev-ic"></span><span class="ev-text"><span class="t">No banco</span>' +
        `<span class="m">Cliente Inventado</span><span class="m">2 movimentos: entrou ${reais("5.000,00")}, saiu ` +
        `${reais("200,00")}</span></span></div>` +
        '<div class="ev-card"><span class="ev-ic"></span><span class="ev-text"><span class="t">Nos documentos</span>' +
        '<span class="m">Cliente Inventado</span><span class="m">1 documento, como pagador</span></span></div></div>' +
        '<p class="ids-line">Reconhecido por: quem escreve na conversa · nome «cliente inventado»</p></section>',
    );
  });

  it("says an entry of nobody's is not yet a person, its name or, with none, a sender with no name", async () => {
    expect(await mainAt(entryAt(strangerKey))).toMatch(
      /^<main id="conteudo"><a class="back" href="\/pessoas">Pessoas<\/a><div class="person-head"><span class="av unknown lg" aria-hidden="true">\?<\/span><div class="person-id"><h1>Remetente sem nome<\/h1><p class="status">ainda não registrada<\/p><p class="unconfirmed">Estes registros ainda não foram confirmados como uma pessoa\. /,
    );
    expect(await mainAt(entryAt(contractorKey))).toContain(
      '<h1>Empreiteiro Inventado</h1><p class="status">ainda não registrada</p><p class="unconfirmed">Estes registros ' +
        "ainda não foram confirmados como uma pessoa.</p></div></div>",
    );
  });

  it("says who an appearance of more than one person may be of", async () => {
    const records = {
      ...town(),
      people: [
        { id: "person:matriz", name: "Depósito Matriz", identifiers: [tax(depotTax)] },
        { id: "person:filial", name: "Depósito Filial", identifiers: [name("deposito exemplo")] },
      ],
      proposals: [],
    };
    const key = `a:${JSON.stringify(tax(depotTax), ["kind", "source", "value"])}`;

    expect(await namesAt("/pessoas", records)).toContain("Depósito Exemplo Ltda");
    expect(await mainAt(entryAt(key), records)).toContain(
      '<h1>Depósito Exemplo Ltda</h1><p class="status">pode ser de mais de uma pessoa: Depósito Matriz, Depósito Filial' +
        '</p><p class="unconfirmed">Estes registros ainda não foram confirmados como uma pessoa.</p>',
    );
    expect(await mainAt(entryAt(key), records)).toContain(
      '<p class="ids-line">Reconhecido por: CPF ou CNPJ 00000000000000 · nome «deposito exemplo»</p>',
    );
  });

  it.each([
    "/pessoas/nada",
    "/pessoas/",
    "/pessoas/%E0%A4%A",
    entryAt("p:person:ninguem"),
    entryAt(keyOfNobody(name("ninguem"))),
    entryAt(`a:${JSON.stringify(tax(depotTax))}`),
    `/pessoas/${encodeURIComponent("p:person:marina")}`,
    "/pessoas/p:person:marina",
    `/pessoas/${encodeURIComponent(strangerKey)}`,
    `/pessoas/${codeOf("p:person:marina").toUpperCase()}`,
    `/pessoas/${codeOf("person:marina")}`,
    `${marinaPath}/`,
  ])("answers %s, of no entry's code, with the page not found", async (address) => {
    const answer = await get(address);

    expect(answer.status).toBe(404);
    expect(String(answer.body)).toContain("<title>Página não encontrada · Work Ledger</title>");
  });

  it("shows no invented balance or role, and what was agreed only under Combinados", async () => {
    for (const key of ["p:person:marina", contractorKey, depotKey, postKey]) {
      expect(await mainAt(entryAt(key))).not.toMatch(
        /Saldo|Acordo|Papel|Linha do tempo|Pagamento em dinheiro registrado/i,
      );
    }
  });
});

describe("accept-person-money: an entry's page shows its money at the bank in a period, Total unless the address says otherwise", () => {
  it("shows the period control, what came in and went out, and the movements, over everything by default", async () => {
    const page = await mainAt(marinaPath);

    expect(page).toContain(
      '<div class="entry-period">' +
        `<div class="period"><div class="seg" role="group" aria-label="Período"><a href="${marinaPath}?periodo=dia">Dia</a>`,
    );
    expect(page).toContain(`<a href="${marinaPath}?periodo=total" aria-current="true">Total</a>`);
    expect(page).toContain(
      '<div class="figures two"><section class="sheet"><h3>Entrou</h3>' +
        `<p class="figure">${reais("5.000,00")}</p><p class="count">1 movimento</p></section>` +
        `<section class="sheet"><h3>Saiu</h3><p class="figure">${reais("200,00")}</p>` +
        '<p class="count">1 movimento</p></section></div><div class="sheet table"><table class="money" role="table">',
    );
    expect(page).toContain('<td class="who" role="cell">Cliente Inventado</td>');
    expect(page).toContain('<tr role="row"><td colspan="3" role="cell">Total que conta, 2 movimentos</td>');
  });

  it("shows only the period's movements, and says so when it has none", async () => {
    expect(await mainAt(`${marinaPath}?de=2026-01-09&ate=2026-01-09`)).toContain("Total que conta, 1 movimento</td>");
    expect(await mainAt(`${marinaPath}?periodo=dia`)).toContain(
      '<p class="count">nenhum movimento</p></section></div><p class="sheet empty">Nenhum movimento neste período.</p>' +
        "</section>",
    );
  });

  it("shows everything when the period asked is not valid, and how to choose the days for Outro", async () => {
    expect(await mainAt(`${marinaPath}?de=2026-01-11&ate=2026-01-05`)).toContain(
      '<p class="line">O período pedido não é válido; mostrando tudo.</p>',
    );
    expect(await mainAt(`${marinaPath}?periodo=outro`)).not.toContain('class="figures');
  });

  it("leaves the money out of the page of an entry never at the bank", async () => {
    expect(await mainAt(entryAt(contractorKey))).not.toContain("Dinheiro");
    expect(await mainAt(entryAt(postKey))).toContain('<h2 class="section-title">Dinheiro</h2>');
  });
});

describe("accept-person-documents-and-chat: an entry's page lists its documents, as which party, and its messages in the chat", () => {
  it("lists each document read where the entry is a party, with its total, its date and as which", async () => {
    expect(await mainAt(marinaPath)).toContain(
      '<section class="person-part"><h2 class="section-title">Documentos</h2><ul class="sheet rows"><li>' +
        `<a href="/documentos/${contents.gravel}"><span class="item">Recibo<span class="sub">${reais("480,00")} · ` +
        "14/01/2026 · como pagador</span></span></a></li></ul></section>",
    );
    expect(await mainAt(entryAt(depotKey))).toContain("14/01/2026 · como recebedor</span>");
  });

  it("accept-conversation-page: interleaves the whole group and the person's bank cards under one period", async () => {
    const page = await mainAt(marinaPath);
    expect(page.match(/aria-label="Período"/g)).toHaveLength(1);
    expect(page).toMatch(/Combinados<.*entry-period.*id="conversa".*Dinheiro<.*Documentos</);
    const stream = page.split('id="conversa"')[1]?.split("</section>")[0] ?? "";
    expect(stream).toContain(
      '<h2 class="section-title">Conversa</h2><p class="note">4 mensagens e 2 movimentos no período.</p>',
    );
    expect(stream).toMatch(
      /05\/01\/2026.*Bom dia.*09:10.*06\/01\/2026.*5\.000,00.*08\/01\/2026.*Remetente sem nome.*09\/01\/2026.*200,00.*Nota da brita.*23:30/,
    );
    expect(stream).toContain(`<a class="sender" href="${entryAt(contractorKey)}">Empreiteiro Inventado</a>`);
    expect(stream).toContain(
      `<a class="chat-file" href="/documentos/${contents.gravel}">Recibo · ${reais("480,00")}</a>`,
    );
    expect(stream).not.toContain("Marina");
    expect(stream).toContain('</li></ol><h3 class="chat-day">06/01/2026</h3>');
    expect(stream).toContain('</li><li class="bubble"><strong>');
    expect(stream.match(/No banco/g)).toHaveLength(2);
    expect(stream.match(/class="sheet pair-move"/g)).toHaveLength(2);
    expect(stream).not.toContain("Total que conta");
  });

  it("accept-conversation-page: uses local dates, counts only the kinds present and shares the period with Dinheiro", async () => {
    for (const [day, expected] of [
      ["05", "1 mensagem no período."],
      ["06", "1 movimento no período."],
      ["09", "2 mensagens e 1 movimento no período."],
      ["10", "Nada nesta conversa no período."],
    ]) {
      const page = await mainAt(`${marinaPath}?de=2026-01-${day}&ate=2026-01-${day}`);
      expect(page).toContain(`<p class="note">${expected}</p>`);
      expect(page.includes("23:30")).toBe(day === "09");
      expect(page.includes("Movimento inventado")).toBe(day === "06" || day === "09");
      expect(page.includes('class="chat-day"')).toBe(day !== "10");
    }
    expect(await mainAt(entryAt(strangerKey))).toContain("4 mensagens no período.");
    expect(await mainAt(entryAt(depotKey))).not.toContain("entry-period");
    expect(await mainAt(`${marinaPath}?periodo=outro`)).not.toMatch(/id="conversa"|<h2 class="section-title">Dinheiro/);
  });

  it("accept-conversation-page: marks replies and forwards and keeps captions with files that have no reading", async () => {
    const message = said(10, "2026-01-08T12:00:00Z", marinaChat, "Marina");
    const other = {
      ...message,
      message: "owner",
      fromOwner: true,
      quotes: "private-id",
      forwarded: true,
      text: undefined,
      attachment: {
        kind: "audio" as const,
        caption: "Voz & som",
        fileName: undefined,
        mimeType: undefined,
        onMachine: false,
      },
    };
    const page = await mainAt(marinaPath, {
      ...town(),
      conversations: { imports: [], observations: [kept(message), kept(other)], attachments: [] },
    });
    expect(page).toContain('<li class="bubble"><p class="words">Bom dia</p><span class="chat-time">09:00</span>');
    expect(page).toContain(
      '<li class="bubble mine"><span class="chat-meta">respondendo a uma mensagem</span><span class="chat-meta">encaminhada</span><p class="words">Voz &amp; som</p><span class="chat-file">Áudio</span>',
    );
    expect(page).not.toContain("private-id");
  });

  it.each([
    ["image", "Imagem"],
    ["video", "Vídeo"],
    ["other", "Anexo"],
    ["document", "Documento"],
  ] as const)("shows an unread %s without inventing a caption or a document link", async (kind, label) => {
    const message = {
      ...gravel,
      text: undefined,
      attachment: { kind, caption: undefined, fileName: undefined, mimeType: undefined, onMachine: false },
    };
    const page = await mainAt(entryAt(contractorKey), recordsOf({ observations: [kept(message)] }));
    expect(page).toContain(
      `<li class="bubble"><span class="chat-file">${label}</span><span class="chat-time">12:05</span></li>`,
    );
    expect(page).not.toContain("undefined");
  });

  it("leaves the amount off the file link when the receipt was read without one", async () => {
    const page = await mainAt(marinaPath, {
      ...town(),
      readings: [readFile(contents.gravel, readingOf({ total: absent }))],
    });
    expect(page).toContain(`<a class="chat-file" href="/documentos/${contents.gravel}">Recibo</a>`);
  });

  it("leaves out the documents and the chat of an entry in neither", async () => {
    const page = await mainAt(entryAt(postKey));

    expect(page).not.toContain("Documentos");
    expect(page).not.toContain("Conversa");
  });
});

describe("accept-people-waiting: what waits for a decision of who is who is counted in the list, and reached from an entry's page", () => {
  it("links an entry of nobody's to the first question that touches it", async () => {
    expect(await mainAt(entryAt(strangerKey))).toContain(
      `<a href="/conferir/${codeOf("who-is-who:stranger")}">Responder em A conferir</a></p>`,
    );
    expect(await mainAt(entryAt(depotKey))).toContain(
      `<a href="/conferir/${codeOf("who-is-who:depot")}">Responder em A conferir</a></p>`,
    );
  });

  it("counts in a pill, in the list, the questions that wait and touch each entry, and none decided", async () => {
    const decided = { ...proposals.depot, state: "rejected" } as const;
    expect(await rowOf(depotKey, { ...town(), proposals: [decided, proposals.stranger] })).toMatch(
      /<td class="num ask" role="cell"><\/td>$/,
    );
    expect(await rowOf(strangerKey)).toMatch(/<td class="num ask" role="cell"><span class="pill">1<\/span><\/td>$/);
  });
});

/** A read party named `name`, with no tax number. */
const named = (name: string) => ({ name: { state: "read", value: name, excerpt: name }, taxNumber: absent }) as const;

/**
 * The town with two documents more: the quote, with no total and no date read, paid by the depot to Marina's name;
 * and the late photo, where Marina's name both receives and pays.
 */
function moreDocuments(): Records {
  const records = town();
  const depot = {
    name: { state: "read", value: "Depósito Exemplo Ltda", excerpt: "x" },
    taxNumber: { state: "read", value: depotTax, excerpt: "x" },
  } as const;
  return {
    ...records,
    conversations: {
      ...records.conversations,
      observations: [...records.conversations.observations, kept(quote), kept(late)],
      attachments: [
        ...records.conversations.attachments,
        fetchedFile(quote, contents.quote),
        fetchedFile(late, contents.late),
      ],
    },
    readings: [
      ...records.readings,
      readFile(
        contents.quote,
        readingOf({ total: absent, date: absent, receiver: named("Cliente Inventado"), payer: depot }),
      ),
      readFile(contents.late, readingOf({ receiver: named("Cliente Inventado"), payer: named("Cliente Inventado") })),
    ],
  };
}

describe("accept-person-documents-and-chat: an entry's documents, each as which party, and none left as nothing", () => {
  it("says as which party the entry is in each document, with only what was read of it", async () => {
    const page = await mainAt(marinaPath, moreDocuments());
    const documents = page.slice(page.indexOf('<h2 class="section-title">Documentos</h2>'), page.indexOf("</ul>"));

    expect(documents).toBe(
      '<h2 class="section-title">Documentos</h2><ul class="sheet rows">' +
        `<li><a href="/documentos/${contents.gravel}"><span class="item">Recibo<span class="sub">${reais("480,00")} · ` +
        "14/01/2026 · como pagador</span></span></a></li>" +
        `<li><a href="/documentos/${contents.quote}"><span class="item">Recibo<span class="sub">como recebedor</span>` +
        "</span></a></li>" +
        `<li><a href="/documentos/${contents.late}"><span class="item">Recibo<span class="sub">${reais("480,00")} · ` +
        "14/01/2026 · como recebedor e pagador</span></span></a></li>",
    );
    expect(await rowOf("p:person:marina", moreDocuments())).toContain(
      '<td class="where" role="cell">2\u00a0mensagens\u00a0· 2\u00a0movimentos\u00a0· 3\u00a0documentos</td>',
    );
    expect(await mainAt(entryAt(depotKey), moreDocuments())).toContain(
      "14/01/2026 · como recebedor</span></span></a></li>" +
        `<li><a href="/documentos/${contents.quote}"><span class="item">Recibo<span class="sub">como pagador</span>`,
    );
  });

  it("goes from one section to the next with nothing between them when some are left out", async () => {
    const contractor = await mainAt(entryAt(contractorKey));
    const post = await mainAt(entryAt(postKey));

    expect(contractor).toMatch(
      /quem escreve na conversa<\/p><\/section><div class="entry-period">.*id="conversa".*<\/section><\/main>$/,
    );
    expect(await mainAt(entryAt(depotKey))).toContain(
      '</section><section class="person-part"><h2 class="section-title">Documentos</h2>',
    );
    expect(post).toContain(
      'tudo o que foi importado</p></div></div><section class="person-part"><h2 class="section-title">Dinheiro</h2>',
    );
    expect(post).toMatch(/<\/tfoot><\/table><\/div><\/section><\/main>$/);
  });

  it("shows no line of identifiers for a person recorded with none, and says nothing imported brings them", async () => {
    const records = { ...recordsOf({}), people: [{ id: "person:sem", name: "Sem Rastro", identifiers: [] }] };

    expect(await mainAt(entryAt("p:person:sem"), records)).toMatch(
      /<div class="cards"><p class="m">Nada do que foi importado traz estes nomes ou números\.<\/p><\/div><\/section><section class="person-part"><h2 class="section-title">Combinados<\/h2>/,
    );
  });
});

describe("accept-people-list: the list's rows, initials and the line of what has no identity", () => {
  it("draws the rows one after the other", async () => {
    expect(await mainAt("/pessoas")).toContain('<span class="pill">1</span></td></tr><tr class="link" role="row">');
  });

  it("says one message, one movement and one party with no identity in the singular", async () => {
    const records = town();
    const nameless = (message: Message) =>
      message.sender === strangerChat ? { ...message, sender: undefined } : message;
    const one = {
      ...records,
      conversations: {
        ...records.conversations,
        observations: records.conversations.observations.map((each) => ({ ...each, message: nameless(each.message) })),
      },
      readings: [readFile(contents.gravel, readingOf())],
    };

    expect(await mainAt("/pessoas", one)).toContain(
      '<p class="note unidentified">Sem identificação: 1 mensagem de remetente sem identificação, 1 movimento sem ' +
        "nome de quem pagou ou recebeu, 1 parte de documento sem nome.</p>",
    );
  });

  it("makes the initials of the first two words that have a letter or a digit, skipping da, de, do and e, in capitals", async () => {
    const people = ["jorge daniel", "Casa 3 Irmãos", "Depósito (Centro)", "ana da silva souza", "e Dona"].map(
      (each, index) => ({ id: `person:${index}`, name: each, identifiers: [] }),
    );
    const page = await mainAt("/pessoas", { ...recordsOf({}), people });

    expect(
      [...page.matchAll(/<span class="av t\d" aria-hidden="true">([^<]*)<\/span>/g)].map((match) => match[1]),
    ).toEqual(["JD", "C3", "DC", "AS", "D"]);
  });
});

describe("accept-movement-near-documents: a movement in an entry's money says which documents it is near", () => {
  it("puts under the description of a movement near a document the line of the money page, and none under the others", async () => {
    const records = town();
    const paid = invented("m3", {
      counterparty: "Cliente Inventado",
      amount: centavos(480_00),
      direction: "out",
      classification: "expense",
      date: "2026-01-11T15:00:00.000Z",
    });
    const page = await mainAt(marinaPath, {
      ...records,
      bank: bankOf([...records.bank.observations.map(({ movement }) => movement), paid]),
    });
    const descriptions = [...page.matchAll(/<td class="desc" role="cell">(.*?)<\/td>/g)].map((match) => match[1]);

    expect(descriptions.slice(0, 3)).toEqual(descriptions.slice(3).reverse());
    expect(descriptions.slice(3)).toEqual([
      'Movimento inventado<span class="bank-text">MOVIMENTO INVENTADO</span>' +
        `<span class="near">Parece com: <a href="/documentos/${contents.gravel}#no-banco">Recibo de 14/01/2026</a></span>`,
      'Movimento inventado<span class="bank-text">MOVIMENTO INVENTADO</span>',
      'Movimento inventado<span class="bank-text">MOVIMENTO INVENTADO</span>',
    ]);
  });
});

describe("accept-person-money: Outro with no days yet", () => {
  it("says how to choose the days, under the period control", async () => {
    expect(await mainAt(`${marinaPath}?periodo=outro`)).toContain(`</div>${chooseDays}`);
  });
});

describe("the visual system: Pessoas' rules", () => {
  it("draws the circles, the pill, the table at middle widths and stacked on a phone", () => {
    const sheet = stylesheet();

    expect(sheet).toContain(".av.unknown { background: var(--sheet-2); border: 1px dashed var(--rule-strong);");
    expect(sheet).toContain(".t1 { background: var(--tint-1); }");
    expect(sheet).toContain(
      "@media (min-width: 601px) and (max-width: 1199px) {\n  table.people th, table.people td { padding-left: 6px;",
    );
    expect(sheet).toContain('grid-template-areas: "who ask" "where date" "in out" "balance balance";');
    expect(sheet).toContain(
      "table.people td.zero .amt, table.people td.zero .amt .cur { color: var(--ink-2); font-weight: 400; }",
    );
  });

  it("draws the form that registers an entry as a small sheet, its alert as wide, its field of the name in the face of the text, the button under it when the row is narrow", () => {
    const sheet = stylesheet();

    expect(sheet).toContain(
      ".person-alert { max-width: 640px; margin-top: 16px; }\n.register { display: grid; gap: 8px; max-width: 640px; margin-top: 16px; }\n" +
        ".register label { font-size: 13px; font-weight: 600; color: var(--ink-2); }\n" +
        ".register-row { display: flex; flex-wrap: wrap; gap: 8px 12px; }\n" +
        ".register .input.name { flex: 1 1 240px; min-width: 0; font: 400 15px var(--font-ui); }\n" +
        ".register .note { margin-top: 0; }\n",
    );
  });
});
