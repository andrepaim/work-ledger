import { describe, expect, it } from "vitest";
import type { Message } from "../../src/core/conversation.ts";
import type { ReadingRecord } from "../../src/core/kept-readings.ts";
import type { ProposalState } from "../../src/core/proposals.ts";
import type { Records } from "../../src/store/rows.ts";
import { type FileReader, respond } from "../../src/web/respond.ts";
import { fetchedFile, hashOf } from "../core/conversation-support.ts";
import { absent, failedFile, readFile, unreadable, unsupportedFile } from "../core/reading-support.ts";
import { owed } from "../core/support.ts";
import {
  at,
  contents,
  forwarded,
  friday,
  gif,
  gravel,
  holding,
  itemProposal,
  jpeg,
  kept,
  pdf,
  png,
  proposedItem,
  readingOf,
  readKind,
  recordsOf,
} from "./support.ts";

// The records and files here are invented: the Friday's messages, a few bytes that start as a PNG, a JPEG, a PDF or a
// GIF, and what reading them gave.

const fridayFiles = () =>
  holding({ [contents.gravel]: png, [contents.quote]: pdf, [contents.proof]: gif, [contents.late]: jpeg });

/** The page at `path` of `records`, whose kept files `file` reads, checked to be a page that answers 200. */
async function pageAt(path: string, records: Records = friday(), file: FileReader = fridayFiles()): Promise<string> {
  const answer = await respond(records, { business: undefined, file }, { method: "GET", path });
  expect(answer).toMatchObject({ status: 200, type: "text/html; charset=utf-8" });
  return String(answer.body);
}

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
  return page.slice(page.indexOf("<tbody><tr>") + "<tbody><tr>".length, page.indexOf("</tr></tbody>"));
}

