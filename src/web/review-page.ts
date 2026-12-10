import { appearancesOf } from "../core/appearances.ts";
import { type Action, type Proposal, proposalChart } from "../core/proposals.ts";
import { decisionOf, type Question, questionOf, waitingQuestions } from "../core/review.ts";
import { type WaitingKind, waitingKinds } from "../core/waiting.ts";
import type { Records } from "../store/rows.ts";
import { documentsOf } from "./documents.ts";
import { formatInstant, writtenAtUtc } from "./format.ts";
import { escapeHtml, icon } from "./markup.ts";
import { reviewAddress } from "./review-query.ts";
import { answerWords, detailWords, kindIcons, mutedWords, questionWords } from "./review-questions.ts";
import type { Page } from "./shell.ts";

// A conferir, the queue of what waits for the owner's decision, in Portuguese: every proposal that waits, as a question,
// and one of them in the detail, with why it is asked, what confirming would record and the evidence, and under them a
// form whose buttons answer it, for the proposals this screen can decide. Every address it writes keeps the filter.

/** Each kind of decision as its chip names it. */
const chipLabels: Readonly<Record<WaitingKind, string>> = {
  items: "Itens de recibos",
  people: "Quem é quem",
  relinks: "Pagamentos a religar",
  others: "Outras",
};

/** How a decided proposal was decided, in a word. */
const decidedWords = { confirmed: "confirmada", corrected: "corrigida", rejected: "recusada" } as const;

/** The actions the buttons of this screen take, each as its form sends it in `acao`, in the order they are drawn. */
export const formActions = [
  ["confirmar", "confirm"],
  ["recusar", "reject"],
  ["depois", "defer"],
] as const satisfies readonly (readonly [string, Action])[];

/** An action a button of this screen takes. */
export type FormAction = (typeof formActions)[number][1];

/** What the form of a page carries for the server to know it: the secret of this run, and the id of the decision. */
export type FormKeys = { readonly secret: string; readonly decisionId: string };

/**
 * What a page of A conferir shows of `records`: the kind of decision listed, or every kind; the proposal in the detail,
 * when one is asked for, else the first of the list; the id the address says was just decided, if any; and a line that
 * tells why a decision on the proposal shown was refused, if one was.
 */
export type Review = {
  readonly filter: WaitingKind | undefined;
  readonly shown: Proposal | undefined;
  readonly done: string | undefined;
  readonly alert: string | undefined;
};

/**
 * A conferir for `records`, listing the proposals that wait of the kind asked for, or of every kind, in the order they
 * are kept. With nothing waiting and nothing shown, the quiet state in place of the two panes; with nothing of the kind
 * asked, a line that links to every kind. Above them, when the proposal just decided was decided by a button of this
 * screen, what was decided, worked out from its records.
 */
export function reviewPage(records: Records, review: Review, keys: FormKeys): Page {
  const { filter, shown } = review;
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  const waiting = waitingQuestions(records.proposals, records.people, appearances);
  const listed = waiting.filter(({ question }) => filter === undefined || question.kind === filter);
  const detailed = shown ?? listed[0]?.proposal;
  const count = waiting.length === 0 ? "" : `<span class="n">${waiting.length}</span>`;
  const empty =
    waiting.length === 0
      ? `<div class="empty-state">${icon("done")}<p class="title">Nada a conferir.</p></div>`
      : '<div class="empty-state"><p><span class="title">Nada deste tipo a conferir.</span> ' +
        `<a href="${reviewAddress(undefined)}">Ver todas</a></p></div>`;
  const list =
    listed.length === 0
      ? empty
      : `<ol>${listed.map(({ proposal, question }) => row(proposal, question, filter, detailed)).join("")}</ol>`;
  const body =
    detailed === undefined
      ? `<div class="sheet panel">${empty}</div>`
      : `<div class="queue">${detail(records, appearances, detailed, review, keys)}` +
        `<nav class="q-list" aria-label="Decisões que esperam">${list}</nav></div>`;
  return {
    title: "A conferir",
    screen: "review",
    content:
      `<h1 class="review-title">A conferir${count}</h1>${chips(waiting, filter)}` +
      `${doneLine(records, appearances, review)}${body}`,
  };
}

/** The chips of the kinds, each with how many wait: Tudo, then each kind that has any; none when nothing waits. */
function chips(
  waiting: readonly { readonly question: { readonly kind: WaitingKind } }[],
  filter?: WaitingKind,
): string {
  if (waiting.length === 0) {
    return "";
  }
  const chip = (kind: WaitingKind | undefined, label: string, count: number) =>
    `<a href="${reviewAddress(kind)}"${kind === filter ? ' aria-current="true"' : ""}>${label}` +
    `<span class="n">${count}</span></a>`;
  const kinds = waitingKinds.flatMap((kind) => {
    const count = waiting.filter(({ question }) => question.kind === kind).length;
    return count === 0 ? [] : [chip(kind, chipLabels[kind], count)];
  });
  return (
    `<div class="chips" role="group" aria-label="Filtrar decisões">${chip(undefined, "Tudo", waiting.length)}` +
    `${kinds.join("")}</div>`
  );
}

