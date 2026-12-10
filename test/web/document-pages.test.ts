import { describe, expect, it } from "vitest";
import type { ImportRequest, Movement } from "../../src/core/bank.ts";
import type { Message } from "../../src/core/conversation.ts";
import type { ReadingRecord } from "../../src/core/kept-readings.ts";
import { centavos } from "../../src/core/money.ts";
import type { ProposalState } from "../../src/core/proposals.ts";
import type { Records } from "../../src/store/rows.ts";
import { type FileReader, respond } from "../../src/web/respond.ts";
import { stylesheet } from "../../src/web/stylesheet.ts";
import { fetchedFile, hashOf } from "../core/conversation-support.ts";
import { absent, failedFile, readFile, unreadable, unsupportedFile } from "../core/reading-support.ts";
import { ledgerOf, owed } from "../core/support.ts";
import { bankOf, invented } from "./money-support.ts";
import {
  amountOf,
  at,
  codeOf,
  contents,
  forwarded,
  friday,
  gif,
  gravel,
  holding,
  itemProposal,
  jpeg,
  kept,
  keys,
  mainOf,
  pdf,
  png,
  proposedItem,
  readingOf,
  readKind,
  recordsOf,
  suggested,
} from "./support.ts";

// The records and files here are invented: the Friday's messages, a few bytes that start as a PNG, a JPEG, a PDF or a
// GIF, and what reading them gave.

const fridayFiles = () =>
  holding({ [contents.gravel]: png, [contents.quote]: pdf, [contents.proof]: gif, [contents.late]: jpeg });

/**
 * What the page at `path` of `records`, whose kept files `file` reads, holds in its `main` element, without icons,
 * checked to be a page that answers 200.
 */
async function pageAt(path: string, records: Records = friday(), file: FileReader = fridayFiles()): Promise<string> {
  const answer = await respond(
    records,
    { business: undefined, file, today: "2026-01-10", keys },
    { method: "GET", path, query: "" },
  );
  expect(answer).toMatchObject({ status: 200, type: "text/html; charset=utf-8" });
  return mainOf(String(answer.body));
}

/** The whole page at `path` of the invented Friday. */
async function wholePageAt(path: string): Promise<string> {
  return String(
    (
      await respond(
        friday(),
        { business: undefined, file: fridayFiles(), today: "2026-01-10", keys },
        { method: "GET", path, query: "" },
      )
    ).body,
  );
}

const reais = amountOf;

/** The address of the page under Pessoas of the entry of nobody's that the chat sender `sender` makes. */
const nobodysPath = (sender: string) =>
  `/pessoas/${codeOf(`n:{"kind":"chat-sender","source":"wacli","value":"${sender}"}`)}`;

/** The contractor's name, linked to their entry under Pessoas. */
const contractorLink = `<a class="sender" href="${nobodysPath(gravel.sender ?? "")}">Empreiteiro Inventado</a>`;

const documentOf = (hash: string, records?: Records, file?: FileReader) => pageAt(`/documentos/${hash}`, records, file);

/** Records of one file, the gravel's photo, whose reading is `record`. */
const onlyGravel = (record: ReadingRecord, message: Message = gravel) =>
  recordsOf({
    observations: [kept(message)],
    attachments: [fetchedFile(message, record.hash)],
    readings: [record],
  });

/** The cells of the one row of the list of documents of `records`. */
async function onlyRow(records: Records): Promise<string> {
  const page = await pageAt("/documentos", records);
  return page.slice(
    page.indexOf('<tbody><tr class="link">') + '<tbody><tr class="link">'.length,
    page.indexOf("</tr></tbody>"),
  );
}

