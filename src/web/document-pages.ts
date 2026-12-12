import { appearancesOf } from "../core/appearances.ts";
import type { Movement } from "../core/bank.ts";
import type { Message, MessageObservation } from "../core/conversation.ts";
import { dayIn, jobTimeZone } from "../core/days.ts";
import { type MovementPayment, movementPayments, type PaidDocument } from "../core/document-payments.ts";
import type { DocumentType } from "../core/document-type.ts";
import { entryHolding, ownerSaid } from "../core/entries.ts";
import { everyone, type Someone } from "../core/everyone.ts";
import { correctedItem, itemChanges } from "../core/item-corrections.ts";
import type { FailedProblem, ReadingRecord, UnsupportedProblem } from "../core/kept-readings.ts";
import type { Item } from "../core/ledger.ts";
import { centavos, sum } from "../core/money.ts";
import { type NearDocuments, nearDocuments } from "../core/near-movements.ts";
import { capitalised, type WorkWord } from "../core/profile.ts";
import type { Proposal, ProposalState } from "../core/proposals.ts";
import { arithmeticOf, type DocumentKind, type Field, type Reading } from "../core/reading.ts";
import type { Records } from "../store/rows.ts";
import { correctionLines } from "./correction-form.ts";
import { documentPath, nearPlace } from "./document-bank.ts";
import type { KeptDocument } from "./documents.ts";
import { formatDay, formatInstant } from "./format.ts";
import { amount, escapeHtml, icon, suggestedBadge } from "./markup.ts";
import type { Aside } from "./money-page.ts";
import { entryPath } from "./people-query.ts";
import type { Page } from "./shell.ts";

// The pages of the documents read, in Portuguese. Every text that comes from a reading, a message or a proposal was
// written by the model or by someone in a chat: it goes through `escapeHtml`, and it is only ever content, never an
// attribute. An excerpt and a message keep their line breaks through the stylesheet, not through markup.

/** What a document's page can show of its file: the file, as the type its content shows; or why it is not shown. */
export type ShownFile =
  | { readonly state: "shown"; readonly type: DocumentType }
  | { readonly state: "missing" | "of-another-type" };

/** The documents around one in the list, by their hashes: the one before it and the one after it, when there are. */
export type Neighbours = { readonly previous: string | undefined; readonly next: string | undefined };

/**
 * Who sent a message, as the pages of the documents say it: markup, a link to their page under Pessoas when they have
 * one.
 */
export type Senders = (message: Message) => string;

/**
 * Who sent each message, as the records tell it: the name the source showed for them; `Você` when the owner sent it;
 * the name of the person recorded with their id as a chat sender; or `Remetente sem nome`; never the id. When their id
 * is held by an entry of Pessoas, a person or one of nobody's, the name links to its page; the owner's never does.
 */
export function sendersOf(records: Records): Senders {
  const named = sendersNamed(records);
  return (message) => {
    const { name, entry } = named(message);
    return entry === undefined ? name : `<a class="sender" href="${entryPath(entry)}">${name}</a>`;
  };
}

/** Who sent each message, as `sendersOf` names them, in words only, with no link. */
export function senderNamesOf(records: Records): Senders {
  const named = sendersNamed(records);
  return (message) => named(message).name;
}

/**
 * Who sent each message, as `sendersOf` tells it: the name, escaped, and the entry of Pessoas that holds their id, when
 * one does and the owner did not send it.
 */
function sendersNamed(
  records: Records,
): (message: Message) => { readonly name: string; readonly entry: Someone | undefined } {
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  const entries = everyone(records.people, appearances);
  return (message) => {
    const entry =
      message.sender === undefined || message.fromOwner
        ? undefined
        : entryHolding(entries, { kind: "chat-sender", source: message.source, value: message.sender });
    const recorded = entry?.as === "person" ? entry.person.name : undefined;
    const name = escapeHtml(message.senderName ?? (message.fromOwner ? "Você" : recorded) ?? "Remetente sem nome");
    return { name, entry };
  };
}

/** The page of every document read or tried, `documents` in the order of the messages that brought them. */
export function documentsPage(documents: readonly KeptDocument[], senders: Senders): Page {
  const listed =
    documents.length === 0
      ? '<p class="sheet empty">Nenhum documento lido ainda.</p>'
      : `${counts(documents)}${table(documents, senders)}`;
  return { title: "Documentos", screen: "documents", content: `<h1>Documentos</h1>${listed}` };
}