/** The muted tag of a proposal left for later. */
const later = '<span class="tag">deixada para depois</span>';

/**
 * A proposal in the list: a link to itself, keeping the filter, marked when it is the one in the detail, and tagged
 * when it was left for later.
 */
function row(proposal: Proposal, question: Question, filter: WaitingKind | undefined, detailed: Proposal | undefined) {
  const current = proposal.id === detailed?.id ? ' aria-current="true"' : "";
  return (
    `<li><a class="q-item" href="${escapeHtml(reviewAddress(filter, proposal.id))}"${current}>` +
    `<span class="kind-ic">${icon(kindIcons[question.kind])}</span><span class="q-text">` +
    `<span class="qq">${questionWords(question)}</span><span class="qm">${mutedWords(question)}</span>` +
    `${proposal.state === "pending" ? later : ""}</span></a></li>`
  );
}

/**
 * The detail of `proposal`: first the alert, when a decision on it was refused; its question as the heading, then,
 * while it waits, its tag when it was left for later, why it is asked, what confirming would record, the evidence and
 * the bar that answers it; once decided, only how and, when its last decision says it in a form a page can write,
 * when, in São Paulo.
 */
function detail(
  records: Records,
  appearances: Parameters<typeof questionOf>[2],
  proposal: Proposal,
  review: Review,
  keys: FormKeys,
): string {
  const question = questionOf(proposal, records.people, appearances);
  const decision = decisionOf(proposal);
  const at = decision?.at === undefined ? undefined : writtenAtUtc(decision.at);
  const rest =
    decision === undefined
      ? `${proposal.state === "pending" ? `<p class="later">${later}</p>` : ""}` +
        `${detailWords(question, documentsOf(records))}${bar(proposal, question, review.filter, keys)}`
      : `<p class="decided-line">Já decidida: ${decidedWords[decision.state]}` +
        `${at === undefined ? "" : ` em ${formatInstant(at)}`}</p>`;
  const alert = review.alert === undefined ? "" : `<p class="alert" role="alert">${review.alert}</p>`;
  return (
    `<section class="q-detail" aria-labelledby="pergunta">${alert}<h2 class="question" id="pergunta">` +
    `${questionWords(question)}</h2>${rest}</section>`
  );
}

/** What the quiet answer says, the same for every question. */
const deferWords = "Decidir depois";

/**
 * The bar at the foot of the detail of a proposal that waits: a form sent to the proposal's own address, keeping the
 * filter, with the version shown, the id of the decision and the secret of this run, and a button for each answer the
 * chart allows in the proposal's state, the primary first; or, for a proposal this screen cannot decide, a line that
 * says so.
 */
function bar(proposal: Proposal, question: Question, filter: WaitingKind | undefined, keys: FormKeys): string {
  const answers = answerWords(question);
  if (answers === undefined) {
    return '<p class="q-actions none">Esta proposta ainda não pode ser decidida por aqui.</p>';
  }
  const labels = { confirm: answers.confirm, reject: answers.reject, defer: deferWords };
  const kinds = { confirm: "btn primary", reject: "btn", defer: "btn quiet" };
  const buttons = formActions
    .filter(([, action]) => proposalChart[proposal.state][action] !== undefined)
    .map(([name, action]) => `<button class="${kinds[action]}" name="acao" value="${name}">${labels[action]}</button>`);
  const hidden = (name: string, value: string) => `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
  return (
    `<form class="q-actions" method="post" action="${escapeHtml(reviewAddress(filter, proposal.id))}">` +
    `${hidden("versao", String(proposal.version))}${hidden("pedido", keys.decisionId)}${hidden("chave", keys.secret)}` +
    `${buttons.join("")}</form>`
  );
}

/**
 * The line that says what was just decided, when the address names a proposal whose last decision a button of this
 * screen records: the owner's confirming, rejecting or leaving for later a proposal this screen can decide. It says the
 * button's words, worked out from the records and never from the address, then the question, as a link to the
 * proposal, keeping the filter.
 */
function doneLine(records: Records, appearances: Parameters<typeof questionOf>[2], review: Review): string {
  const proposal = records.proposals.find(({ id }) => id === review.done);
  const last = proposal?.decisions.at(-1);
  if (proposal === undefined || last === undefined || last.author !== "owner" || last.action === "correct") {
    return "";
  }
  const question = questionOf(proposal, records.people, appearances);
  const answers = answerWords(question);
  if (answers === undefined) {
    return "";
  }
  const said = last.action === "defer" ? "Deixada para depois." : `Decidido: ${sentence(answers[last.action])}`;
  return (
    `<p class="done-line" role="status">${icon("done")}<span>${said}</span> ` +
    `<a href="${escapeHtml(reviewAddress(review.filter, proposal.id))}">${questionWords(question)}</a></p>`
  );
}

/** `words` ended with a full stop, unless they end with one already, as a name such as `Marina L.` does. */
function sentence(words: string): string {
  return words.endsWith(".") ? words : `${words}.`;
}