describe("accept-documents-listed: the documents page lists every file read or tried, in the order of the messages that brought them", () => {
  it("answers with a wide page in Portuguese, titled, under the jobs", async () => {
    const page = await pageAt("/documentos");

    expect(page).toMatch(/^<!doctype html>\n<html lang="pt-BR">/);
    expect(page).toContain("<title>Documentos</title>");
    expect(page).toContain('<body><main class="wide"><p><a href="/">Obras</a></p><h1>Documentos</h1>');
  });

  it("says how many documents there are, how they are ordered, and how many of each kind", async () => {
    expect(await pageAt("/documentos")).toContain(
      "<h1>Documentos</h1><p>5 documentos. Cada um aparece no dia da primeira mensagem que o trouxe, da mais antiga à " +
        "mais recente.</p><dl><dt>Recibo</dt><dd>1</dd><dt>Leitura falhou</dt><dd>1</dd><dt>Orçamento</dt><dd>1</dd>" +
        "<dt>Não pode ser lido</dt><dd>1</dd><dt>Comprovante de pagamento</dt><dd>1</dd></dl>",
    );
  });

  it("counts the documents of the same kind together, in the order the kind first appears, and says one document", async () => {
    const records = friday();
    const receipts = { ...records, readings: records.readings.map((each) => readFile(each.hash, readingOf())) };

    expect(await pageAt("/documentos", receipts)).toContain("<dl><dt>Recibo</dt><dd>5</dd></dl>");
    expect(await pageAt("/documentos", onlyGravel(readFile(contents.gravel, readingOf())))).toContain(
      "<h1>Documentos</h1><p>1 documento. Cada um aparece",
    );
  });

  it("shows one row per document: the day and sender of its first message, its kind, total, date and proposal", async () => {
    const link = (hash: string, kind: string) => `<a href="/documentos/${hash}">${kind}</a>`;

    expect(await pageAt("/documentos")).toContain(
      "<table><thead><tr><th>Dia</th><th>Enviado por</th><th>Tipo</th><th>Total</th><th>Data do documento</th>" +
        "<th>Item proposto</th></tr></thead><tbody>" +
        `<tr><td>09/01/2026</td><td>Empreiteiro Inventado</td><td>${link(contents.gravel, "Recibo")}</td>` +
        "<td>R$ 480,00</td><td>14/01/2026</td><td>A conferir</td></tr>" +
        `<tr><td>09/01/2026</td><td>Empreiteiro Inventado</td><td>${link(contents.sand, "Leitura falhou")}</td>` +
        "<td>—</td><td>—</td><td>Não</td></tr>" +
        `<tr><td>09/01/2026</td><td>Empreiteiro Inventado</td><td>${link(contents.quote, "Orçamento")}</td>` +
        "<td>R$ 480,00</td><td>14/01/2026</td><td>Não</td></tr>" +
        `<tr><td>09/01/2026</td><td>Cliente Inventada</td><td>${link(contents.proof, "Não pode ser lido")}</td>` +
        "<td>—</td><td>—</td><td>Não</td></tr>" +
        `<tr><td>09/01/2026</td><td>Cliente Inventada</td><td>${link(contents.late, "Comprovante de pagamento")}</td>` +
        "<td>R$ 480,00</td><td>14/01/2026</td><td>Não</td></tr></tbody></table>",
    );
  });

  it("shows the day of a message in São Paulo, not in UTC", async () => {
    const midnight = { ...gravel, at: "2026-01-10T03:00:00Z" };

    expect(await onlyRow(onlyGravel(readFile(contents.gravel, readingOf()), midnight))).toMatch(
      /^<td>10\/01\/2026<\/td>/,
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
      `<td>${words}</td><td>${words}</td><td>Não</td>`,
    );
  });

  it.each([
    ["suggested", "A conferir"],
    ["pending", "Pendente"],
    ["confirmed", "Confirmado"],
    ["corrected", "Corrigido"],
    ["rejected", "Rejeitado"],
  ] as const)("says an item was proposed and is %s", async (state: ProposalState, words) => {
    const records = {
      ...onlyGravel(readFile(contents.gravel, readingOf())),
      proposals: [itemProposal(proposedItem(contents.gravel), state)],
    };

    expect(await onlyRow(records)).toMatch(new RegExp(`<td>${words}</td>$`));
  });

  it.each([
    ["by the name they go by", { senderName: "Empreiteiro" }, "Empreiteiro"],
    ["as you, when you sent it and no name is known", { fromOwner: true, senderName: undefined }, "Você"],
    ["by their number when no name is known", { senderName: undefined }, "5500000000001@s.whatsapp.net"],
    ["as unknown when nothing is known", { senderName: undefined, sender: undefined }, "Remetente desconhecido"],
  ])("names who sent it %s", async (_what, changes, sender) => {
    const message = { ...gravel, ...changes };

    expect(await onlyRow(onlyGravel(readFile(contents.gravel, readingOf()), message))).toContain(
      `<td>09/01/2026</td><td>${sender}</td>`,
    );
  });

  it("says so when no document was read or tried", async () => {
    expect(await pageAt("/documentos", recordsOf({ observations: [kept(gravel)] }))).toContain(
      "<h1>Documentos</h1><p>Nenhum documento lido ainda.</p>",
    );
  });

  it("is linked from the home page, with or without a business named", async () => {
    const link = '<p><a href="/documentos">Documentos lidos</a></p>';

    expect(await pageAt("/")).toContain(link);
    const named = await respond(
      friday(),
      { business: "contractor", file: fridayFiles() },
      { method: "GET", path: "/" },
    );
    expect(named.body).toContain(link);
  });
});

