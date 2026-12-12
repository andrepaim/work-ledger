import { paidDocuments } from "../core/document-payments.ts";
import type { PaymentTold, ToldPart } from "../core/notice-asks.ts";
import type { AskMessage } from "../core/reimbursement-asks.ts";
import type { Records } from "../store/rows.ts";
import { documentPath, movementRow } from "./document-bank.ts";
import { labelOf, messageItem, paidDocumentName, sendersOf } from "./document-pages.ts";
import { type FormKeys, requestFields } from "./form-fields.ts";
import { formatDay } from "./format.ts";
import { amount, escapeHtml } from "./markup.ts";
import { moneyTable } from "./money-page.ts";
import { toldCode } from "./notices.ts";
import { toldAddress } from "./review-query.ts";
import { coveredWords, reais, section, toldAnswers, toldLine, toldQuestion } from "./review-questions.ts";

// A payment told in the chat, in A conferir, in Portuguese: its question, the muted line under it in the list, and the
// pane that shows it: why it is asked, the messages that say it, the payment, what it covered part by part, and the
// form that answers it, sent to the question's own address, which holds a code, never the payment's id. Every text from
// the records, a message, a name, a job or a description, goes through `escapeHtml` and is only ever the content of an
// element.

/** The answers of a payment told, as its form sends them in `acao`, the yes first, and what each records. */
export const toldActions = [
  ["confirmar", "confirm"],
  ["recusar", "reject"],
] as const;

/** How many parts of `told` are matched to an obligation. */
function matchedCount(told: PaymentTold): number {
  return told.parts.filter(({ obligation }) => obligation !== undefined).length;
}

/** The question of `told` (`toldQuestion`): the payment's amount, and how many parts are matched. */
export function toldQuestionOf(told: PaymentTold): string {
  return toldQuestion(told.payment.amount, matchedCount(told));
}

/** The muted line under the question of `told` in the list (`toldLine`): the person, the payment's day, what is unmatched. */
export function toldLineOf(told: PaymentTold): string {
  return toldLine(told.person.name, told.paidOn, told.parts.length - matchedCount(told));
}

/**
 * The pane of `told`: the alert, when there is one; its question as the heading; why it is asked, in the secondary look;
 * under `Na conversa`, the messages of the notice, in order, each as a document's page shows a message, the excerpt of
 * each of its parts marked in the message that writes it where it is there as it is written, an attachment read as a
 * link to its document's page; under `O pagamento`, its amount, its day, or `Não informado`, and its documents, each a
 * link as Combinados name them, or `Nenhum`, then its movement in the money page's table, when the bank keeps it; under
 * `O que ele cobre`, a ruled list of the parts, in the notice's order, and the line of the total; and the bar: a form
 * sent to the question's own address, with the fields every form carries, whose buttons say yes, primary, and no.
 */
export function toldDetail(records: Records, told: PaymentTold, keys: FormKeys, alert: string | undefined): string {
  const { payment } = told;
  const senders = sendersOf(records);
  const messages = told.messages.map((each) =>
    messageItem(each.message, senders, (words) => marked(words, excerptsOf(told, each)), attachedLine(each)),
  );
  const documents = paidDocuments(records.ledger, records.readings, payment).map(paidDocumentName);
  const facts = [
    ["Valor", amount(payment.amount)],
    ["Dia", told.paidOn === undefined ? "Não informado" : formatDay(told.paidOn)],
    ["Documentos", documents.length === 0 ? "Nenhum" : documents.join(", ")],
  ] as const;
  const row = movementRow(records, told.evidence);
  const moved =
    row === undefined ? "" : `<div class="sheet table pair-move">${moneyTable([{ row, aside: "" }], undefined)}</div>`;
  const { confirm, reject } = toldAnswers(matchedCount(told));
  const [[yes], [no]] = toldActions;
  return (
    `<section class="q-detail" aria-labelledby="pergunta">${alert === undefined ? "" : `<p class="alert" role="alert">${alert}</p>`}` +
    `<h2 class="question" id="pergunta">${toldQuestionOf(told)}</h2>` +
    `<div class="pair-why"><p>${whyTold(told)}</p></div>` +
    section("Na conversa", `<ul class="messages">${messages.join("")}</ul>`) +
    section(
      "O pagamento",
      `<ul class="facts pair-facts">${facts.map(([label, value]) => `<li><strong>${label}</strong><span>${value}</span></li>`).join("")}</ul>${moved}`,
    ) +
    section(
      "O que ele cobre",
      `<ul class="told-list">${told.parts.map((each) => partLine(records, each)).join("")}</ul>` +
        `<p class="told-total">${totalWords(told)}</p>`,
    ) +
    `<form class="q-actions" method="post" action="${toldAddress(undefined, toldCode(told))}">` +
    `${requestFields(keys)}<button class="btn primary" name="acao" value="${yes}">${confirm}</button>` +
    `<button class="btn" name="acao" value="${no}">${reject}</button></form></section>`
  );
}