/**
 * The page of one document: its file beside what was read from it, its part of the bank, `bank`, the markup
 * `bankSection` gives, the messages that brought it, ending in `asked`, the line of what the chat asked of it, and its
 * proposal, its job named by what the business calls a piece of work, `work`.
 */
export function documentPage(
  document: KeptDocument,
  file: ShownFile,
  neighbours: Neighbours,
  senders: Senders,
  { bank, asked, work }: { readonly bank: string; readonly asked: string; readonly work: WorkWord },
): Page {
  const { record } = document;
  const label = labelOf(record);
  return {
    title: label,
    screen: "documents",
    content:
      `<a class="back" href="/documentos">${icon("left")}Documentos</a>` +
      `<div class="head"><h1>${label}</h1>${pager(neighbours)}</div>` +
      `<div class="beside"><section class="sheet file">${fileView(record.hash, file)}</section>` +
      `<div class="stack">${readingView(record)}</div></div>` +
      `<div class="stack">${bank}${messagesView(document.messages, senders, asked)}` +
      `${proposalView(document.proposal, work)}</div>`,
  };
}

function filePath(hash: string): string {
  return escapeHtml(`/arquivos/${hash}`);
}

/** How many documents there are, and how many of each kind, in the order each kind first comes. */
function counts(documents: readonly KeptDocument[]): string {
  const labels = documents.map(({ record }) => labelOf(record));
  const each = labels
    .filter((label, index) => labels.indexOf(label) === index)
    .map((label) => `<div><dt>${label}</dt><dd>${labels.filter((other) => other === label).length}</dd></div>`);
  return (
    `<p class="lead">${documents.length} ${documents.length === 1 ? "documento" : "documentos"}. Cada um aparece no ` +
    `dia da primeira mensagem que o trouxe, da mais antiga à mais recente.</p><dl class="counts">${each.join("")}</dl>`
  );
}

function table(documents: readonly KeptDocument[], senders: Senders): string {
  return (
    '<div class="sheet table"><table><thead><tr><th>Dia</th><th>Enviado por</th><th>Tipo</th><th class="num">Total</th>' +
    `<th>Data do documento</th><th>Item proposto</th></tr></thead><tbody>` +
    `${documents.map((document) => row(document, senders)).join("")}</tbody>` +
    "</table></div>"
  );
}

/**
 * A document in the list, a row that opens its page: the day and sender of its first message, its kind, total and
 * date, and its proposal.
 */
function row({ record, messages: [first], proposal }: KeptDocument, senders: Senders): string {
  const reading = record.state === "read" ? record.reading : undefined;
  return (
    `<tr class="link"><td class="date">${formatDay(dayIn(first.message.at, jobTimeZone))}</td>` +
    `<td>${senders(first.message)}</td>` +
    `<td><a href="${documentPath(record.hash)}">${labelOf(record)}</a></td>` +
    `<td class="num">${reading === undefined ? "—" : cell(reading.total, amount)}</td>` +
    `<td class="date">${reading === undefined ? "—" : cell(reading.date, day)}</td>` +
    `<td>${proposal === undefined ? "Não" : proposalState(proposal.state)}</td></tr>`
  );
}

/** What a document is, in a word or two: its kind as read, or what became of reading it. */
export function labelOf(record: ReadingRecord): string {
  switch (record.state) {
    case "failed":
      return "Leitura falhou";
    case "unsupported":
      return "Não pode ser lido";
    case "read": {
      const { kind } = record.reading;
      return kind.state === "read" ? kindWords(kind.value) : `Tipo ${stateWords(kind).toLowerCase()}`;
    }
  }
}

function kindWords(kind: DocumentKind): string {
  switch (kind) {
    case "receipt":
      return "Recibo";
    case "quote":
      return "Orçamento";
    case "payment-proof":
      return "Comprovante de pagamento";
    case "other":
      return "Outro documento";
  }
}

/** A field that was not read, in words. */
export function stateWords(field: { readonly state: "absent" | "unreadable" }): string {
  return field.state === "absent" ? "Não consta" : "Ilegível";
}

/** A day read from a document, as text. */
function day(value: string): string {
  return escapeHtml(formatDay(value));
}

/** A field in a cell of the list: its value as the markup `show` writes, or its state in words. */
function cell<Value>(field: Field<Value>, show: (value: Value) => string): string {
  return field.state === "read" ? show(field.value) : stateWords(field);
}

/**
 * A field on a document's page: its value as the markup `show` writes and the excerpt that says it, or its state in
 * words.
 */
