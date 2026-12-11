import type { Bank } from "../core/bank.ts";
import { conversationsReach } from "../core/conversation.ts";
import { dayIn, jobTimeZone } from "../core/days.ts";
import { readingCounts } from "../core/kept-readings.ts";
import { bankReach, moneyMoved, type OwnerSaid } from "../core/money-moved.ts";
import type { WaitingKind } from "../core/waiting.ts";
import type { Records } from "../store/rows.ts";
import { formatDay, formatInstant, writtenAtUtc } from "./format.ts";
import { bankBadge, escapeHtml, type Icon, icon, signedAmount } from "./markup.ts";
import { counts } from "./money-period.ts";
import { periodAddress } from "./money-query.ts";
import { waitingOf } from "./pairs.ts";
import { reviewAddress } from "./review-query.ts";

// The sheets of Hoje that do not depend on the period: what waits for a decision, how far each source reaches, and the
// latest movements. Every text from the data, a counterparty or a description, goes through `escapeHtml` and is only
// ever the content of an element; every address is one the application writes.

/** How each kind of decision that waits is named. */
const kindRows: readonly (readonly [WaitingKind, string])[] = [
  ["items", "Itens lidos de recibos"],
  ["payments", "Pagamentos"],
  ["asks", "Pedidos da conversa"],
  ["people", "Quem é quem"],
  ["relinks", "Pagamentos a religar ao banco"],
  ["others", "Outras"],
];

/** The address of the money page on everything imported. */
const everything = () => periodAddress("total", "tudo");

/** A sheet of Hoje: its head, named by `title` with the link `more` beside it when given, then its body. */
function sheet(id: string, title: string, more: string, body: string): string {
  return (
    `<section class="sheet panel" aria-labelledby="${id}"><div class="sheet-head"><h2 id="${id}">${title}</h2>` +
    `${more}</div>${body}</section>`
  );
}

/**
 * The decisions that wait, the pairs among the payments and the reimbursements asked among what the chat asks
 * (`waitingOf`): how many, with a link to A conferir, then how
 * many of each kind that has any, in the order of the kinds, each linking to A conferir listing that kind; or, when none
 * waits, that there is nothing to check.
 */
export function waitingSheet(records: Records): string {
  const waiting = waitingOf(records);
  if (waiting.total === 0) {
    return sheet(
      "a-conferir",
      "A conferir",
      "",
      `<div class="empty-state">${icon("done")}<p class="title">Nada a conferir.</p></div>`,
    );
  }
  const lead = waiting.total === 1 ? "1 decisão espera por você." : `${waiting.total} decisões esperam por você.`;
  const rows = kindRows
    .filter(([kind]) => waiting[kind] > 0)
    .map(
      ([kind, label]) =>
        `<li><a href="${reviewAddress(kind)}"><span>${label}</span><span class="n">${waiting[kind]}</span>` +
        `${icon("right")}</a></li>`,
    );
  return sheet(
    "a-conferir",
    "A conferir",
    `<a href="${reviewAddress(undefined)}">Ver todas</a>`,
    `<p class="lead-line">${lead}</p><ul class="kinds">${rows.join("")}</ul>`,
  );
}

/** How far each source reaches: the bank, the conversations of WhatsApp and the documents read, in that order. */
export function sourcesSheet(records: Records): string {
  const rows = [bankSource(records.bank), chatSource(records), documentsSource(records)];
  return sheet("fontes", "Fontes", "", `<ul class="sources">${rows.join("")}</ul>`);
}

/** A source's row: its icon, its label, what it reaches and a line more when there is one, a link when it has one. */
function source(mark: Icon, label: string, reach: string, more: string | undefined, path: string | undefined): string {
  const inside =
    `${icon(mark)}<span class="source"><strong>${label}</strong><span>${reach}</span>` +
    `${more === undefined ? "" : `<span class="more">${more}</span>`}</span>`;
  return path === undefined
    ? `<li><div>${inside}</div></li>`
    : `<li><a href="${escapeHtml(path)}">${inside}${icon("right")}</a></li>`;
}

/**
 * The bank: the last day imported and, when the source said up to when its data was available in a form `timeOf`
 * reads, that day and time in São Paulo; or that nothing was imported.
 */
function bankSource(bank: Bank): string {
  const { importedTo, availableUpTo } = bankReach(bank);
  if (importedTo === undefined) {
    return source("bank", "Banco", "nada importado ainda", undefined, everything());
  }
  const written = availableUpTo === undefined ? undefined : writtenAtUtc(availableUpTo);
  const more = written === undefined ? undefined : `dados disponíveis até ${formatInstant(written)}`;
  return source("bank", "Banco", `importado até ${formatDay(importedTo)}`, more, everything());
}

/**
 * WhatsApp: how many conversations were imported, and the day in São Paulo of the last instant the latest range read
 * covers, the second before its end, which it excludes; or that nothing was imported.
 */
function chatSource(records: Records): string {
  const reach = conversationsReach(records.conversations);
  if (reach === undefined) {
    return source("chat", "WhatsApp", "nada importado ainda", undefined, undefined);
  }
  const last = formatDay(dayIn(new Date(Date.parse(reach.readTo) - 1000).toISOString(), jobTimeZone));
  const words =
    reach.conversations === 1 ? `1 conversa, lida até ${last}` : `${reach.conversations} conversas, lidas até ${last}`;
  return source("chat", "WhatsApp", words, undefined, undefined);
}

/** The documents: how many were read and, when some failed or can never be read, how many have no reading. */
function documentsSource(records: Records): string {
  const { read, failed, unsupported } = readingCounts(records.readings);
  const without = failed + unsupported;
  if (read + without === 0) {
    return source("documents", "Documentos", "nenhum ainda", undefined, "/documentos");
  }
  const reading = read === 0 ? "nenhum lido" : `${read} ${read === 1 ? "lido" : "lidos"}`;
  const words = without === 0 ? reading : `${reading}, ${without} sem leitura`;
  return source("documents", "Documentos", words, undefined, "/documentos");
}

/**
 * The five latest movements the bank still brings that count, with what the owner said of it (`ownerSaid`), of
 * everything kept, newest first: who, or what it says when the bank names no one, the day in São Paulo, the amount with
 * its sign and the badge of the bank; or nothing at all when there is none.
 */
export function latestSheet(bank: Bank, said: OwnerSaid): string {
  const latest = moneyMoved(bank, undefined, jobTimeZone, said).rows.filter(counts).slice(0, 5);
  if (latest.length === 0) {
    return "";
  }
  const rows = latest.map(
    ({ movement, day }) =>
      `<li><span class="who">${escapeHtml(movement.counterparty ?? movement.description)}</span>` +
      `<span class="amount">${signedAmount(movement.amount, movement.direction)}</span>` +
      `<span class="date">${formatDay(day)}</span><span class="badge-cell">${bankBadge()}</span></li>`,
  );
  return sheet(
    "ultimos-movimentos",
    "Últimos movimentos",
    `<a href="${escapeHtml(everything())}">Ver todos</a>`,
    `<ul class="latest">${rows.join("")}</ul>`,
  );
}
