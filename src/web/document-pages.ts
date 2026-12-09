import type { Message, MessageObservation } from "../core/conversation.ts";
import { dayIn, jobTimeZone } from "../core/days.ts";
import type { DocumentType } from "../core/document-type.ts";
import type { FailedProblem, ReadingRecord, UnsupportedProblem } from "../core/kept-readings.ts";
import type { Item } from "../core/ledger.ts";
import { centavos, sum } from "../core/money.ts";
import type { Proposal, ProposalState } from "../core/proposals.ts";
import { arithmeticOf, type DocumentKind, type Field, type Reading } from "../core/reading.ts";
import type { KeptDocument } from "./documents.ts";
import { formatDay, formatInstant, formatReais } from "./format.ts";
import { escapeHtml, page } from "./pages.ts";

// The pages of the documents read, in Portuguese. Every text that comes from a reading, a message or a proposal was
// written by the model or by someone in a chat: it goes through `escapeHtml`, and it is only ever content, never an
// attribute. An excerpt keeps its line breaks through the stylesheet's `.excerpt`, not through markup.

/** What a document's page can show of its file: the file, as the type its content shows; or why it is not shown. */
export type ShownFile =
  | { readonly state: "shown"; readonly type: DocumentType }
  | { readonly state: "missing" | "of-another-type" };

/** The documents around one in the list, by their hashes: the one before it and the one after it, when there are. */
export type Neighbours = { readonly previous: string | undefined; readonly next: string | undefined };

/** The page of every document read or tried, `documents` in the order of the messages that brought them. */
export function documentsPage(documents: readonly KeptDocument[]): string {
  const listed =
    documents.length === 0 ? "<p>Nenhum documento lido ainda.</p>" : `${counts(documents)}${table(documents)}`;
  return page("Documentos", `<p><a href="/">Obras</a></p><h1>Documentos</h1>${listed}`, true);
}

/** The page of one document: its file beside what was read from it, the messages that brought it, and its proposal. */
export function documentPage(document: KeptDocument, file: ShownFile, neighbours: Neighbours): string {
  const { record } = document;
  const label = labelOf(record);
  return page(
    label,
    `${nav(neighbours)}<h1>${label}</h1>` +
      `<div class="beside"><section class="file">${fileView(record.hash, file)}</section>` +
      `<section class="reading">${readingView(record)}</section></div>` +
      `${messagesView(document.messages)}${proposalView(document.proposal)}`,
    true,
  );
}

function documentPath(hash: string): string {
  return escapeHtml(`/documentos/${hash}`);
}

function filePath(hash: string): string {
  return escapeHtml(`/arquivos/${hash}`);
}

/** How many documents there are, and how many of each kind, in the order each kind first comes. */
function counts(documents: readonly KeptDocument[]): string {
  const labels = documents.map(({ record }) => labelOf(record));
  const each = labels
    .filter((label, index) => labels.indexOf(label) === index)
    .map((label) => `<dt>${label}</dt><dd>${labels.filter((other) => other === label).length}</dd>`);
  return (
    `<p>${documents.length} ${documents.length === 1 ? "documento" : "documentos"}. Cada um aparece no dia da ` +
    `primeira mensagem que o trouxe, da mais antiga à mais recente.</p><dl>${each.join("")}</dl>`
  );
}

function table(documents: readonly KeptDocument[]): string {
  return (
    "<table><thead><tr><th>Dia</th><th>Enviado por</th><th>Tipo</th><th>Total</th><th>Data do documento</th>" +
    `<th>Item proposto</th></tr></thead><tbody>${documents.map(row).join("")}</tbody></table>`
  );
}

/** A document in the list: the day and sender of its first message, its kind, total and date, and its proposal. */
function row({ record, messages: [first], proposal }: KeptDocument): string {
  const reading = record.state === "read" ? record.reading : undefined;
  const cells = [
    formatDay(dayIn(first.message.at, jobTimeZone)),
    escapeHtml(senderOf(first.message)),
    `<a href="${documentPath(record.hash)}">${labelOf(record)}</a>`,
    reading === undefined ? "—" : cell(reading.total, formatReais),
    reading === undefined ? "—" : cell(reading.date, formatDay),
    proposal === undefined ? "Não" : proposalWords(proposal.state),
  ];
  return `<tr>${cells.map((each) => `<td>${each}</td>`).join("")}</tr>`;
}