function detail<Value>(field: Field<Value>, show: (value: Value) => string): string {
  return field.state === "read"
    ? `${show(field.value)}<span class="excerpt">${escapeHtml(field.excerpt)}</span>`
    : `<span class="missing">${stateWords(field)}</span>`;
}

/**
 * The state of a proposal: one that waits for a decision, suggested or left pending, carries the badge of what is
 * suggested; the others say what was decided.
 */
function proposalState(state: ProposalState): string {
  switch (state) {
    case "suggested":
      return suggestedBadge();
    case "pending":
      return `${suggestedBadge()} Pendente`;
    case "confirmed":
      return "Confirmado";
    case "corrected":
      return "Corrigido";
    case "rejected":
      return "Rejeitado";
  }
}

/** The previous and the next document of the list, when there are. */
function pager({ previous, next }: Neighbours): string {
  const links = [
    ...(previous === undefined ? [] : [`<a href="${documentPath(previous)}" rel="prev">${icon("left")}Anterior</a>`]),
    ...(next === undefined ? [] : [`<a href="${documentPath(next)}" rel="next">Próximo${icon("right")}</a>`]),
  ];
  return links.length === 0 ? "" : `<nav class="pager" aria-label="Outros documentos">${links.join("")}</nav>`;
}

/**
 * The file: a picture shown as one, a PDF in a frame, which loads no script of the page, each with a plain link that
 * opens it, since some browsers show no PDF inline; or why it is not shown, in place of a broken picture.
 */
function fileView(hash: string, file: ShownFile): string {
  switch (file.state) {
    case "missing":
      return '<p class="missing">O arquivo não está aqui: não foi encontrado na pasta dos anexos, ou mudou desde que foi buscado.</p>';
    case "of-another-type":
      return '<p class="missing">O arquivo não é uma imagem PNG ou JPEG nem um PDF, e não é mostrado.</p>';
    case "shown":
      return file.type === "application/pdf"
        ? `<iframe src="${filePath(hash)}" title="O documento"></iframe><p><a href="${filePath(hash)}">Abrir o PDF</a></p>`
        : `<img src="${filePath(hash)}" alt="O documento"><p><a href="${filePath(hash)}">Abrir a imagem</a></p>`;
  }
}

/** What reading the file gave, each part a sheet: the fields, the lines and the remarks; or why there is no reading. */
function readingView(record: ReadingRecord): string {
  switch (record.state) {
    case "read":
      return readView(record, "h2");
    case "failed": {
      const field = record.field === undefined ? "" : `, no campo <code>${escapeHtml(record.field)}</code>`;
      return (
        `<section class="sheet"><h2>A leitura falhou</h2><p>A resposta do modelo não foi uma leitura: ` +
        `${failedWords(record.problem)}${field}. Uma próxima importação tenta ler de novo.</p>` +
        `<p class="note">Última tentativa pelo modelo ${escapeHtml(record.model)} em ${formatInstant(record.at)}.</p>` +
        "</section>"
      );
    }
    case "unsupported":
      return (
        `<section class="sheet"><h2>Não pode ser lido</h2><p>Este arquivo não pode ser enviado para leitura: ` +
        `${unsupportedWords(record.problem)}.</p><p class="note">Visto em ${formatInstant(record.at)}.</p></section>`
      );
  }
}

/** A file that was read, with what reading it gave. */
export type ReadRecord = Extract<ReadingRecord, { readonly state: "read" }>;

/**
 * What reading a file gave, each part a sheet with its heading at the level `heading` names, so that it fits under the
 * headings of the page that shows it: the fields, with the model that read them and when, the lines and the remarks.
 */
export function readView(record: ReadRecord, heading: "h2" | "h4"): string {
  const { reading } = record;
  return (
    `<section class="sheet"><${heading}>O que foi lido</${heading}>${fieldsView(reading)}` +
    `<p class="note">Lido pelo modelo ${escapeHtml(record.model)} em ${formatInstant(record.at)}.</p></section>` +
    `${linesView(reading, heading)}${remarksView(reading.remarks, heading)}`
  );
}

function failedWords(problem: FailedProblem): string {
  switch (problem) {
    case "answer-incomplete":
      return "terminou incompleta";
    case "answer-empty":
      return "veio sem texto";
    case "answer-not-json":
      return "não era JSON";
    case "answer-of-another-shape":
      return "não tinha a forma pedida";
    case "not-well-formed":
      return "quebrava uma regra da leitura";
  }
}