describe("accept-documents-listed: the documents page lists every file read or tried, in the order of the messages that brought them", () => {
  it("answers with a page in Portuguese, titled", async () => {
    const page = await wholePageAt("/documentos");

    expect(page).toMatch(/^<!doctype html>\n<html lang="pt-BR">/);
    expect(page).toContain("<title>Documentos · Work Ledger</title>");
    expect(await pageAt("/documentos")).toMatch(/^<main id="conteudo"><h1>Documentos<\/h1>/);
  });

  it("says how many documents there are, how they are ordered, and how many of each kind, as a row of counts", async () => {
    expect(await pageAt("/documentos")).toContain(
      '<h1>Documentos</h1><p class="lead">5 documentos. Cada um aparece no dia da primeira mensagem que o trouxe, da ' +
        'mais antiga à mais recente.</p><dl class="counts"><div><dt>Recibo</dt><dd>1</dd></div>' +
        "<div><dt>Leitura falhou</dt><dd>1</dd></div><div><dt>Orçamento</dt><dd>1</dd></div>" +
        "<div><dt>Não pode ser lido</dt><dd>1</dd></div><div><dt>Comprovante de pagamento</dt><dd>1</dd></div></dl>",
    );
  });

  it("counts the documents of the same kind together, in the order the kind first appears, and says one document", async () => {
    const records = friday();
    const receipts = { ...records, readings: records.readings.map((each) => readFile(each.hash, readingOf())) };

    expect(await pageAt("/documentos", receipts)).toContain(
      '<dl class="counts"><div><dt>Recibo</dt><dd>5</dd></div></dl>',
    );
    expect(await pageAt("/documentos", onlyGravel(readFile(contents.gravel, readingOf())))).toContain(
      '<h1>Documentos</h1><p class="lead">1 documento. Cada um aparece',
    );
  });

  it("shows one row per document, which opens it: the day and sender of its first message, its kind, total, date and proposal", async () => {
    const link = (hash: string, kind: string) => `<a href="/documentos/${hash}">${kind}</a>`;

    expect(await pageAt("/documentos")).toContain(
      '<div class="sheet table"><table><thead><tr><th>Dia</th><th>Enviado por</th><th>Tipo</th>' +
        '<th class="num">Total</th><th>Data do documento</th><th>Item proposto</th></tr></thead><tbody>' +
        `<tr class="link"><td class="date">09/01/2026</td><td>${contractorLink}</td>` +
        `<td>${link(contents.gravel, "Recibo")}</td><td class="num">${reais("R$ 480,00")}</td>` +
        `<td class="date">14/01/2026</td><td>${suggested}</td></tr>` +
        `<tr class="link"><td class="date">09/01/2026</td><td>${contractorLink}</td>` +
        `<td>${link(contents.sand, "Leitura falhou")}</td><td class="num">—</td><td class="date">—</td><td>Não</td></tr>` +
        `<tr class="link"><td class="date">09/01/2026</td><td>${contractorLink}</td>` +
        `<td>${link(contents.quote, "Orçamento")}</td><td class="num">${reais("R$ 480,00")}</td>` +
        '<td class="date">14/01/2026</td><td>Não</td></tr>' +
        '<tr class="link"><td class="date">09/01/2026</td><td>Cliente Inventada</td>' +
        `<td>${link(contents.proof, "Não pode ser lido")}</td><td class="num">—</td><td class="date">—</td>` +
        "<td>Não</td></tr>" +
        '<tr class="link"><td class="date">09/01/2026</td><td>Cliente Inventada</td>' +
        `<td>${link(contents.late, "Comprovante de pagamento")}</td><td class="num">${reais("R$ 480,00")}</td>` +
        '<td class="date">14/01/2026</td><td>Não</td></tr></tbody></table></div></main>',
    );
  });

  it("shows the day of a message in São Paulo, not in UTC", async () => {
    const midnight = { ...gravel, at: "2026-01-10T03:00:00Z" };

    expect(await onlyRow(onlyGravel(readFile(contents.gravel, readingOf()), midnight))).toMatch(
      /^<td class="date">10\/01\/2026<\/td>/,
    );
  });

  it.each([
    ["another document", { kind: readKind("other") }, "Outro documento"],
    ["a document whose kind is not in it", { kind: absent }, "Tipo não consta"],
    ["a document whose kind cannot be read", { kind: unreadable }, "Tipo ilegível"],
  ])("names %s", async (_what, changes, kind) => {
    expect(await onlyRow(onlyGravel(readFile(contents.gravel, readingOf(changes))))).toContain(
      `<a href="/documentos/${contents.gravel}">${kind}</a>`,
    );
  });

  it.each([
    ["not in the document", absent, "Não consta"],
    ["that cannot be read", unreadable, "Ilegível"],
  ])("says when a total or a date is %s", async (_what, field, words) => {
    const reading = readingOf({ total: field, date: field, items: [] });

    expect(await onlyRow(onlyGravel(readFile(contents.gravel, reading)))).toContain(
      `<td class="num">${words}</td><td class="date">${words}</td><td>Não</td>`,
    );
  });

  it.each([
    ["suggested", suggested],
    ["pending", `${suggested} Pendente`],
    ["confirmed", "Confirmado"],
    ["corrected", "Corrigido"],
    ["rejected", "Rejeitado"],
  ] as const)("says an item was proposed and is %s", async (state: ProposalState, words) => {
    const records = {
      ...onlyGravel(readFile(contents.gravel, readingOf())),
      proposals: [itemProposal(proposedItem(contents.gravel), state)],
    };

    expect((await onlyRow(records)).endsWith(`<td>${words}</td>`)).toBe(true);
  });

  it.each([
    ["by the name they go by, linked to their entry", { senderName: "Empreiteiro" }, "Empreiteiro", true],
    [
      "as you, when you sent it and no name is known, never linked",
      { fromOwner: true, senderName: undefined },
      "Você",
      false,
    ],
    [
      "as a sender with no name, linked, when neither their name nor a person is known",
      { senderName: undefined },
      "Remetente sem nome",
      true,
    ],
    [
      "as a sender with no name, not linked, when nothing is known",
      { senderName: undefined, sender: undefined },
      "Remetente sem nome",
      false,
    ],
  ])("names who sent it %s, never by their id", async (_what, changes, name, linked) => {
    const message = { ...gravel, ...changes };
    const sender = linked ? `<a class="sender" href="${nobodysPath(gravel.sender ?? "")}">${name}</a>` : name;

    const row = await onlyRow(onlyGravel(readFile(contents.gravel, readingOf()), message));
    expect(row).toContain(`<td class="date">09/01/2026</td><td>${sender}</td>`);
    expect(row.replaceAll(/href="[^"]*"/g, "")).not.toContain("whatsapp.net");
  });

  it("names who sent it by the person recorded with their id when the message shows no name, linked to their page", async () => {
    const records = {
      ...onlyGravel(readFile(contents.gravel, readingOf()), { ...gravel, senderName: undefined }),
      people: [
        {
          id: "person:contractor",
          name: "Seu Empreiteiro",
          identifiers: [{ kind: "chat-sender", source: "wacli", value: gravel.sender ?? "" }] as const,
        },
      ],
    };

    expect(await onlyRow(records)).toContain(
      `<td class="date">09/01/2026</td><td><a class="sender" href="/pessoas/${codeOf("p:person:contractor")}">Seu ` +
        "Empreiteiro</a></td>",
    );
  });

  it("says so, quietly, when no document was read or tried", async () => {
    expect(await pageAt("/documentos", recordsOf({ observations: [kept(gravel)] }))).toBe(
      '<main id="conteudo"><h1>Documentos</h1><p class="sheet empty">Nenhum documento lido ainda.</p></main>',
    );
  });

  it("is linked from the home page's navigation, with or without a business named", async () => {
    const link = /<nav aria-label="Principal">.*<a href="\/documentos">.*Documentos<\/a>.*<\/nav>/;

    expect(await wholePageAt("/")).toMatch(link);
    const named = await respond(
      friday(),
      { business: "contractor", file: fridayFiles(), today: "2026-01-10", keys },
      { method: "GET", path: "/", query: "" },
    );
    expect(named.body).toMatch(link);
  });
});

describe("accept-document-beside-reading: a document's page shows the document beside what was read from it", () => {
  it("shows a photo beside its reading, each field with its value and excerpt or its state in words", async () => {
    const page = await documentOf(contents.gravel);

    expect(await wholePageAt(`/documentos/${contents.gravel}`)).toContain("<title>Recibo · Work Ledger</title>");
    expect(page).toContain(`<h1>Recibo</h1>`);
    expect(page).toContain(
      `<div class="beside"><section class="sheet file"><img src="/arquivos/${contents.gravel}" ` +
        `alt="O documento"><p><a href="/arquivos/${contents.gravel}">Abrir a imagem</a></p></section>` +
        '<div class="stack"><section class="sheet"><h2>O que foi lido</h2><dl class="fields">' +
        '<div><dt>Tipo</dt><dd>Recibo<span class="excerpt">CUPOM NÃO FISCAL</span></dd></div>' +
        `<div><dt>Total</dt><dd>${reais("R$ 480,00")}<span class="excerpt">TOTAL R$ 480,00</span></dd></div>` +
        '<div><dt>Data</dt><dd>14/01/2026<span class="excerpt">Data: 14/01/2026 09:42</span></dd></div>' +
        '<div><dt>Recebedor</dt><dd>Depósito Exemplo Ltda<span class="excerpt">Depósito Exemplo Ltda</span></dd></div>' +
        '<div><dt>CPF ou CNPJ do recebedor</dt><dd>00000000000000<span class="excerpt">CNPJ 00.000.000/0000-00 ' +
        "(fictício)</span></dd></div>" +
        '<div><dt>Pagador</dt><dd><span class="missing">Não consta</span></dd></div>' +
        '<div><dt>CPF ou CNPJ do pagador</dt><dd><span class="missing">Não consta</span></dd></div></dl>',
    );
  });

  it("shows the lines with their amounts and excerpts, that they add up to the total, the remarks, and the model", async () => {
    expect(await documentOf(contents.gravel)).toContain(
      '</dl><p class="note">Lido pelo modelo invented-model-a em 10/01/2026 às 10:30.</p></section>' +
        '<section class="sheet table"><h2>Linhas</h2><table><thead><tr><th>Descrição</th><th class="num">Valor</th>' +
        "</tr></thead><tbody>" +
        '<tr><td>Brita 2 m³<span class="excerpt">Brita 2 m³ 4 x 120,00 480,00</span></td>' +
        `<td class="num">${reais("R$ 480,00")}</td></tr></tbody></table>` +
        `<p class="note">As linhas somam ${reais("R$ 480,00")}, o total lido.</p></section>` +
        '<section class="sheet"><h2>Observações</h2><p>Nenhuma observação.</p></section></div></div>',
    );
  });

  it("says the difference when the lines do not add up to the total, without calling it an error", async () => {
    const reading = readingOf({
      items: [
        { description: "Brita 2 m³", amount: 48000, excerpt: "Brita 480,00" },
        { description: "Frete", amount: 2500, excerpt: "Frete 25,00" },
      ],
    });

    expect(await documentOf(contents.gravel, onlyGravel(readFile(contents.gravel, reading)))).toContain(
      '<tbody><tr><td>Brita 2 m³<span class="excerpt">Brita 480,00</span></td>' +
        `<td class="num">${reais("R$ 480,00")}</td></tr>` +
        `<tr><td>Frete<span class="excerpt">Frete 25,00</span></td><td class="num">${reais("R$ 25,00")}</td></tr>` +
        `</tbody></table><p class="note">As linhas somam ${reais("R$ 505,00")}: ${reais("R$ 25,00")} de diferença ` +
        "para o total lido, que um desconto, um frete ou uma taxa podem explicar.</p>",
    );
    const short = readingOf({ items: [{ description: "Brita", amount: 45000, excerpt: "Brita 450,00" }] });
    expect(await documentOf(contents.gravel, onlyGravel(readFile(contents.gravel, short)))).toContain(
      `<p class="note">As linhas somam ${reais("R$ 450,00")}: ${reais("R$ 30,00")} de diferença para o total lido,`,
    );
  });

  it("says what the lines add up to when no total was read, and when there is no line", async () => {
    const noTotal = readingOf({ total: unreadable });
    const noLine = readingOf({ items: [] });

    expect(await documentOf(contents.gravel, onlyGravel(readFile(contents.gravel, noTotal)))).toContain(
      `<p class="note">As linhas somam ${reais("R$ 480,00")}, e o total não foi lido.</p>`,
    );
    expect(await documentOf(contents.gravel, onlyGravel(readFile(contents.gravel, noLine)))).toContain(
      '</section><section class="sheet"><h2>Linhas</h2><p>Nenhuma linha lida.</p></section>' +
        '<section class="sheet"><h2>Observações</h2>',
    );
  });

  it("shows a field that cannot be read, and the remarks in their order with their line breaks as text", async () => {
    const reading = readingOf({
      date: unreadable,
      remarks: ["Pagamento em 30 dias\nsem juros", "Garantia de 90 dias"],
    });

    expect(await documentOf(contents.gravel, onlyGravel(readFile(contents.gravel, reading)))).toContain(
      '<div><dt>Data</dt><dd><span class="missing">Ilegível</span></dd></div>',
    );
    expect(await documentOf(contents.gravel, onlyGravel(readFile(contents.gravel, reading)))).toContain(
      '<section class="sheet"><h2>Observações</h2><ul class="remarks"><li class="excerpt">Pagamento em 30 dias\nsem ' +
        'juros</li><li class="excerpt">Garantia de 90 dias</li></ul></section>',
    );
  });

  it("keeps the line breaks of an excerpt and of a message's words with the stylesheet, not with markup", async () => {
    const sheet = await respond(
      friday(),
      { business: undefined, file: fridayFiles(), today: "2026-01-10", keys },
      { method: "GET", path: "/estilo.css", query: "" },
    );

    expect(sheet.body).toMatch(/\n\.excerpt \{[^}]*white-space: pre-wrap;/);
    expect(sheet.body).toMatch(/\n\.words \{[^}]*white-space: pre-wrap;/);
  });

  it("shows every message that brought the document: when, from whom, and its words", async () => {
    expect(await documentOf(contents.gravel)).toContain(
      '</div></div><div class="stack"><section class="sheet near" id="no-banco"><h2>Movimentos parecidos no banco</h2><p>O banco ainda ' +
        'não foi importado.</p></section><section class="sheet"><h2>As mensagens que o trouxeram</h2>' +
        `<ul class="messages"><li><p class="who"><strong>${contractorLink}</strong>, 09/01/2026 às 12:05</p>` +
        '<p class="words">Nota da brita: R$ 480,00</p></li>' +
        `<li><p class="who"><strong>${contractorLink}</strong>, 09/01/2026 às 18:10</p>` +
        '<p class="words">Nota da brita: R$ 480,00</p></li></ul></section>',
    );
  });

  it("shows a message's caption when it has no text, nothing when it has neither, and one no longer in the conversation", async () => {
    const captioned = { ...gravel, text: undefined };
    const bare: Message = {
      ...forwarded,
      text: undefined,
      attachment: { kind: "image", mimeType: "image/jpeg", fileName: undefined, caption: undefined, onMachine: true },
    };
    const records = recordsOf({
      observations: [kept(captioned), kept(bare, "invented-import-2")],
      attachments: [fetchedFile(captioned, contents.gravel), fetchedFile(bare, contents.gravel)],
      readings: [readFile(contents.gravel, readingOf())],
    });

    expect(await documentOf(contents.gravel, records)).toContain(
      `<li><p class="who"><strong>${contractorLink}</strong>, 09/01/2026 às 12:05</p>` +
        '<p class="words">Nota da brita: R$ 480,00</p></li>' +
        `<li><p class="who"><strong>${contractorLink}</strong>, 09/01/2026 às 18:10</p>` +
        '<p class="note">Esta mensagem não aparece mais na conversa.</p></li>',
    );
  });

  it("says the message that brought it when there is one", async () => {
    expect(await documentOf(contents.sand)).toContain(
      '<section class="sheet"><h2>A mensagem que o trouxe</h2><ul class="messages"><li><p class="who">' +
        `<strong>${contractorLink}</strong>, 09/01/2026 às 12:05</p><p class="words">Nota da areia: R$ 320,00</p>` +
        "</li></ul></section>",
    );
  });

  it("shows the item proposed from it, in its state, and what it proposes", async () => {
    expect(await documentOf(contents.gravel)).toContain(
      `</section><section class="sheet"><h2>Item proposto</h2><p class="state">${suggested}</p>` +
        `<dl class="fields"><div><dt>Obra</dt><dd>cozinha</dd></div><div><dt>Valor</dt><dd>${reais("R$ 480,00")}</dd></div>` +
        "<div><dt>Descrição</dt><dd>Brita 2 m³</dd></div><div><dt>Dia da compra</dt><dd>14/01/2026</dd></div>" +
        "<div><dt>Fornecedor</dt><dd>Depósito Exemplo Ltda</dd></div>" +
        "<div><dt>CPF ou CNPJ do fornecedor</dt><dd>00000000000000</dd></div></dl></section></div></main>",
    );
  });

  it("says what the proposed item does not know, and the state of a proposal decided", async () => {
    const item = proposedItem(contents.gravel, {
      day: undefined,
      supplierName: undefined,
      supplierTaxNumber: undefined,
    });
    const records = {
      ...onlyGravel(readFile(contents.gravel, readingOf())),
      proposals: [itemProposal(item, "rejected")],
    };

    expect(await documentOf(contents.gravel, records)).toContain(
      '<p class="state">Rejeitado</p>' +
        `<dl class="fields"><div><dt>Obra</dt><dd>cozinha</dd></div><div><dt>Valor</dt><dd>${reais("R$ 480,00")}</dd></div>` +
        "<div><dt>Descrição</dt><dd>Brita 2 m³</dd></div><div><dt>Dia da compra</dt><dd>Não informado</dd></div>" +
        "<div><dt>Fornecedor</dt><dd>Não informado</dd></div>" +
        "<div><dt>CPF ou CNPJ do fornecedor</dt><dd>Não informado</dd></div></dl>",
    );
  });

  it.each([
    ["suggested", "Item proposto"],
    ["pending", "Item proposto"],
    ["rejected", "Item proposto"],
    ["confirmed", "Item registrado"],
    ["corrected", "Item registrado"],
  ] as const)("heads the item of a proposal %s as %s", async (state: ProposalState, heading) => {
    const records = {
      ...onlyGravel(readFile(contents.gravel, readingOf())),
      proposals: [itemProposal(proposedItem(contents.gravel), state)],
    };

    expect(await documentOf(contents.gravel, records)).toContain(
      `<section class="sheet"><h2>${heading}</h2><p class="state">`,
    );
  });

  it("shows a corrected item as the correction recorded it, then what the correction changed, as A conferir says it", async () => {
    const corrected = proposedItem(contents.gravel, { amount: centavos(490_00), description: "Brita 1" });
    const proposal = {
      ...itemProposal(proposedItem(contents.gravel), "corrected"),
      decisions: [
        {
          id: "pedido",
          proposal: itemProposal(proposedItem(contents.gravel)).id,
          expectedVersion: 1,
          author: "owner",
          at: "2026-12-10T17:05:00.000Z",
          action: "correct",
          changes: [{ kind: "record-item", item: corrected }],
        },
      ],
    } as const;
    const records = { ...onlyGravel(readFile(contents.gravel, readingOf())), proposals: [proposal] };

    expect(await documentOf(contents.gravel, records)).toContain(
      '<h2>Item registrado</h2><p class="state">Corrigido</p><dl class="fields"><div><dt>Obra</dt><dd>cozinha</dd></div>' +
        `<div><dt>Valor</dt><dd>${reais("R$ 490,00")}</dd></div><div><dt>Descrição</dt><dd>Brita 1</dd></div>` +
        "<div><dt>Dia da compra</dt><dd>14/01/2026</dd></div><div><dt>Fornecedor</dt><dd>Depósito Exemplo Ltda</dd>" +
        "</div><div><dt>CPF ou CNPJ do fornecedor</dt><dd>00000000000000</dd></div></dl>" +
        `<ul class="corrections"><li>Valor: ${reais("R$ 480,00")} → ${reais("R$ 490,00")}</li>` +
        "<li>Descrição: Brita 2 m³ → Brita 1</li></ul></section>",
    );
  });

  it("shows each item a proposal records, and nothing of its other changes", async () => {
    const first = proposedItem(contents.gravel, { description: "Brita" });
    const second = proposedItem(contents.gravel, { id: "item:other", description: "Areia" });
    const reimbursement = owed("reimbursement", 480, {
      job: "cozinha",
      purpose: { kind: "reimbursement", item: first.id },
    });
    const proposal = {
      ...itemProposal(first),
      changes: [
        { kind: "record-item", item: first },
        { kind: "record-obligation", obligation: reimbursement },
        { kind: "record-item", item: second },
      ],
    } as const;
    const records = { ...onlyGravel(readFile(contents.gravel, readingOf())), proposals: [proposal] };

    const fields = (description: string) =>
      `<dl class="fields"><div><dt>Obra</dt><dd>cozinha</dd></div><div><dt>Valor</dt><dd>${reais("R$ 480,00")}</dd></div>` +
      `<div><dt>Descrição</dt><dd>${description}</dd></div><div><dt>Dia da compra</dt><dd>14/01/2026</dd></div>` +
      "<div><dt>Fornecedor</dt><dd>Depósito Exemplo Ltda</dd></div>" +
      "<div><dt>CPF ou CNPJ do fornecedor</dt><dd>00000000000000</dd></div></dl>";

    expect(await documentOf(contents.gravel, records)).toContain(
      `<p class="state">${suggested}</p>${fields("Brita")}${fields("Areia")}</section>`,
    );
  });

  it("says when no item was proposed from it", async () => {
    expect(await documentOf(contents.quote)).toContain(
      '<section class="sheet"><h2>Item proposto</h2><p>Nenhum item foi proposto deste documento.</p></section></div>' +
        "</main>",
    );
  });

  it("embeds a PDF in a frame, with a plain link that opens it", async () => {
    expect(await documentOf(contents.quote)).toContain(
      `<div class="beside"><section class="sheet file"><iframe src="/arquivos/${contents.quote}" ` +
        `title="O documento"></iframe><p><a href="/arquivos/${contents.quote}">Abrir o PDF</a></p></section>`,
    );
  });

  it("shows a JPEG as an image, by its content", async () => {
    expect(await documentOf(contents.late)).toContain(
      `<section class="sheet file"><img src="/arquivos/${contents.late}" alt="O documento">`,
    );
  });

  it("says the file is not there, instead of a broken picture, and why its reading failed", async () => {
    const page = await documentOf(contents.sand);

    expect(page).toContain(
      '<h1>Leitura falhou</h1><nav class="pager" aria-label="Outros documentos">' +
        `<a href="/documentos/${contents.gravel}" rel="prev">Anterior</a>` +
        `<a href="/documentos/${contents.quote}" rel="next">Próximo</a></nav></div>` +
        '<div class="beside"><section class="sheet file"><p class="missing">O arquivo não está aqui: ' +
        "não foi encontrado na pasta dos anexos, ou mudou desde que foi buscado.</p></section>" +
        '<div class="stack"><section class="sheet"><h2>A leitura falhou</h2><p>A resposta do modelo não foi uma ' +
        "leitura: não era JSON. Uma próxima importação tenta ler de novo.</p>" +
        '<p class="note">Última tentativa pelo modelo invented-model-a em 10/01/2026 às 10:30.</p></section></div>' +
        "</div>",
    );
    expect(page).not.toContain("<img");
  });

  it("says a file of another type is not shown, and why it can never be read", async () => {
    const page = await documentOf(contents.proof);

    expect(page).toContain(
      '<div class="beside"><section class="sheet file"><p class="missing">O arquivo não é uma ' +
        "imagem PNG ou JPEG nem um PDF, e não é mostrado.</p></section>" +
        '<div class="stack"><section class="sheet"><h2>Não pode ser lido</h2><p>Este arquivo não pode ser enviado ' +
        'para leitura: não é uma imagem PNG ou JPEG nem um PDF.</p><p class="note">Visto em 10/01/2026 às 10:30.</p>' +
        "</section></div></div>",
    );
    expect(page).not.toContain("<img");
  });

  it.each([
    ["answer-incomplete", undefined, "terminou incompleta"],
    ["answer-empty", undefined, "veio sem texto"],
    ["answer-of-another-shape", "items[0].amount", "não tinha a forma pedida, no campo <code>items[0].amount</code>"],
    ["not-well-formed", "total.value", "quebrava uma regra da leitura, no campo <code>total.value</code>"],
  ] as const)("says a reading failed as %s", async (problem, field, words) => {
    const records = onlyGravel(failedFile(contents.gravel, problem, field, at));

    expect(await documentOf(contents.gravel, records, holding({ [contents.gravel]: png }))).toContain(
      `<p>A resposta do modelo não foi uma leitura: ${words}. Uma próxima importação tenta ler de novo.</p>`,
    );
  });

  it.each([
    ["empty-document", "está vazio"],
    ["document-too-large", "é grande demais"],
  ] as const)("says a file can never be read as %s", async (problem, words) => {
    expect(await documentOf(contents.gravel, onlyGravel(unsupportedFile(contents.gravel, problem, at)))).toContain(
      `<p>Este arquivo não pode ser enviado para leitura: ${words}.</p>`,
    );
  });

  it("links back to the documents, above its title, and to the previous and the next one of the list beside it", async () => {
    expect(await documentOf(contents.gravel)).toMatch(
      new RegExp(
        '^<main id="conteudo"><a class="back" href="/documentos">Documentos</a><div class="head"><h1>Recibo</h1>' +
          `<nav class="pager" aria-label="Outros documentos"><a href="/documentos/${contents.sand}" rel="next">` +
          'Próximo</a></nav></div><div class="beside">',
      ),
    );
    expect(await documentOf(contents.quote)).toContain(
      `<nav class="pager" aria-label="Outros documentos"><a href="/documentos/${contents.sand}" rel="prev">Anterior</a>` +
        `<a href="/documentos/${contents.proof}" rel="next">Próximo</a></nav>`,
    );
    expect(await documentOf(contents.late)).toContain(
      `<h1>Comprovante de pagamento</h1><nav class="pager" aria-label="Outros documentos"><a href="/documentos/` +
        `${contents.proof}" rel="prev">Anterior</a></nav></div>`,
    );
  });

  it("has no links to other documents when it is the only one", async () => {
    expect(await documentOf(contents.gravel, onlyGravel(readFile(contents.gravel, readingOf())))).toContain(
      '<div class="head"><h1>Recibo</h1></div>',
    );
  });

  it("draws the way back and to the previous and the next document with their arrows", async () => {
    const left =
      '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m15 6-6 6 6 6"/></svg>';
    const right =
      '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m9 6 6 6-6 6"/></svg>';
    const page = await wholePageAt(`/documentos/${contents.quote}`);

    expect(page).toContain(`<a class="back" href="/documentos">${left}Documentos</a>`);
    expect(page).toContain(
      `rel="prev">${left}Anterior</a><a href="/documentos/${contents.proof}" rel="next">Próximo${right}</a>`,
    );
  });

  it("asks for the file of the document shown and no other", async () => {
    const file = fridayFiles();

    await documentOf(contents.quote, friday(), file);

    expect(file.asked).toEqual([contents.quote]);
  });

  it.each([
    ["a file fetched and never read", contents.voice],
    ["a content the records do not hold", hashOf(99)],
    ["a hash in capitals", contents.gravel.toUpperCase()],
    ["nothing", ""],
  ])("is not found for %s", async (_what, hash) => {
    const file = fridayFiles();
    const answer = await respond(
      friday(),
      { business: undefined, file, today: "2026-01-10", keys },
      { method: "GET", path: `/documentos/${hash}`, query: "" },
    );

    expect(answer).toMatchObject({ status: 404, type: "text/html; charset=utf-8" });
    expect(answer.body).toContain("<h1>Página não encontrada</h1>");
    expect(file.asked).toEqual([]);
  });
});

/** An invented movement of the gravel's R$ 480,00 at noon in São Paulo of `day` of January 2026, out, unless `fields` say. */
const paid = (transaction: string, day: number, fields: Partial<Movement> = {}): Movement =>
  invented(transaction, {
    date: `2026-01-${String(day).padStart(2, "0")}T15:00:00.000Z`,
    amount: centavos(480_00),
    direction: "out",
    description: `Pagamento ${transaction}`,
    bankDescription: `Pagamento ${transaction}`,
    classification: "expense",
    ...fields,
  });

/** The gravel's receipt alone, of R$ 480,00 on 14 January 2026, read as `changes` say, beside a bank of `movements`. */
const gravelBeside = (movements: readonly Movement[], days: Partial<ImportRequest> = {}, changes = {}) => ({
  ...onlyGravel(readFile(contents.gravel, readingOf(changes))),
  bank: bankOf(movements, { from: "2026-01-01", to: "2026-01-31", ...days }),
});

/** The section of the bank on the page of the gravel's receipt of `records`, or nothing when there is none. */
async function nearSectionOf(records: Records): Promise<string> {
  const page = await documentOf(contents.gravel, records);
  const at = page.indexOf('id="no-banco"');
  return at === -1
    ? ""
    : page.slice(page.lastIndexOf("<section", at), page.indexOf("</section>", at) + "</section>".length);
}

/** The bank's table of the candidates `rows`, each with the line under its description. */
const candidatesTable = (rows: string) =>
  '<table class="money" role="table"><thead role="rowgroup"><tr role="row"><th role="columnheader">Data</th>' +
  '<th role="columnheader">Quem</th><th role="columnheader">Descrição</th><th class="num" role="columnheader">Entrou' +
  '</th><th class="num" role="columnheader">Saiu</th><th role="columnheader">O que é</th><th role="columnheader">' +
  `<span class="sr-only">Origem</span></th></tr></thead><tbody role="rowgroup">${rows}</tbody></table>`;

const bankBadge =
  '<span class="badge bank"><svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><circle cx="6" cy="6" ' +
  'r="6"/><path d="M3.4 6.2 5.1 7.9 8.7 4.3"/></svg>No banco</span>';

/** The hidden fields every form of these pages carries. */
const requestFields =
  `<input type="hidden" name="pedido" value="${keys.decisionId}">` +
  `<input type="hidden" name="chave" value="${keys.secret}">`;

/** The form that says the movement `transaction` of the gravel's bank paid its receipt, named by the code of its key. */
const payForm = (transaction: string) =>
  `<form class="pay" method="post" action="/documentos/${contents.gravel}#no-banco">${requestFields}` +
  `<input type="hidden" name="movimento" value="${codeOf(JSON.stringify(["saldo", transaction]))}">` +
  '<button class="btn small">É este o pagamento</button></form>';

/** The muted line that saying a movement paid the receipt records `name` in Pessoas too. */
const registers = (name: string) => `<span class="pay-note">Registra também ${name} em Pessoas.</span>`;

/** A row of the candidates' table of an amount of R$ 480,00 that went out, at noon of `day`, and its line. */
const candidateRow = (day: string, who: string, description: string, line: string, what = "", own = false) =>
  `<tr role="row"><td class="date" role="cell">${day} <span class="time">12:00</span></td><td class="who" ` +
  `role="cell">${who}</td><td class="desc" role="cell">${description}${line}</td><td class="${own ? "num own" : "num"}" ` +
  `role="cell"></td><td class="${own ? "num own" : "num"}" role="cell"><span class="amt">−<span class="cur">R$ </span>480,00</span></td>` +
  `<td class="what" role="cell">${what}</td><td class="src" role="cell">${bankBadge}</td></tr>`;

describe("accept-document-near-bank: a receipt's or a proof's page shows the bank's movements of its total near its date", () => {
  it("shows, after the reading and before the messages, the movements of the same amount near the date, calling none the payment", async () => {
    const records = gravelBeside([
      paid("before", 12),
      paid("named", 14, { counterparty: "DEPOSITO EXEMPLO" }),
      paid("own", 15, { classification: "internal_transfer" }),
      paid("other-amount", 14, { amount: centavos(481_00) }),
    ]);
    const page = await documentOf(contents.gravel, records);

    expect(page).toContain(
      '<section class="sheet"><h2>Observações</h2><p>Nenhuma observação.</p></section></div></div>' +
        '<div class="stack"><section class="sheet table near" id="no-banco"><h2>Movimentos parecidos no banco</h2>' +
        `<p class="note">Movimentos de ${reais("R$ 480,00")} entre 11/01/2026 e 17/01/2026. Nenhum foi confirmado ` +
        "como o pagamento deste documento.</p>" +
        candidatesTable(
          candidateRow(
            "14/01/2026",
            "DEPOSITO EXEMPLO",
            "Pagamento named",
            '<span class="near">no mesmo dia <span class="tag">mesmo nome</span></span>' +
              registers("DEPOSITO EXEMPLO") +
              payForm("named"),
          ) +
            candidateRow(
              "15/01/2026",
              '<span class="muted">—</span>',
              "Pagamento own",
              '<span class="near">1 dia depois</span><span class="pay-note">Entre suas contas: não é um pagamento ' +
                "a outra pessoa.</span>",
              '<span class="tag">Entre suas contas</span> <span class="why">transferência, segundo o Saldo</span>',
              true,
            ) +
            candidateRow(
              "12/01/2026",
              '<span class="muted">—</span>',
              "Pagamento before",
              `<span class="near">2 dias antes</span>${registers("DEPOSITO EXEMPLO")}${payForm("before")}`,
            ),
        ) +
        '</section><section class="sheet"><h2>A mensagem que o trouxe</h2>',
    );
    expect(page).not.toMatch(/foi o pagamento|Pago por|Confirmado/);
  });

  it("says how many days before or after each one is, in the singular for one", async () => {
    const records = gravelBeside([paid("a", 11), paid("b", 13), paid("c", 16), paid("d", 17)]);
    const section = await nearSectionOf(records);

    expect([...section.matchAll(/<span class="near">([^<]*)<\/span>/g)].map((match) => match[1])).toEqual([
      "1 dia antes",
      "2 dias depois",
      "3 dias depois",
      "3 dias antes",
    ]);
  });

  it("says when no movement of the amount is near the date, the bank covering it", async () => {
    expect(await nearSectionOf(gravelBeside([paid("far", 18), paid("other", 14, { amount: centavos(1_00) })]))).toBe(
      '<section class="sheet near" id="no-banco"><h2>Movimentos parecidos no banco</h2>' +
        `<p>Nenhum movimento de ${reais("R$ 480,00")} entre 11/01/2026 e 17/01/2026 no banco.</p></section>`,
    );
  });

  it("says up to when the bank was imported when part of the days near the date was not, with or without movements", async () => {
    const part =
      '<p class="note">O banco foi importado até 15/01/2026: parte deste período ainda não foi importada.</p>';

    expect(await nearSectionOf(gravelBeside([paid("a", 14)], { to: "2026-01-15" }))).toMatch(
      new RegExp(`</table>${part}</section>$`),
    );
    expect(await nearSectionOf(gravelBeside([], { to: "2026-01-15" }))).toBe(
      '<section class="sheet near" id="no-banco"><h2>Movimentos parecidos no banco</h2>' +
        `<p>Nenhum movimento de ${reais("R$ 480,00")} entre 11/01/2026 e 17/01/2026 no banco.</p>${part}</section>`,
    );
  });

  it("says part of the days was not imported, without a day, when what is missing is not at their end, the last one imported", async () => {
    expect(await nearSectionOf(gravelBeside([], { from: "2026-01-13", to: "2026-01-17" }))).toBe(
      '<section class="sheet near" id="no-banco"><h2>Movimentos parecidos no banco</h2>' +
        `<p>Nenhum movimento de ${reais("R$ 480,00")} entre 11/01/2026 e 17/01/2026 no banco.</p>` +
        '<p class="note">Parte deste período ainda não foi importada do banco.</p></section>',
    );
  });

  it("says only that the bank was not imported for the date when none of the days was, or that it never was", async () => {
    expect(await nearSectionOf(gravelBeside([], { to: "2026-01-10" }))).toBe(
      '<section class="sheet near" id="no-banco"><h2>Movimentos parecidos no banco</h2><p>O banco ainda não foi importado para esta data.' +
        "</p></section>",
    );
    expect(await nearSectionOf(onlyGravel(readFile(contents.gravel, readingOf())))).toBe(
      '<section class="sheet near" id="no-banco"><h2>Movimentos parecidos no banco</h2><p>O banco ainda não foi importado.</p></section>',
    );
  });

  it("shows the section on a proof of payment's page too", async () => {
    const proof = gravelBeside([paid("a", 14)], {}, { kind: readKind("payment-proof") });

    expect(await nearSectionOf(proof)).toContain('<span class="near">no mesmo dia</span>');
  });

  it("leaves the section out for a quote, a document of another kind, one with no total or no date, and a file not read", async () => {
    const bank = [paid("a", 14)];
    const without = [
      gravelBeside(bank, {}, { kind: readKind("quote") }),
      gravelBeside(bank, {}, { kind: readKind("other") }),
      gravelBeside(bank, {}, { kind: absent }),
      gravelBeside(bank, {}, { total: absent }),
      gravelBeside(bank, {}, { date: unreadable }),
      { ...onlyGravel(failedFile(contents.gravel)), bank: bankOf(bank, { from: "2026-01-01", to: "2026-01-31" }) },
      { ...onlyGravel(unsupportedFile(contents.gravel)), bank: bankOf(bank, { from: "2026-01-01", to: "2026-01-31" }) },
    ];

    for (const records of without) {
      const page = await documentOf(contents.gravel, records, holding({ [contents.gravel]: png }));
      expect(page).not.toContain("no-banco");
      expect(page).not.toContain("<h2>Movimentos parecidos no banco</h2>");
      expect(page).toContain('</div></div><div class="stack"><section class="sheet"><h2>A mensagem que o trouxe</h2>');
    }
  });
});

describe("accept-near-by-registered: a document's page looks for it by what was registered from it, and says so", () => {
  /** The gravel's receipt as `gravelBeside` gives it, its item registered with `fields`. */
  const registered = (records: Records, fields: Parameters<typeof proposedItem>[1]): Records => ({
    ...records,
    ledger: ledgerOf([], [], [], [proposedItem(contents.gravel, fields)]),
  });
  /** The section's first line, in the secondary text, saying `words`. */
  const unlike = (words: string) => `<h2>Movimentos parecidos no banco</h2><p class="note unlike">${words}</p>`;

  it("shows the movements of the amount registered, saying it and the total read before what it looked for", async () => {
    const records = gravelBeside([paid("read", 14), paid("registered", 15, { amount: centavos(490_00) })]);
    const section = await nearSectionOf(registered(records, { amount: centavos(490_00) }));

    expect(section).toMatch(/^<section class="sheet table near" id="no-banco">/);
    expect(section).toContain(
      `${unlike(`Pelo valor registrado, ${reais("R$ 490,00")}; o lido foi ${reais("R$ 480,00")}.`)}` +
        `<p class="note">Movimentos de ${reais("R$ 490,00")} entre 11/01/2026 e 17/01/2026. Nenhum foi confirmado ` +
        "como o pagamento deste documento.</p>",
    );
    expect(section).toContain(payForm("registered"));
    expect(section).not.toContain(payForm("read"));
  });

  it("looks by the day registered, saying it and the date read, both parts in one line when both differ", async () => {
    const records = gravelBeside([]);

    expect(await nearSectionOf(registered(records, { day: "2026-01-15" }))).toBe(
      '<section class="sheet near" id="no-banco">' +
        `${unlike("Pela data registrada, 15/01/2026; a lida foi 14/01/2026.")}` +
        `<p>Nenhum movimento de ${reais("R$ 480,00")} entre 12/01/2026 e 18/01/2026 no banco.</p></section>`,
    );
    expect(await nearSectionOf(registered(records, { amount: centavos(490_00), day: "2026-01-15" }))).toContain(
      unlike(
        `Pelo valor registrado, ${reais("R$ 490,00")}; o lido foi ${reais("R$ 480,00")}. ` +
          "Pela data registrada, 15/01/2026; a lida foi 14/01/2026.",
      ),
    );
  });

  it("says that none was read when a total or a date was not, and says the line above the bank not imported", async () => {
    expect(await nearSectionOf(registered(gravelBeside([], {}, { date: absent }), { day: "2026-01-15" }))).toContain(
      unlike("Pela data registrada, 15/01/2026; nenhuma foi lida."),
    );
    expect(await nearSectionOf(registered(gravelBeside([], {}, { total: absent }), {}))).toContain(
      unlike(`Pelo valor registrado, ${reais("R$ 480,00")}; nenhum foi lido.`),
    );
    expect(await nearSectionOf(registered(gravelBeside([], { to: "2026-01-10" }), { day: "2026-01-20" }))).toBe(
      '<section class="sheet near" id="no-banco">' +
        `${unlike("Pela data registrada, 20/01/2026; a lida foi 14/01/2026.")}` +
        "<p>O banco ainda não foi importado para esta data.</p></section>",
    );
  });

  it("draws the line close above what it looked for, in a sheet with movements or without", () => {
    const sheet = stylesheet();

    expect(sheet).toContain("\n.near > .note.unlike { margin: 0 0 4px; }");
    expect(sheet).toContain("\n.sheet.table.near > .note.unlike { padding-bottom: 0; }");
  });

  it("says nothing more when what was registered is what was read, and has no section when the day registered was emptied", async () => {
    const records = gravelBeside([paid("read", 14)]);

    expect(await nearSectionOf(registered(records, {}))).toBe(await nearSectionOf(records));
    expect(await nearSectionOf(registered(records, { day: undefined }))).toBe("");
  });
});

describe("accept-movement-near-documents: a document's own section of the bank gains nothing", () => {
  it("writes under each movement of its section only how far it is, never the line of the documents it is near", async () => {
    const section = await nearSectionOf(gravelBeside([paid("a", 14), paid("b", 15)]));

    expect(section).toContain(
      candidateRow(
        "14/01/2026",
        '<span class="muted">—</span>',
        "Pagamento a",
        `<span class="near">no mesmo dia</span>${registers("Depósito Exemplo Ltda")}${payForm("a")}`,
      ),
    );
    expect(section).not.toContain("Parece com");
    expect(await documentOf(contents.gravel, gravelBeside([paid("a", 14)]))).not.toContain("Parece com");
  });
});
