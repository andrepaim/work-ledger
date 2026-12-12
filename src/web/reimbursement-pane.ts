import type { Ask } from "../core/asks.ts";
import { ownSide } from "../core/ledger.ts";
import { capitalised } from "../core/profile.ts";
import type { AskMessage, ReimbursementAsk } from "../core/reimbursement-asks.ts";
import type { Records } from "../store/rows.ts";
import { documentPath } from "./document-bank.ts";
import { labelOf, messageItem, sendersOf } from "./document-pages.ts";
import { type FormKeys, requestFields } from "./form-fields.ts";
import { formatDay } from "./format.ts";
import { amount, escapeHtml } from "./markup.ts";
import { jobPath } from "./pages.ts";
import { reimbursementCode } from "./reimbursements.ts";
import { reimbursementAddress } from "./review-query.ts";
import { documentNamed, reais, reimbursementAnswers, reimbursementQuestion, section } from "./review-questions.ts";

// A reimbursement asked in the chat, in A conferir, in Portuguese: its question, the muted line under it in the list,
// and the pane that shows it: why it is asked, the messages that ask it, the receipt as registered, and the form that
// answers it, sent to the question's own address, which holds the code of its item's id. Every text from the records,
// a message, a name, a job or a description, goes through `escapeHtml` and is only ever the content of an element.

/** The answers of a reimbursement asked, as its form sends them in `acao`, the yes first, and what each records. */
export const reimbursementActions = [
  ["confirmar", "confirm"],
  ["recusar", "reject"],
] as const;

/** The question of `asked` (`reimbursementQuestion`): the business repays when the other side paid up front. */
export function askedQuestion(asked: ReimbursementAsk): string {
  return reimbursementQuestion(asked.amount, asked.side.person.name, asked.repaidBy === ownSide);
}

/** The muted line under the question of `asked` in the list: the day of the ask and the item's description. */
export function askedLine(asked: ReimbursementAsk): string {
  return `${formatDay(asked.day)} · ${escapeHtml(asked.item.description)}`;
}

/**
 * The pane of `asked`: the alert, when there is one; its question as the heading; why it is asked, in the secondary
 * look (`whyAsked`); under `Na conversa`, the messages of the ask, in order, each as a document's page shows a message,
 * the excerpt of what it is for marked in its message when it is there as it is written, an attachment read as a link
 * to its document's page; under the document's name, the item as registered, with its job, under what the profile calls
 * a piece of work, as a link to the job's page,
 * the amount the conversation stated when it is not the item's, and the link to the document; that answering yes
 * registers the other side in Pessoas, when it does; and the bar: a form sent to the question's own address, with the
 * fields every form carries, whose buttons say yes, primary, and no.
 */
export function reimbursementDetail(
  records: Records,
  asked: ReimbursementAsk,
  keys: FormKeys,
  alert: string | undefined,
): string {
  const { item, side, document, said } = asked;
  const named = documentNamed(document);
  const senders = sendersOf(records);
  const messages = asked.messages.map((each) =>
    messageItem(each.message, senders, (words) => marked(words, each, asked.ask), attachedLine(each)),
  );
  const facts = [
    ["Descrição", escapeHtml(item.description)],
    ["Valor", amount(item.amount)],
    ["Dia da compra", item.day === undefined ? "Não informado" : formatDay(item.day)],
    [capitalised(records.profile.work.singular), `<a href="${jobPath(item.job)}">${escapeHtml(item.job)}</a>`],
  ] as const;
  const stated =
    said === undefined
      ? ""
      : `<p class="said-line">Na conversa o valor dito foi ${reais(said)}; o registrado é ${reais(item.amount)}.</p>`;
  const also = side.registers
    ? `<p class="pair-also">Registra também ${escapeHtml(side.person.name)} em Pessoas.</p>`
    : "";
  const [[yes], [no]] = reimbursementActions;
  return (
    `<section class="q-detail" aria-labelledby="pergunta">${alert === undefined ? "" : `<p class="alert" role="alert">${alert}</p>`}` +
    `<h2 class="question" id="pergunta">${askedQuestion(asked)}</h2>` +
    `<div class="pair-why"><p>${whyAsked(asked, named)}</p></div>` +
    section("Na conversa", `<ul class="messages">${messages.join("")}</ul>`) +
    section(
      `O ${named}`,
      `<ul class="facts pair-facts">${facts.map(([label, value]) => `<li><strong>${label}</strong><span>${value}</span></li>`).join("")}</ul>` +
        `${stated}<p class="open"><a href="${documentPath(document.hash)}">Abrir o documento</a></p>`,
    ) +
    `${also}<form class="q-actions" method="post" action="${reimbursementAddress(undefined, reimbursementCode(asked))}">` +
    `${requestFields(keys)}<button class="btn primary" name="acao" value="${yes}">${reimbursementAnswers.confirm}</button>` +
    `<button class="btn" name="acao" value="${no}">${reimbursementAnswers.reject}</button></form></section>`
  );
}

/**
 * Why `asked` is asked, a sentence, on its day, in the conversation: when the other side asked, that they sent the
 * document, `named`, and asked to be paid back, or, when the owner sent it, that they asked to be paid back for it;
 * when the owner asked, that the owner sent it and asked the other side to pay it back, or asked them to.
 */
function whyAsked(asked: ReimbursementAsk, named: string): string {
  const name = escapeHtml(asked.side.person.name);
  const when = `Em ${formatDay(asked.day)}, na conversa,`;
  const own = asked.brought.fromOwner;
  if (asked.repaidBy === ownSide) {
    return own
      ? `${when} ${name} pediu reembolso deste ${named}.`
      : `${when} ${name} mandou este ${named} e pediu reembolso.`;
  }
  return own
    ? `${when} você mandou este ${named} e pediu reembolso a ${name}.`
    : `${when} você pediu a ${name} reembolso deste ${named}.`;
}

/**
 * The words of a message of an ask, `words`, escaped, with the excerpt of what the ask is for marked, when `each` is the
 * message it is cited from and the excerpt is in its words as it is written.
 */
function marked(words: string, each: AskMessage, ask: Ask): string {
  const shown = escapeHtml(words);
  if (ask.what.state !== "read" || ask.what.message !== each.said.number) {
    return shown;
  }
  const excerpt = escapeHtml(ask.what.excerpt);
  const at = shown.indexOf(excerpt);
  return at < 0 ? shown : `${shown.slice(0, at)}<mark>${excerpt}</mark>${shown.slice(at + excerpt.length)}`;
}

/** Under a message of an ask, the link to the document its attachment was read as, when it was; nothing else. */
function attachedLine({ document }: AskMessage): string {
  return document === undefined
    ? ""
    : `<p class="attached"><a href="${documentPath(document.hash)}">${labelOf(document)}</a></p>`;
}