function unsupportedWords(problem: UnsupportedProblem): string {
  switch (problem) {
    case "empty-document":
      return "está vazio";
    case "document-too-large":
      return "é grande demais";
    case "unsupported-document":
      return "não é uma imagem PNG ou JPEG nem um PDF";
  }
}

/** Label and value, one under the other, for each field. */
function fieldList(fields: readonly (readonly [string, string])[]): string {
  return `<dl class="fields">${fields.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join("")}</dl>`;
}

function fieldsView(reading: Reading): string {
  return fieldList([
    ["Tipo", detail(reading.kind, kindWords)],
    ["Total", detail(reading.total, amount)],
    ["Data", detail(reading.date, day)],
    ["Recebedor", detail(reading.receiver.name, escapeHtml)],
    ["CPF ou CNPJ do recebedor", detail(reading.receiver.taxNumber, escapeHtml)],
    ["Pagador", detail(reading.payer.name, escapeHtml)],
    ["CPF ou CNPJ do pagador", detail(reading.payer.taxNumber, escapeHtml)],
  ]);
}

/** The lines as a ruled table, each with its amount and excerpt, and whether they add up to the total. */
function linesView(reading: Reading, heading: "h2" | "h4"): string {
  const title = `<${heading}>Linhas</${heading}>`;
  if (reading.items.length === 0) {
    return `<section class="sheet">${title}<p>Nenhuma linha lida.</p></section>`;
  }
  const rows = reading.items.map(
    (line) =>
      `<tr><td>${escapeHtml(line.description)}<span class="excerpt">${escapeHtml(line.excerpt)}</span></td>` +
      `<td class="num">${amount(line.amount)}</td></tr>`,
  );
  return (
    `<section class="sheet table">${title}<table><thead><tr><th>Descrição</th><th class="num">Valor</th></tr>` +
    `</thead><tbody>${rows.join("")}</tbody></table><p class="note">${sumWords(reading)}</p></section>`
  );
}

/**
 * Whether the lines add up to the total, and by how much they do not: a difference is said, not called an error, since
 * discounts, freight and fees are real.
 */
function sumWords(reading: Reading): string {
  const lines = `As linhas somam ${amount(sum(reading.items.map((line) => line.amount)))}`;
  const arithmetic = arithmeticOf(reading);
  switch (arithmetic.itemsAddUp) {
    case "yes":
      return `${lines}, o total lido.`;
    case "no":
      return (
        `${lines}: ${amount(centavos(Math.abs(arithmetic.difference)))} de diferença para o total lido, que um ` +
        "desconto, um frete ou uma taxa podem explicar."
      );
    case "unknown":
      return `${lines}, e o total não foi lido.`;
  }
}

function remarksView(remarks: readonly string[], heading: "h2" | "h4"): string {
  const listed =
    remarks.length === 0
      ? "<p>Nenhuma observação.</p>"
      : `<ul class="remarks">${remarks.map((remark) => `<li class="excerpt">${escapeHtml(remark)}</li>`).join("")}</ul>`;
  return `<section class="sheet"><${heading}>Observações</${heading}>${listed}</section>`;
}

/**
 * The line under a movement's description in the money page's table, wherever it lists the movement, of `records`:
 * what it pays, when it is the current evidence of a payment (`movementPayments`, `paidLine`); else the documents it is
 * near (`nearDocuments`, in São Paulo, with what the owner said of the bank), which leave out what a payment settles.
 */
export function movementLine(records: Records): Aside {
  const pays = movementPayments(records.ledger, records.readings);
  const said = ownerSaid(records.people, records.bank);
  const near = nearDocumentsLine(nearDocuments(records.bank, records.ledger, records.readings, jobTimeZone, said));
  return (row) => {
    const paying = pays(row.movement);
    return paying === undefined ? near(row) : paidLine(paying, row.movement);
  };
}

/**
 * The line of the documents `near` says a movement is near, in their order: `Parece com:` and, for each, what it is as
 * the list of documents says it and the day it is looked for by, the one registered once its item is, linking to its
 * section of the bank's movements; never called the payment. Nothing for a movement near none.
 */
function nearDocumentsLine(near: NearDocuments): Aside {
  return ({ movement }) => {
    const links = near(movement).map(
      ({ record, date }) =>
        `<a href="${documentPath(record.hash)}#${nearPlace}">${labelOf(record)} de ${day(date)}</a>`,
    );
    return links.length === 0 ? "" : `<span class="near">Parece com: ${links.join(", ")}</span>`;
  };
}

