import type { Pair } from "../core/pairs.ts";
import type { Field } from "../core/reading.ts";
import { candidateLine, documentPath, movementCode, unlikeLine } from "./document-bank.ts";
import { labelOf, stateWords } from "./document-pages.ts";
import { type FormKeys, hiddenField, requestFields } from "./form-fields.ts";
import { formatDay } from "./format.ts";
import { amount, escapeHtml } from "./markup.ts";
import { moneyTable } from "./money-page.ts";
import { paymentQuestion, section } from "./review-questions.ts";

// A pair in A conferir, in Portuguese: its question, the muted line under it in the list, and the pane that shows it,
// why it is asked, the document and the movement, ending in the form that answers it, sent to the document's own address
// as the button of its page is, saying in a fixed word to come back here. Every text from the records goes through
// `escapeHtml` and is only ever the content of an element.

/** The field of a pair's form that says where the answer goes back to, and the one word it may hold: A conferir. */
export const backField = ["volta", "conferir"] as const;

/** The answers of a pair's form, as it sends them in `acao`, the yes first, and what each records. */
export const pairActions = [
  ["confirmar", "confirm"],
  ["recusar", "reject"],
] as const;

/**
 * The pane of `pair`: the alert, when there is one; its question as the heading; why it is asked, in the secondary look,
 * the amount and the days it was looked for by, then, when they are not what was read, the line of the document's page
 * that says so (`unlikeLine`); the document, as read, with a link to its page; the movement, as the document's page
 * shows it among its candidates, with no button; that answering yes registers the other side in Pessoas, when it does;
 * and the bar: a form sent to the document's address, with the code of the movement, the word that says to come back to
 * A conferir and the fields every form carries, whose buttons say yes, primary, and no.
 */
export function pairDetail(pair: Pair, keys: FormKeys, alert: string | undefined): string {
  const { record, near, candidate, side } = pair;
  const { movement } = candidate.row;
  const also = side.registers
    ? `<p class="pair-also">Registra também ${escapeHtml(side.person.name)} em Pessoas.</p>`
    : "";
  const [[yes], [no]] = pairActions;
  return (
    `<section class="q-detail" aria-labelledby="pergunta">${alert === undefined ? "" : `<p class="alert" role="alert">${alert}</p>`}` +
    `<h2 class="question" id="pergunta">${paymentQuestion(pair.record)}</h2><div class="pair-why"><p>É o único movimento de ` +
    `${amount(near.total)} entre ${formatDay(near.window.from)} e ${formatDay(near.window.to)}, e nenhum outro ` +
    `documento parece com ele.</p>${unlikeLine(near)}</div>` +
    section(
      "O documento",
      `${documentFacts(pair)}<p class="open"><a href="${documentPath(record.hash)}">Abrir o documento</a></p>`,
    ) +
    section(
      "O movimento",
      `<div class="sheet table pair-move">${moneyTable([{ row: candidate.row, aside: candidateLine(candidate) }], undefined)}</div>`,
    ) +
    `${also}<form class="q-actions" method="post" action="${documentPath(record.hash)}">` +
    `${hiddenField("movimento", movementCode(movement))}${hiddenField(...backField)}${requestFields(keys)}` +
    `<button class="btn primary" name="acao" value="${yes}">É este o pagamento</button>` +
    `<button class="btn" name="acao" value="${no}">Não é</button></form></section>`
  );
}

/**
 * The document of a pair as it was read, in the pane's facts: its kind, its total, its date, and its receiver when the
 * movement went out, else its payer, each in words when it was not read.
 */
function documentFacts({ record, candidate }: Pair): string {
  const { reading } = record;
  const out = candidate.row.movement.direction === "out";
  const facts = [
    ["Tipo", labelOf(record)],
    ["Total", read(reading.total, amount)],
    ["Data", read(reading.date, formatDay)],
    out ? ["Recebedor", read(reading.receiver.name, escapeHtml)] : ["Pagador", read(reading.payer.name, escapeHtml)],
  ] as const;
  return `<ul class="facts pair-facts">${facts.map(([label, value]) => `<li><strong>${label}</strong><span>${value}</span></li>`).join("")}</ul>`;
}

/** A field as read: its value as the markup `show` writes, or its state in words. */
function read<Value>(field: Field<Value>, show: (value: Value) => string): string {
  return field.state === "read" ? show(field.value) : stateWords(field);
}