describe("accept-document-beside-reading: a document's page shows the document beside what was read from it", () => {
  it("shows a photo beside its reading, each field with its value and excerpt or its state in words", async () => {
    const page = await documentOf(contents.gravel);

    expect(page).toContain("<title>Recibo</title>");
    expect(page).toContain('<main class="wide">');
    expect(page).toContain(
      `<h1>Recibo</h1><div class="beside"><section class="file"><img src="/arquivos/${contents.gravel}" ` +
        `alt="O documento"><p><a href="/arquivos/${contents.gravel}">Abrir a imagem</a></p></section>` +
        '<section class="reading"><h2>O que foi lido</h2><dl class="fields">' +
        '<dt>Tipo</dt><dd>Recibo<span class="excerpt">CUPOM NÃO FISCAL</span></dd>' +
        '<dt>Total</dt><dd>R$ 480,00<span class="excerpt">TOTAL R$ 480,00</span></dd>' +
        '<dt>Data</dt><dd>14/01/2026<span class="excerpt">Data: 14/01/2026 09:42</span></dd>' +
        '<dt>Recebedor</dt><dd>Depósito Exemplo Ltda<span class="excerpt">Depósito Exemplo Ltda</span></dd>' +
        '<dt>CPF ou CNPJ do recebedor</dt><dd>00000000000000<span class="excerpt">CNPJ 00.000.000/0000-00 ' +
        "(fictício)</span></dd>" +
        '<dt>Pagador</dt><dd><span class="missing">Não consta</span></dd>' +
        '<dt>CPF ou CNPJ do pagador</dt><dd><span class="missing">Não consta</span></dd></dl>',
    );
  });

  it("shows the lines with their amounts and excerpts, that they add up to the total, the remarks, and the model", async () => {
    expect(await documentOf(contents.gravel)).toContain(
      '</dl><h3>Linhas</h3><table><thead><tr><th>Descrição</th><th class="amount">Valor</th></tr></thead><tbody>' +
        '<tr><td>Brita 2 m³<span class="excerpt">Brita 2 m³ 4 x 120,00 480,00</span></td>' +
        '<td class="amount">R$ 480,00</td></tr></tbody></table>' +
        '<p class="note">As linhas somam R$ 480,00, o total lido.</p>' +
        "<h3>Observações</h3><p>Nenhuma observação.</p>" +
        '<p class="note">Lido pelo modelo invented-model-a em 10/01/2026 às 10:30.</p></section></div>',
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
      '<tbody><tr><td>Brita 2 m³<span class="excerpt">Brita 480,00</span></td><td class="amount">R$ 480,00</td></tr>' +
        '<tr><td>Frete<span class="excerpt">Frete 25,00</span></td><td class="amount">R$ 25,00</td></tr></tbody>' +
        '</table><p class="note">As linhas somam R$ 505,00: R$ 25,00 de diferença para o total lido, que um ' +
        "desconto, um frete ou uma taxa podem explicar.</p>",
    );
    const short = readingOf({ items: [{ description: "Brita", amount: 45000, excerpt: "Brita 450,00" }] });
    expect(await documentOf(contents.gravel, onlyGravel(readFile(contents.gravel, short)))).toContain(
      '<p class="note">As linhas somam R$ 450,00: R$ 30,00 de diferença para o total lido,',
    );
  });

  it("says what the lines add up to when no total was read, and when there is no line", async () => {
    const noTotal = readingOf({ total: unreadable });
    const noLine = readingOf({ items: [] });

    expect(await documentOf(contents.gravel, onlyGravel(readFile(contents.gravel, noTotal)))).toContain(
      '<p class="note">As linhas somam R$ 480,00, e o total não foi lido.</p>',
    );
    expect(await documentOf(contents.gravel, onlyGravel(readFile(contents.gravel, noLine)))).toContain(
      "</dl><h3>Linhas</h3><p>Nenhuma linha lida.</p><h3>Observações</h3>",
    );
  });

  it("shows a field that cannot be read, and the remarks in their order with their line breaks as text", async () => {
    const reading = readingOf({
      date: unreadable,
      remarks: ["Pagamento em 30 dias\nsem juros", "Garantia de 90 dias"],
    });

    expect(await documentOf(contents.gravel, onlyGravel(readFile(contents.gravel, reading)))).toContain(
      '<dt>Data</dt><dd><span class="missing">Ilegível</span></dd>',
    );
    expect(await documentOf(contents.gravel, onlyGravel(readFile(contents.gravel, reading)))).toContain(
      '<h3>Observações</h3><ul class="remarks"><li class="excerpt">Pagamento em 30 dias\nsem juros</li>' +
        '<li class="excerpt">Garantia de 90 dias</li></ul>',
    );
  });

  it("keeps an excerpt's line breaks with the stylesheet, not with markup", async () => {
    const sheet = await respond(
      friday(),
      { business: undefined, file: fridayFiles() },
      { method: "GET", path: "/estilo.css" },
    );

    expect(sheet.body).toMatch(/\.excerpt \{[^}]*white-space: pre-wrap;/);
  });

  it("shows every message that brought the document: when, from whom, and its words", async () => {
    expect(await documentOf(contents.gravel)).toContain(
      '<section><h2>As mensagens que o trouxeram</h2><ul class="messages">' +
        '<li><p><strong>Empreiteiro Inventado</strong>, 09/01/2026 às 12:05</p><p class="excerpt">Nota da brita: R$ 480,00</p></li>' +
        '<li><p><strong>Empreiteiro Inventado</strong>, 09/01/2026 às 18:10</p><p class="excerpt">Nota da brita: R$ 480,00</p></li>' +
        "</ul></section>",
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
      '<li><p><strong>Empreiteiro Inventado</strong>, 09/01/2026 às 12:05</p><p class="excerpt">Nota da brita: R$ 480,00</p></li>' +
        "<li><p><strong>Empreiteiro Inventado</strong>, 09/01/2026 às 18:10</p>" +
        '<p class="note">Esta mensagem não aparece mais na conversa.</p></li>',
    );
  });

  it("says the message that brought it when there is one", async () => {
    expect(await documentOf(contents.sand)).toContain(
      '<section><h2>A mensagem que o trouxe</h2><ul class="messages"><li><p><strong>Empreiteiro Inventado</strong>, ' +
        '09/01/2026 às 12:05</p><p class="excerpt">Nota da areia: R$ 320,00</p></li></ul></section>',
    );
  });

  it("shows the item proposed from it, in its state, and what it proposes", async () => {
    expect(await documentOf(contents.gravel)).toContain(
      "</section><section><h2>Item proposto</h2><p>A conferir.</p>" +
        '<dl class="fields"><dt>Obra</dt><dd>cozinha</dd><dt>Valor</dt><dd>R$ 480,00</dd>' +
        "<dt>Descrição</dt><dd>Brita 2 m³</dd><dt>Dia da compra</dt><dd>14/01/2026</dd>" +
        "<dt>Fornecedor</dt><dd>Depósito Exemplo Ltda</dd><dt>CPF ou CNPJ do fornecedor</dt><dd>00000000000000</dd>" +
        "</dl></section></main>",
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
      "<p>Rejeitado.</p>" +
        '<dl class="fields"><dt>Obra</dt><dd>cozinha</dd><dt>Valor</dt><dd>R$ 480,00</dd>' +
        "<dt>Descrição</dt><dd>Brita 2 m³</dd><dt>Dia da compra</dt><dd>Não informado</dd>" +
        "<dt>Fornecedor</dt><dd>Não informado</dd><dt>CPF ou CNPJ do fornecedor</dt><dd>Não informado</dd></dl>",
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

    expect(await documentOf(contents.gravel, records)).toContain(
      "<p>A conferir.</p>" +
        '<dl class="fields"><dt>Obra</dt><dd>cozinha</dd><dt>Valor</dt><dd>R$ 480,00</dd><dt>Descrição</dt><dd>Brita</dd>' +
        "<dt>Dia da compra</dt><dd>14/01/2026</dd><dt>Fornecedor</dt><dd>Depósito Exemplo Ltda</dd>" +
        "<dt>CPF ou CNPJ do fornecedor</dt><dd>00000000000000</dd></dl>" +
        '<dl class="fields"><dt>Obra</dt><dd>cozinha</dd><dt>Valor</dt><dd>R$ 480,00</dd><dt>Descrição</dt><dd>Areia</dd>' +
        "<dt>Dia da compra</dt><dd>14/01/2026</dd><dt>Fornecedor</dt><dd>Depósito Exemplo Ltda</dd>" +
        "<dt>CPF ou CNPJ do fornecedor</dt><dd>00000000000000</dd></dl></section>",
    );
  });

  it("says when no item was proposed from it", async () => {
    expect(await documentOf(contents.quote)).toContain(
      "<section><h2>Item proposto</h2><p>Nenhum item foi proposto deste documento.</p></section></main>",
    );
  });

  it("embeds a PDF in a frame, with a plain link that opens it", async () => {
    expect(await documentOf(contents.quote)).toContain(
      `<h1>Orçamento</h1><div class="beside"><section class="file"><iframe src="/arquivos/${contents.quote}" ` +
        `title="O documento"></iframe><p><a href="/arquivos/${contents.quote}">Abrir o PDF</a></p></section>`,
    );
  });

  it("shows a JPEG as an image, by its content", async () => {
    expect(await documentOf(contents.late)).toContain(
      `<section class="file"><img src="/arquivos/${contents.late}" alt="O documento">`,
    );
  });

  it("says the file is not there, instead of a broken picture, and why its reading failed", async () => {
    const page = await documentOf(contents.sand);

    expect(page).toContain(
      '<h1>Leitura falhou</h1><div class="beside"><section class="file"><p class="missing">O arquivo não está aqui: ' +
        "não foi encontrado na pasta dos anexos, ou mudou desde que foi buscado.</p></section>" +
        '<section class="reading"><h2>A leitura falhou</h2><p>A resposta do modelo não foi uma leitura: não era JSON. ' +
        "Uma próxima importação tenta ler de novo.</p>" +
        '<p class="note">Última tentativa pelo modelo invented-model-a em 10/01/2026 às 10:30.</p></section></div>',
    );
    expect(page).not.toContain("<img");
  });

  it("says a file of another type is not shown, and why it can never be read", async () => {
    const page = await documentOf(contents.proof);

    expect(page).toContain(
      '<h1>Não pode ser lido</h1><div class="beside"><section class="file"><p class="missing">O arquivo não é uma ' +
        "imagem PNG ou JPEG nem um PDF, e não é mostrado.</p></section>" +
        '<section class="reading"><h2>Não pode ser lido</h2><p>Este arquivo não pode ser enviado para leitura: não é ' +
        'uma imagem PNG ou JPEG nem um PDF.</p><p class="note">Visto em 10/01/2026 às 10:30.</p></section></div>',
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

  it("links to the documents, and to the previous and the next one of the list", async () => {
    expect(await documentOf(contents.gravel)).toContain(
      `<nav><a href="/documentos">Todos os documentos</a><a href="/documentos/${contents.sand}" rel="next">Próximo</a></nav>`,
    );
    expect(await documentOf(contents.quote)).toContain(
      `<nav><a href="/documentos">Todos os documentos</a><a href="/documentos/${contents.sand}" rel="prev">Anterior</a>` +
        `<a href="/documentos/${contents.proof}" rel="next">Próximo</a></nav>`,
    );
    expect(await documentOf(contents.late)).toContain(
      `<nav><a href="/documentos">Todos os documentos</a><a href="/documentos/${contents.proof}" rel="prev">Anterior</a></nav>`,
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
      { business: undefined, file },
      { method: "GET", path: `/documentos/${hash}` },
    );

    expect(answer).toMatchObject({ status: 404, type: "text/html; charset=utf-8" });
    expect(answer.body).toContain("<h1>Página não encontrada</h1>");
    expect(file.asked).toEqual([]);
  });
});