/**
 * Why `told` is asked, a sentence: `Em 25/10/2026, na conversa, você disse o que este pagamento pagou.`, or the other
 * side's name, as recorded, when they said it.
 */
function whyTold(told: PaymentTold): string {
  const who = told.sayer === "owner" ? "você" : escapeHtml(told.person.name);
  return `Em ${formatDay(told.day)}, na conversa, ${who} disse o que este pagamento pagou.`;
}

/** The excerpts of the parts of `told` written in the message `each`, in the notice's order. */
function excerptsOf(told: PaymentTold, each: AskMessage): readonly string[] {
  return told.ask.parts.filter(({ message }) => message === each.said.number).map(({ excerpt }) => excerpt);
}

/**
 * The words of a message, `words`, escaped, with each of `excerpts` marked where it is written as it is, in their order,
 * each looked for after the one marked before it; one not found there is left unmarked.
 */
function marked(words: string, excerpts: readonly string[]): string {
  let rest = escapeHtml(words);
  let done = "";
  for (const excerpt of excerpts.map(escapeHtml)) {
    const at = rest.indexOf(excerpt);
    if (at >= 0) {
      done = `${done}${rest.slice(0, at)}<mark>${excerpt}</mark>`;
      rest = rest.slice(at + excerpt.length);
    }
  }
  return `${done}${rest}`;
}

/** Under a message of an ask, the link to the document its attachment was read as, when it was; nothing else. */
export function attachedLine({ document }: AskMessage): string {
  return document === undefined
    ? ""
    : `<p class="attached"><a href="${documentPath(document.hash)}">${labelOf(document)}</a></p>`;
}

/**
 * A part of a notice as a line of the ruled list: its excerpt as said, its amount, and what it is matched to
 * (`coveredWords`) with the obligation's job, or, in the secondary look, that no reimbursement of that amount is
 * registered.
 */
function partLine(records: Records, { part, obligation }: ToldPart): string {
  const what =
    obligation === undefined
      ? '<span class="told-what none">Sem reembolso registrado deste valor.</span>'
      : `<span class="told-what">${coveredWords(obligation, records.ledger)} ` +
        `<span class="told-job">· ${escapeHtml(obligation.job)}</span></span>`;
  return (
    `<li><span class="told-main">“${escapeHtml(part.excerpt)}”</span>` +
    `<span class="told-amount">${amount(part.amount)}</span>${what}</li>`
  );
}

/**
 * The line under the parts: `Total R$ 336,29 de R$ 400,00`, what the matched parts add up to of the payment's amount,
 * then, when something of the payment would be left for nothing, `; sobram R$ 63,71 sem destino`, and a full stop.
 */
function totalWords(told: PaymentTold): string {
  const left = told.left === 0 ? "" : `; sobram ${reais(told.left)} sem destino`;
  return `Total ${reais(told.matched)} de ${reais(told.payment.amount)}${left}.`;
}
