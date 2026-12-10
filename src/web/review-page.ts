import { appearancesOf } from "../core/appearances.ts";
import type { Proposal } from "../core/proposals.ts";
import { decisionOf, questionOf, waitingQuestions } from "../core/review.ts";
import { type WaitingKind, waitingKinds } from "../core/waiting.ts";
import type { Records } from "../store/rows.ts";
import { documentsOf } from "./documents.ts";
import { formatInstant, writtenAtUtc } from "./format.ts";
import { escapeHtml, icon } from "./markup.ts";
import { reviewAddress } from "./review-query.ts";
import { detailWords, kindIcons, mutedWords, questionWords } from "./review-questions.ts";
import type { Page } from "./shell.ts";

// A conferir, the queue of what waits for the owner's decision, in Portuguese and read only: every proposal that waits,
// as a question, and one of them in the detail, with why it is asked, what confirming would record and the evidence.
// It decides nothing: there is no form and no button. Every address it writes keeps the filter.

/** Each kind of decision as its chip names it. */
const chipLabels: Readonly<Record<WaitingKind, string>> = {
  items: "Itens de recibos",
  people: "Quem é quem",
  relinks: "Pagamentos a religar",
  others: "Outras",
};

/** How a decided proposal was decided, in a word. */
const decidedWords = { confirmed: "confirmada", corrected: "corrigida", rejected: "recusada" } as const;

/**
 * A conferir for `records`, listing the proposals that wait of the kind `filter` names, or of every kind, in the order
 * they are kept: `shown` in the detail, when given, else the first of the list. With nothing waiting and nothing shown,
 * the quiet state in place of the two panes; with nothing of the kind asked, a line that links to every kind.
 */
export function reviewPage(records: Records, filter: WaitingKind | undefined, shown: Proposal | undefined): Page {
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
      : `<div class="queue">${detail(records, appearances, detailed)}` +
        `<nav class="q-list" aria-label="Decisões que esperam">${list}</nav></div>`;
  return {
    title: "A conferir",
    screen: "review",
    content: `<h1 class="review-title">A conferir${count}</h1>${chips(waiting, filter)}${body}`,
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

/** A proposal in the list: a link to itself, keeping the filter, marked when it is the one in the detail. */
function row(
  proposal: Proposal,
  question: Parameters<typeof questionWords>[0],
  filter: WaitingKind | undefined,
  detailed: Proposal | undefined,
): string {
  const current = proposal.id === detailed?.id ? ' aria-current="true"' : "";
  return (
    `<li><a class="q-item" href="${escapeHtml(reviewAddress(filter, proposal.id))}"${current}>` +
    `<span class="kind-ic">${icon(kindIcons[question.kind])}</span><span class="q-text">` +
    `<span class="qq">${questionWords(question)}</span><span class="qm">${mutedWords(question)}</span></span></a></li>`
  );
}

/**
 * The detail of `proposal`: its question as the heading, then, while it waits, why it is asked, what confirming would
 * record and the evidence; once decided, only how and, when its last decision says it in a form a page can write, when,
 * in São Paulo.
 */
function detail(records: Records, appearances: Parameters<typeof questionOf>[2], proposal: Proposal): string {
  const question = questionOf(proposal, records.people, appearances);
  const decision = decisionOf(proposal);
  const at = decision?.at === undefined ? undefined : writtenAtUtc(decision.at);
  const rest =
    decision === undefined
      ? detailWords(question, documentsOf(records))
      : `<p class="decided-line">Já decidida: ${decidedWords[decision.state]}` +
        `${at === undefined ? "" : ` em ${formatInstant(at)}`}</p>`;
  return (
    `<section class="q-detail" aria-labelledby="pergunta"><h2 class="question" id="pergunta">` +
    `${questionWords(question)}</h2>${rest}</section>`
  );
}