/** What a document is, in a word or two: its kind as read, or what became of reading it. */
function labelOf(record: ReadingRecord): string {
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
function stateWords(field: { readonly state: "absent" | "unreadable" }): string {
  return field.state === "absent" ? "Não consta" : "Ilegível";
}

/** A field in a cell of the list: its value as `show` writes it, or its state in words. */
function cell<Value>(field: Field<Value>, show: (value: Value) => string): string {
  return field.state === "read" ? escapeHtml(show(field.value)) : stateWords(field);
}

/** A field on a document's page: its value as `show` writes it and the excerpt that says it, or its state in words. */
function detail<Value>(field: Field<Value>, show: (value: Value) => string): string {
  return field.state === "read"
    ? `${escapeHtml(show(field.value))}<span class="excerpt">${escapeHtml(field.excerpt)}</span>`
    : `<span class="missing">${stateWords(field)}</span>`;
}

function proposalWords(state: ProposalState): string {
  switch (state) {
    case "suggested":
      return "A conferir";
    case "pending":
      return "Pendente";
    case "confirmed":
      return "Confirmado";
    case "corrected":
      return "Corrigido";
    case "rejected":
      return "Rejeitado";
  }
}

/** Who sent a message: the name they go by; you, when you sent it; their number; or no one known. */
function senderOf(message: Message): string {
  return message.senderName ?? (message.fromOwner ? "Você" : message.sender) ?? "Remetente desconhecido";
}

function nav({ previous, next }: Neighbours): string {
  const links = [
    '<a href="/documentos">Todos os documentos</a>',
    ...(previous === undefined ? [] : [`<a href="${documentPath(previous)}" rel="prev">Anterior</a>`]),
    ...(next === undefined ? [] : [`<a href="${documentPath(next)}" rel="next">Próximo</a>`]),
  ];
  return `<nav>${links.join("")}</nav>`;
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

function readingView(record: ReadingRecord): string {
  switch (record.state) {
    case "read":
      return (
        `<h2>O que foi lido</h2>${fieldsView(record.reading)}${linesView(record.reading)}` +
        `${remarksView(record.reading.remarks)}` +
        `<p class="note">Lido pelo modelo ${escapeHtml(record.model)} em ${formatInstant(record.at)}.</p>`
      );
    case "failed": {
      const field = record.field === undefined ? "" : `, no campo <code>${escapeHtml(record.field)}</code>`;
      return (
        `<h2>A leitura falhou</h2><p>A resposta do modelo não foi uma leitura: ${failedWords(record.problem)}${field}. ` +
        "Uma próxima importação tenta ler de novo.</p>" +
        `<p class="note">Última tentativa pelo modelo ${escapeHtml(record.model)} em ${formatInstant(record.at)}.</p>`
      );
    }
    case "unsupported":
      return (
        `<h2>Não pode ser lido</h2><p>Este arquivo não pode ser enviado para leitura: ${unsupportedWords(record.problem)}.</p>` +
        `<p class="note">Visto em ${formatInstant(record.at)}.</p>`
      );
  }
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

function fieldsView(reading: Reading): string {
  const fields: readonly (readonly [string, string])[] = [
    ["Tipo", detail(reading.kind, kindWords)],
    ["Total", detail(reading.total, formatReais)],
    ["Data", detail(reading.date, formatDay)],
    ["Recebedor", detail(reading.receiver.name, String)],
    ["CPF ou CNPJ do recebedor", detail(reading.receiver.taxNumber, String)],
    ["Pagador", detail(reading.payer.name, String)],
    ["CPF ou CNPJ do pagador", detail(reading.payer.taxNumber, String)],
  ];
  return `<dl class="fields">${fields.map(([name, value]) => `<dt>${name}</dt><dd>${value}</dd>`).join("")}</dl>`;
}

/** The lines, each with its amount and excerpt, and whether they add up to the total. */
function linesView(reading: Reading): string {
  if (reading.items.length === 0) {
    return "<h3>Linhas</h3><p>Nenhuma linha lida.</p>";
  }
  const rows = reading.items.map(
    (line) =>
      `<tr><td>${escapeHtml(line.description)}<span class="excerpt">${escapeHtml(line.excerpt)}</span></td>` +
      `<td class="amount">${formatReais(line.amount)}</td></tr>`,
  );
  return (
    '<h3>Linhas</h3><table><thead><tr><th>Descrição</th><th class="amount">Valor</th></tr></thead>' +
    `<tbody>${rows.join("")}</tbody></table><p class="note">${sumWords(reading)}</p>`
  );
}

/**
 * Whether the lines add up to the total, and by how much they do not: a difference is said, not called an error, since
 * discounts, freight and fees are real.
 */
function sumWords(reading: Reading): string {
  const lines = `As linhas somam ${formatReais(sum(reading.items.map((line) => line.amount)))}`;
  const arithmetic = arithmeticOf(reading);
  switch (arithmetic.itemsAddUp) {
    case "yes":
      return `${lines}, o total lido.`;
    case "no":
      return (
        `${lines}: ${formatReais(centavos(Math.abs(arithmetic.difference)))} de diferença para o total lido, que um ` +
        "desconto, um frete ou uma taxa podem explicar."
      );
    case "unknown":
      return `${lines}, e o total não foi lido.`;
  }
}

function remarksView(remarks: readonly string[]): string {
  return remarks.length === 0
    ? "<h3>Observações</h3><p>Nenhuma observação.</p>"
    : `<h3>Observações</h3><ul class="remarks">${remarks.map((remark) => `<li class="excerpt">${escapeHtml(remark)}</li>`).join("")}</ul>`;
}

/** Every message that brought the document: who sent it and when, its words or its caption, and whether it is gone. */
function messagesView(messages: readonly MessageObservation[]): string {
  const items = messages.map(({ message, missingSince }) => {
    const words = message.text ?? message.attachment?.caption;
    return (
      `<li><p><strong>${escapeHtml(senderOf(message))}</strong>, ${formatInstant(message.at)}</p>` +
      `${words === undefined ? "" : `<p class="excerpt">${escapeHtml(words)}</p>`}` +
      `${missingSince === undefined ? "" : '<p class="note">Esta mensagem não aparece mais na conversa.</p>'}</li>`
    );
  });
  const heading = messages.length === 1 ? "A mensagem que o trouxe" : "As mensagens que o trouxeram";
  return `<section><h2>${heading}</h2><ul class="messages">${items.join("")}</ul></section>`;
}

/** The item proposed from the document, in its state, and what it proposes; or that none was proposed. */
function proposalView(proposal: Proposal | undefined): string {
  if (proposal === undefined) {
    return "<section><h2>Item proposto</h2><p>Nenhum item foi proposto deste documento.</p></section>";
  }
  const items = proposal.changes.flatMap((change) => (change.kind === "record-item" ? [itemView(change.item)] : []));
  return `<section><h2>Item proposto</h2><p>${proposalWords(proposal.state)}.</p>${items.join("")}</section>`;
}

function itemView(item: Item): string {
  const known = (value: string | undefined) => (value === undefined ? "Não informado" : escapeHtml(value));
  const fields: readonly (readonly [string, string])[] = [
    ["Obra", escapeHtml(item.job)],
    ["Valor", formatReais(item.amount)],
    ["Descrição", escapeHtml(item.description)],
    ["Dia da compra", known(item.day === undefined ? undefined : formatDay(item.day))],
    ["Fornecedor", known(item.supplierName)],
    ["CPF ou CNPJ do fornecedor", known(item.supplierTaxNumber)],
  ];
  return `<dl class="fields">${fields.map(([name, value]) => `<dt>${name}</dt><dd>${value}</dd>`).join("")}</dl>`;
}
