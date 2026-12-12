import type { AgreementTold } from "../core/agreement-asks.ts";
import type { Payer } from "../core/agreements.ts";
import type { Cited } from "../core/asks.ts";
import type { AskMessage } from "../core/reimbursement-asks.ts";
import type { Records } from "../store/rows.ts";
import type { Agreeing } from "./agreement-fields.ts";
import { agreementFields } from "./agreements.ts";
import { agreementToldCode } from "./agreements-told.ts";
import { writtenAmount } from "./correction-fields.ts";
import { messageItem, sendersOf } from "./document-pages.ts";
import { type FormKeys, requestFields } from "./form-fields.ts";
import { formatDay } from "./format.ts";
import { escapeHtml } from "./markup.ts";
import { attachedLine } from "./notice-pane.ts";
import { agreementAddress } from "./review-query.ts";
import { agreementToldAnswers, agreementToldQuestion, section } from "./review-questions.ts";

// An amount agreed in the chat, in A conferir, in Portuguese: its question, the muted line under it in the list, and the
// pane that shows it: why it is asked, the messages that say it, and the form that answers it, who pays whom, how much
// and for which job, sent to the question's own address, which holds a code, never a message's id. Every text from the
// records, a message, a name or a job, goes through `escapeHtml` and is only ever the content of an element or the
// value of a field.

/** The answers of an agreement told, as its forms send them in `acao`, the yes first, and what each records. */
export const agreementToldActions = [
  ["confirmar", "confirm"],
  ["recusar", "reject"],
] as const;

/** The id of the form whose fields say the agreement, which the bar's primary button sends. */
const formId = "combinado";

/** The question of `told` (`agreementToldQuestion`): the amount it states, and the person it is with. */
export function agreementToldQuestionOf(told: AgreementTold): string {
  return agreementToldQuestion(told.amount, told.person.name);
}

/** The muted line under the question of `told` in the list: the day of the ask, then what it is for when it says so. */
export function agreementToldLine(told: AgreementTold): string {
  const { what } = told.ask;
  return `${formatDay(told.day)}${what.state === "read" ? ` · ${escapeHtml(what.excerpt)}` : ""}`;
}

/**
 * The pane of `told`: the alert, when there is one; its question as the heading; why it is asked, in the secondary
 * look; under `Na conversa`, the messages of the ask, in order, each as a document's page shows a message, the excerpts
 * of its amount and of what it is for marked in the messages that write them where they are there as they are written,
 * an attachment read as a link to its document's page; under `O combinado`, the form sent to the question's own address,
 * with the hidden fields of every form and the fields of an agreement (`agreementFields`), who pays said with the
 * person's name, holding what `agreeing` says was chosen and typed, else no side and the amount told; and the bar: the
 * form's primary button, which records the agreement, and a form of its own, with the hidden fields of every form,
 * whose one button says it is no agreement.
 */
export function agreementToldDetail(
  records: Records,
  told: AgreementTold,
  keys: FormKeys,
  alert: string | undefined,
  agreeing: Agreeing | undefined,
): string {
  const senders = sendersOf(records);
  const messages = told.messages.map((each) =>
    messageItem(each.message, senders, (words) => marked(words, excerptsOf(told, each)), attachedLine(each)),
  );
  const name = escapeHtml(told.person.name);
  const labels: Readonly<Record<Payer, string>> = { person: `${name} paga a você`, "own-side": `Você paga a ${name}` };
  const shown = agreeing ?? { typed: { payer: undefined, amount: writtenAmount(told.amount), job: "" }, faults: [] };
  const address = agreementAddress(undefined, agreementToldCode(told));
  const [[yes], [no]] = agreementToldActions;
  return (
    `<section class="q-detail" aria-labelledby="pergunta">${alert === undefined ? "" : `<p class="alert" role="alert">${alert}</p>`}` +
    `<h2 class="question" id="pergunta">${agreementToldQuestionOf(told)}</h2>` +
    `<div class="pair-why"><p>Em ${formatDay(told.day)}, na conversa, vocês fecharam um valor.</p></div>` +
    section("Na conversa", `<ul class="messages">${messages.join("")}</ul>`) +
    section(
      "O combinado",
      `<form class="disclosed agree-form" id="${formId}" method="post" action="${address}">${requestFields(keys)}` +
        `${agreementFields(records, shown, labels)}</form>`,
    ) +
    `<div class="q-actions"><button class="btn primary" form="${formId}" name="acao" value="${yes}">` +
    `${agreementToldAnswers.confirm}</button><form method="post" action="${address}">${requestFields(keys)}` +
    `<button class="btn" name="acao" value="${no}">${agreementToldAnswers.reject}</button></form></div></section>`
  );
}

/** The excerpts of the amount and of what it is for of `told` written in the message `each`, in that order. */
function excerptsOf(told: AgreementTold, each: AskMessage): readonly string[] {
  const { amount, what } = told.ask;
  return [amount, what]
    .filter(
      (cited): cited is { readonly state: "read" } & Cited =>
        cited.state === "read" && cited.message === each.said.number,
    )
    .map(({ excerpt }) => excerpt);
}

/**
 * The words of a message, `words`, escaped, with each of `excerpts` marked where it is first written as it is, in the
 * order they come in the words; one not found there, or that overlaps one marked before it, is left unmarked.
 */
function marked(words: string, excerpts: readonly string[]): string {
  const shown = escapeHtml(words);
  const found = excerpts
    .map(escapeHtml)
    .map((excerpt) => ({ at: shown.indexOf(excerpt), excerpt }))
    .toSorted((left, right) => left.at - right.at);
  let done = "";
  let from = 0;
  for (const { at, excerpt } of found) {
    if (at >= from) {
      done = `${done}${shown.slice(from, at)}<mark>${excerpt}</mark>`;
      from = at + excerpt.length;
    }
  }
  return `${done}${shown.slice(from)}`;
}