/**
 * The line of what `movement` pays, a fact, with the check mark: `Pago:`, or `Recebido:` for money that came in, and
 * each document of the payment, in its order, as the line of likeness names it (`paidDocumentName`); for a payment of
 * no document, `Pagamento registrado.` alone.
 */
function paidLine({ documents }: MovementPayment, movement: Movement): string {
  const named = documents.map(paidDocumentName);
  const words =
    named.length === 0
      ? "Pagamento registrado."
      : `${movement.direction === "out" ? "Pago" : "Recebido"}: ${named.join(", ")}`;
  return `<span class="paid">${icon("done")}${words}</span>`;
}

/**
 * A document of a payment as the line of what a movement pays names it: what it is as the list of documents says it and
 * the day it is looked for by, when there is one, linking to its section of the bank's movements; a document whose
 * reading is not kept said `Documento`, linking nowhere.
 */
export function paidDocumentName({ hash, record, date }: PaidDocument): string {
  return record === undefined
    ? "Documento"
    : `<a href="${documentPath(hash)}#${nearPlace}">${labelOf(record)}${date === undefined ? "" : ` de ${day(date)}`}</a>`;
}

/**
 * Every message that brought the document: who sent it and when, its words or its caption, and whether it is gone; then
 * `asked`.
 */
function messagesView(messages: readonly MessageObservation[], senders: Senders, asked: string): string {
  const items = messages.map(({ message, missingSince }) =>
    messageItem(
      message,
      senders,
      escapeHtml,
      missingSince === undefined ? "" : '<p class="note">Esta mensagem não aparece mais na conversa.</p>',
    ),
  );
  const heading = messages.length === 1 ? "A mensagem que o trouxe" : "As mensagens que o trouxeram";
  return `<section class="sheet"><h2>${heading}</h2><ul class="messages">${items.join("")}</ul>${asked}</section>`;
}

/**
 * A message as an item of the list of messages: who sent it, as `senders` says, and when, in São Paulo; its words or,
 * with none, its caption, as the markup `shown` makes of them, when it has either; and then `below`.
 */
export function messageItem(
  message: Message,
  senders: Senders,
  shown: (words: string) => string,
  below: string,
): string {
  const words = message.text ?? message.attachment?.caption;
  return (
    `<li><p class="who"><strong>${senders(message)}</strong>, ${formatInstant(message.at)}</p>` +
    `${words === undefined ? "" : `<p class="words">${shown(words)}</p>`}${below}</li>`
  );
}

/**
 * The item proposed from the document, in its state: while it waits or once rejected, under `Item proposto`, what the
 * proposal records; once confirmed or corrected, under `Item registrado`, what was recorded, the item as a correction
 * recorded it (`correctedItem`) followed by what the correction changed (`correctionLines`), as A conferir says it; or
 * that none was proposed. The job is named by `work`.
 */
function proposalView(proposal: Proposal | undefined, work: WorkWord): string {
  if (proposal === undefined) {
    return '<section class="sheet"><h2>Item proposto</h2><p>Nenhum item foi proposto deste documento.</p></section>';
  }
  const corrected = correctedItem(proposal);
  const proposed = proposal.changes.flatMap((change) => (change.kind === "record-item" ? [change.item] : []));
  const items = corrected === undefined ? proposed : [corrected];
  const recorded = proposal.state === "confirmed" || proposal.state === "corrected";
  return (
    `<section class="sheet"><h2>${recorded ? "Item registrado" : "Item proposto"}</h2>` +
    `<p class="state">${proposalState(proposal.state)}</p>${items.map((item) => itemView(item, work)).join("")}` +
    `${correctionLines(itemChanges(proposal), work)}</section>`
  );
}

/** What an item records, field by field, its job under what the business calls a piece of work, `work`. */
function itemView(item: Item, work: WorkWord): string {
  const known = (value: string | undefined) => (value === undefined ? "Não informado" : escapeHtml(value));
  return fieldList([
    [capitalised(work.singular), escapeHtml(item.job)],
    ["Valor", amount(item.amount)],
    ["Descrição", escapeHtml(item.description)],
    ["Dia da compra", known(item.day === undefined ? undefined : formatDay(item.day))],
    ["Fornecedor", known(item.supplierName)],
    ["CPF ou CNPJ do fornecedor", known(item.supplierTaxNumber)],
  ]);
}
