import type { AgreementTold } from "../core/agreement-asks.ts";
import type { Appearance } from "../core/appearances.ts";
import { appearancesOf } from "../core/appearances.ts";
import { exactMatches } from "../core/exact.ts";
import { itemChanges, knownJobs } from "../core/item-corrections.ts";
import type { PaymentTold } from "../core/notice-asks.ts";
import type { Pair } from "../core/pairs.ts";
import {
  type Action,
  correctionRefusal,
  type Proposal,
  type ProposalRefusal,
  proposalChart,
  undoRefusal,
} from "../core/proposals.ts";
import type { ReimbursementAsk } from "../core/reimbursement-asks.ts";
import { type Decision, decisionOf, type Question, questionOf, waitingQuestions } from "../core/review.ts";
import { type WaitingKind, waitingKinds } from "../core/waiting.ts";
import { isRenaming, thisIsMe } from "../core/who-is-who.ts";
import type { Records } from "../store/rows.ts";
import type { Agreeing } from "./agreement-fields.ts";
import { agreementToldDetail, agreementToldLine, agreementToldQuestionOf } from "./agreement-told-pane.ts";
import { agreementsToldOf, agreementToldCode } from "./agreements-told.ts";
import { itemAskedLine } from "./asked-lines.ts";
import type { Correcting } from "./correction-fields.ts";
import { correctionInside, correctionLines } from "./correction-form.ts";
import { documentPath, nearPlace } from "./document-bank.ts";
import { documentsOf } from "./documents.ts";
import { exactBanner } from "./exact-page.ts";
import { type FormKeys, hiddenField, requestFields } from "./form-fields.ts";
import { formatInstant, writtenAtUtc } from "./format.ts";
import { icon } from "./markup.ts";
import { toldDetail, toldLineOf, toldQuestionOf } from "./notice-pane.ts";
import { toldCode, toldOf } from "./notices.ts";
import { jobPath, seeInJobWords } from "./pages.ts";
import { pairDetail } from "./pair-pane.ts";
import { pairCode, pairsOf } from "./pairs.ts";
import { askedLine, askedQuestion, reimbursementDetail } from "./reimbursement-pane.ts";
import { reimbursementCode, reimbursementsOf } from "./reimbursements.ts";
import {
  agreementAddress,
  pairAddress,
  proposalCode,
  proposalCoded,
  type ReviewFilter,
  reimbursementAddress,
  reviewAddress,
  toldAddress,
} from "./review-query.ts";
import {
  type Answers,
  agreementRecordedWords,
  answerWords,
  cashWords,
  detailWords,
  itemsWords,
  kindIcons,
  mutedWords,
  notAgreedWords,
  ownAsked,
  ownedList,
  ownedQuestion,
  ownedRecordedWords,
  paidWords,
  paymentLine,
  paymentQuestion,
  questionWords,
  reimbursementRecordedWords,
  renamedWords,
  settlementRecordedWords,
  toldList,
  toldRecordedWords,
  toldStale,
} from "./review-questions.ts";
import type { Page } from "./shell.ts";

// A conferir, the queue of what waits for the owner's decision, in Portuguese: every proposal that waits, as a question,
// and one of them in the detail, with why it is asked, what confirming would record and the evidence, and under them a
// form whose buttons answer it, for the proposals this screen can decide; and, apart, what was decided, each with the
// button that undoes it when it can be. Every address it writes keeps the filter.

/** Each kind of decision as its chip names it. */
const chipLabels: Readonly<Record<WaitingKind, string>> = {
  items: "Itens de recibos",
  payments: "Pagamentos",
  asks: "Pedidos",
  people: "Quem é quem",
  relinks: "Pagamentos a religar",
  others: "Outras",
};

/** How a decided proposal was decided, in a word. */
const decidedWords = { confirmed: "confirmada", corrected: "corrigida", rejected: "recusada" } as const;

/** The actions the buttons of the bar take, each as its form sends it in `acao`, in the order they are drawn. */
export const formActions = [
  ["confirmar", "confirm"],
  ["recusar", "reject"],
  ["depois", "defer"],
] as const satisfies readonly (readonly [string, Action])[];

/** The action of the button that undoes the last decision on a proposal, as its form sends it in `acao`. */
export const undoAction = ["desfazer", "undo"] as const satisfies readonly [string, Action];

/** The action of the button that confirms a receipt's item with corrections, as its form sends it in `acao`. */
export const correctAction = ["corrigir", "correct"] as const satisfies readonly [string, Action];

/**
 * The action of the button that answers a question of a new person with "this is me", as its form sends it in `acao`:
 * a correction (`thisIsMe`) that gives the business's own record what the question would give the person.
 */
export const mineAction = ["sou-eu", "mine"] as const;

/** An action a button of this screen takes. */
export type FormAction =
  | (typeof formActions)[number][1]
  | (typeof undoAction)[1]
  | (typeof correctAction)[1]
  | (typeof mineAction)[1];

/**
 * What a page of A conferir shows of `records`: what it lists, a kind of decision that waits, every kind that waits, or
 * what was decided; the proposal, the pair, the reimbursement asked, the payment told or the agreement told in the
 * detail, when one is asked for, else the first of the list, an agreement told with what was chosen and typed in its
 * form when it could not be taken; the code
 * of the proposal the address says was just decided, if any; a line that tells why a decision on what is shown, or an
 * answer that cannot be taken any more, was refused, if one was; and, when a correction of the proposal shown could not
 * be taken, what was typed in its form and which of its fields cannot be taken.
 */
export type Review = {
  readonly filter: ReviewFilter | undefined;
  readonly shown: Proposal | undefined;
  readonly pair: Pair | undefined;
  readonly reimbursement: ReimbursementAsk | undefined;
  readonly told: PaymentTold | undefined;
  readonly agreement: { readonly told: AgreementTold; readonly agreeing: Agreeing | undefined } | undefined;
  readonly done: string | undefined;
  readonly alert: string | undefined;
  readonly correcting: Correcting | undefined;
};

/**
 * What the list holds: a proposal, with what it asks and the muted line under it; a pair (`pairs`); a reimbursement
 * asked in the chat (`reimbursementsOf`); a payment told in the chat (`toldOf`); or an agreement told in the chat
 * (`agreementsToldOf`).
 */
type Listed =
  | { readonly of: "proposal"; readonly proposal: Proposal; readonly question: Question; readonly muted: string }
  | { readonly of: "pair"; readonly pair: Pair }
  | { readonly of: "reimbursement"; readonly asked: ReimbursementAsk }
  | { readonly of: "told"; readonly told: PaymentTold }
  | { readonly of: "agreement"; readonly told: AgreementTold };

/**
 * What the detail shows: a proposal, a pair, a reimbursement asked, a payment told or an agreement told; what the list
 * holds is one.
 */
type Detailed = Exclude<Listed, { readonly of: "proposal" }> | { readonly of: "proposal"; readonly proposal: Proposal };

/**
 * A conferir for `records`, listing the proposals that wait of the kind asked for, or of every kind, in the order they
 * are kept, the pairs (`pairsOf`) among the payments and what the chat asks (`chatAsks`) among what the chat asks: for
 * every kind after the proposals, the pairs then what the chat asks, for their kind before them; or, asked for what was
 * decided, the proposals decided, the most recently decided first. With nothing waiting
 * and nothing shown, the quiet state in place of the two panes; with nothing of the kind asked, a line that links to
 * every kind. Above them, when the proposal just decided was decided by a button of this screen, what was decided,
 * worked out from its records; and the alert, when nothing is asked for in the detail.
 */
export function reviewPage(records: Records, review: Review, keys: FormKeys): Page {
  const { filter } = review;
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  const waiting = waitingQuestions(records.proposals, records.people, appearances);
  const matches = exactMatches(records);
  const paired = pairsOf(records).map((pair): Listed => ({ of: "pair", pair }));
  const asking = chatAsks(records);
  const decided = decidedList(records, appearances);
  const asked = waiting
    .filter(({ question }) => filter === undefined || question.kind === filter)
    .map(
      ({ proposal, question }): Listed => ({
        of: "proposal",
        proposal,
        question,
        muted: mutedWords(question, records),
      }),
    );
  const listed = listedOf(filter, asked, paired, asking, decided);
  const detailed = detailedOf(review, listed[0]);
  const count = waiting.length + paired.length + asking.length + matches.length;
  const exact =
    matches.length > 0 && (filter === undefined || filter === "payments") ? exactBanner(records, matches, keys) : "";
  const empty =
    count === 0
      ? `<div class="empty-state">${icon("done")}<p class="title">Nada a conferir.</p></div>`
      : '<div class="empty-state"><p><span class="title">Nada deste tipo a conferir.</span> ' +
        `<a href="${reviewAddress(undefined)}">Ver todas</a></p></div>`;
  const list =
    listed.length === 0 ? empty : `<ol>${listed.map((each) => row(records, each, filter, detailed)).join("")}</ol>`;
  const label = filter === "decided" ? "Decisões tomadas" : "Decisões que esperam";
  const alert =
    review.alert === undefined || askedFor(review) ? "" : `<p class="alert" role="alert">${review.alert}</p>`;
  const body =
    detailed === undefined
      ? `<div class="sheet panel">${empty}</div>`
      : `<div class="queue">${detailOf(records, appearances, detailed, review, keys)}` +
        `<nav class="q-list" aria-label="${label}">${list}</nav></div>`;
  const kinds = [
    ...waiting.map(({ question }) => question.kind),
    ...matches.map(() => "payments" as const),
    ...paired.map(() => "payments" as const),
    ...asking.map(() => "asks" as const),
  ];
  return {
    title: "A conferir",
    screen: "review",
    content:
      `<h1 class="review-title">A conferir${count === 0 ? "" : `<span class="n">${count}</span>`}</h1>` +
      `${chips(kinds, decided.length, filter)}${doneLine(records, appearances, review, keys)}${alert}${exact}${exact && detailed === undefined ? "" : body}`,
  };
}

/**
 * What the chat asks of `records`, as the list holds it: the reimbursements asked (`reimbursementsOf`), the payments
 * told (`toldOf`) and the agreements told (`agreementsToldOf`), each in their order, merged by the day that says them,
 * the newest first, of the same day a reimbursement asked before a payment told, and a payment told before an agreement
 * told.
 */
function chatAsks(records: Records): readonly Listed[] {
  const asked = reimbursementsOf(records).map((each) => ({
    day: each.day,
    listed: { of: "reimbursement", asked: each } as const,
  }));
  const told = toldOf(records).map((each) => ({ day: each.day, listed: { of: "told", told: each } as const }));
  const agreed = agreementsToldOf(records).map((each) => ({
    day: each.day,
    listed: { of: "agreement", told: each } as const,
  }));
  return [...asked, ...told, ...agreed]
    .toSorted((left, right) => right.day.localeCompare(left.day))
    .map(({ listed }): Listed => listed);
}

/**
 * What the list holds for `filter`: what was decided; for the payments, the pairs and then the proposals that wait;
 * for what the chat asks, what the chat asks (`chatAsks`) and then the proposals that wait; for every kind, the
 * proposals, the pairs and then what the chat asks; for any other kind, its proposals.
 */
function listedOf(
  filter: ReviewFilter | undefined,
  asked: readonly Listed[],
  paired: readonly Listed[],
  asking: readonly Listed[],
  decided: readonly Listed[],
): readonly Listed[] {
  switch (filter) {
    case "decided":
      return decided;
    case "payments":
      return [...paired, ...asked];
    case "asks":
      return [...asking, ...asked];
    case undefined:
      return [...asked, ...paired, ...asking];
    default:
      return asked;
  }
}

/**
 * Whether `review` asks for something in the detail, a proposal, a pair, a reimbursement asked, a payment told or an
 * agreement told.
 */
function askedFor(review: Review): boolean {
  return (
    review.shown !== undefined ||
    review.pair !== undefined ||
    review.reimbursement !== undefined ||
    review.told !== undefined ||
    review.agreement !== undefined
  );
}

/**
 * What the detail shows: the pair asked for, else the reimbursement asked for, else the payment told asked for, else
 * the agreement told asked for, else the proposal asked for, else `first`, the first of the list.
 */
function detailedOf(review: Review, first: Listed | undefined): Detailed | undefined {
  const { shown, pair, reimbursement, told, agreement } = review;
  if (pair !== undefined) {
    return { of: "pair", pair };
  }
  if (reimbursement !== undefined) {
    return { of: "reimbursement", asked: reimbursement };
  }
  if (told !== undefined) {
    return { of: "told", told };
  }
  if (agreement !== undefined) {
    return { of: "agreement", told: agreement.told };
  }
  return shown === undefined ? first : { of: "proposal", proposal: shown };
}

/**
 * The detail of what the list holds: of a pair, its pane (`pairDetail`); of a reimbursement asked, its pane
 * (`reimbursementDetail`); of a payment told, its pane (`toldDetail`); of an agreement told, its pane
 * (`agreementToldDetail`), its form holding what `review` says was chosen and typed when it is the one asked for; of a
 * proposal, its detail. The alert of `review` is said in it only when the detail is what was asked for.
 */
function detailOf(
  records: Records,
  appearances: readonly Appearance[],
  detailed: Detailed,
  review: Review,
  keys: FormKeys,
): string {
  const asked = askedFor(review);
  if (detailed.of === "pair") {
    return pairDetail(detailed.pair, keys, asked ? review.alert : undefined);
  }
  if (detailed.of === "reimbursement") {
    return reimbursementDetail(records, detailed.asked, keys, asked ? review.alert : undefined);
  }
  if (detailed.of === "told") {
    return toldDetail(records, detailed.told, keys, asked ? review.alert : undefined);
  }
  if (detailed.of === "agreement") {
    return agreementToldDetail(
      records,
      detailed.told,
      keys,
      asked ? review.alert : undefined,
      review.agreement?.agreeing,
    );
  }
  return detail(records, appearances, detailed.proposal, { ...review, alert: asked ? review.alert : undefined }, keys);
}

/**
 * The proposals decided, confirmed, corrected or rejected, each with what it asks and how it was decided: the most
 * recently decided first, by the instant of its last decision; those of the same instant in the order kept, and after
 * them all those whose instant a page cannot write.
 */
function decidedList(records: Records, appearances: readonly Appearance[]): readonly Listed[] {
  const decided = records.proposals.flatMap((proposal) => {
    const decision = decisionOf(proposal);
    return decision === undefined ? [] : [{ proposal, decision, instant: instantOf(decision) ?? "" }];
  });
  return decided
    .toSorted((left, right) => right.instant.localeCompare(left.instant))
    .map(({ proposal, decision }) => ({
      of: "proposal",
      proposal,
      question: questionOf(proposal, records.people, appearances),
      muted: howDecided(decision),
    }));
}

/** The instant of a decision, written at UTC, when its last decision says it in a form a page can write. */
function instantOf(decision: Decision): string | undefined {
  return decision.at === undefined ? undefined : writtenAtUtc(decision.at);
}

/** How a proposal was decided and, when its last decision says it in a form a page can write, when, in São Paulo. */
function howDecided(decision: Decision): string {
  const at = instantOf(decision);
  return `${decidedWords[decision.state]}${at === undefined ? "" : ` em ${formatInstant(at)}`}`;
}

/**
 * The chips of what the page lists, each with its count, `kinds` being the kind of each decision that waits: Tudo, then
 * each kind that has any waiting, then Decididas when any proposal was decided; none when nothing waits and nothing
 * was decided.
 */
function chips(kinds: readonly WaitingKind[], decided: number, filter: ReviewFilter | undefined): string {
  if (kinds.length === 0 && decided === 0) {
    return "";
  }
  const chip = (kind: ReviewFilter | undefined, label: string, count: number) =>
    `<a href="${reviewAddress(kind)}"${kind === filter ? ' aria-current="true"' : ""}>${label}` +
    `<span class="n">${count}</span></a>`;
  const shown = waitingKinds.flatMap((kind) => {
    const count = kinds.filter((each) => each === kind).length;
    return count === 0 ? [] : [chip(kind, chipLabels[kind], count)];
  });
  return (
    `<div class="chips" role="group" aria-label="Filtrar decisões">${chip(undefined, "Tudo", kinds.length)}` +
    `${shown.join("")}${decided === 0 ? "" : chip("decided", "Decididas", decided)}</div>`
  );
}

/** The muted tag of a proposal left for later. */
const later = '<span class="tag">deixada para depois</span>';

/**
 * What `proposal` asks, as its row, its heading and the line of what was just decided say it: once its records were
 * said to be the business's own, by `Sou eu` or by the owner's own claim confirmed, that they are (`ownedRecordedWords`);
 * once confirmed, for a payment of a document what it recorded (`paidWords`), as `records` keep its movement, for a
 * rename by hand what it changed (`renamedWords`), for an agreement by hand what it recorded (`agreementRecordedWords`),
 * for a payment said of an agreement what it put towards it (`settlementRecordedWords`), for a reimbursement asked
 * what it recorded (`reimbursementRecordedWords`), for a payment told what it put the payment towards
 * (`toldRecordedWords`) and for an amount agreed in the chat what it recorded (`agreementRecordedWords`); once
 * rejected, for an amount agreed in the chat, that it is no agreement (`notAgreedWords`); else its question.
 */
function headingOf(records: Records, proposal: Proposal, question: Question): string {
  if (ownedQuestion(question, proposal.state === "confirmed")) {
    return ownedRecordedWords(question);
  }
  if (proposal.state === "rejected" && question.as === "settled-amount") {
    return notAgreedWords(question);
  }
  if (proposal.state !== "confirmed") {
    return questionWords(question, records);
  }
  switch (question.as) {
    case "cash":
      return cashWords(question);
    case "payment":
      return paidWords(question, records.bank);
    case "rename":
      return renamedWords(question);
    case "agreement":
    case "settled-amount":
      return agreementRecordedWords(question);
    case "settlement":
      return settlementRecordedWords(question, records);
    case "reimbursement":
      return reimbursementRecordedWords(question);
    case "told":
      return toldRecordedWords(question, records);
    default:
      return questionWords(question, records);
  }
}

/**
 * What the list holds, as its row: a link to itself, keeping the filter, with the icon of its kind, its question and
 * its muted line, marked when it is what the detail shows; a proposal tagged when it was left for later.
 */
function row(records: Records, listed: Listed, filter: ReviewFilter | undefined, detailed: Detailed | undefined) {
  const current = sameListed(listed, detailed) ? ' aria-current="true"' : "";
  const [address, kind, heading, muted, tag] = rowParts(records, listed, filter);
  return (
    `<li><a class="q-item" href="${address}"${current}><span class="kind-ic">${icon(kindIcons[kind])}</span>` +
    `<span class="q-text"><span class="qq">${heading}</span><span class="qm">${muted}</span>${tag}</span></a></li>`
  );
}

/** What the row of `listed` shows: its address, keeping `filter`, its kind, its question, its muted line and its tag. */
function rowParts(
  records: Records,
  listed: Listed,
  filter: ReviewFilter | undefined,
): readonly [string, WaitingKind, string, string, string] {
  switch (listed.of) {
    case "pair": {
      const { pair } = listed;
      const { movement, day } = pair.candidate.row;
      return [
        pairAddress(filter, pairCode(pair)),
        "payments",
        paymentQuestion(pair.record),
        paymentLine(pair.side.person.name, movement.amount, day),
        "",
      ];
    }
    case "reimbursement": {
      const { asked } = listed;
      return [
        reimbursementAddress(filter, reimbursementCode(asked)),
        "asks",
        askedQuestion(asked),
        askedLine(asked),
        "",
      ];
    }
    case "told": {
      const { told } = listed;
      return [toldAddress(filter, toldCode(told)), "asks", toldQuestionOf(told), toldLineOf(told), ""];
    }
    case "agreement": {
      const { told } = listed;
      return [
        agreementAddress(filter, agreementToldCode(told)),
        "asks",
        agreementToldQuestionOf(told),
        agreementToldLine(told),
        "",
      ];
    }
    case "proposal":
      return [
        reviewAddress(filter, proposalCode(listed.proposal)),
        listed.question.kind,
        headingOf(records, listed.proposal, listed.question),
        listed.muted,
        listed.proposal.state === "pending" ? later : "",
      ];
  }
}

/**
 * Whether `listed` is what `detailed` is: the same proposal, by its id, the same pair, by its code, the same
 * reimbursement asked, by its code, the same payment told, by its code, or the same agreement told, by its code.
 */
function sameListed(listed: Listed, detailed: Detailed | undefined): boolean {
  switch (listed.of) {
    case "pair":
      return detailed?.of === "pair" && pairCode(detailed.pair) === pairCode(listed.pair);
    case "reimbursement":
      return detailed?.of === "reimbursement" && reimbursementCode(detailed.asked) === reimbursementCode(listed.asked);
    case "told":
      return detailed?.of === "told" && toldCode(detailed.told) === toldCode(listed.told);
    case "agreement":
      return detailed?.of === "agreement" && agreementToldCode(detailed.told) === agreementToldCode(listed.told);
    case "proposal":
      return detailed?.of === "proposal" && detailed.proposal.id === listed.proposal.id;
  }
}

/**
 * The detail of `proposal`: first the alert, when a decision on it was refused; its question as the heading, then,
 * while it waits, its tag when it was left for later, for a receipt's item what the chat asked of its document
 * (`itemAskedLine`), why it is asked, what confirming would record, the evidence, for
 * a receipt's item the form that corrects it, and the bar that answers it; once decided, how and, when its last
 * decision says it in a form a page can write, when, in São Paulo, what a correction changed, for a payment told what
 * it puts the payment towards (`toldList`), then the form that undoes it or why it cannot be undone.
 */
function detail(
  records: Records,
  appearances: readonly Appearance[],
  proposal: Proposal,
  review: Review,
  keys: FormKeys,
): string {
  const question = questionOf(proposal, records.people, appearances);
  const decision = decisionOf(proposal);
  const rest =
    decision === undefined
      ? `${proposal.state === "pending" ? `<p class="later">${later}</p>` : ""}` +
        `${question.as === "item" ? itemAskedLine(records, question.file) : ""}` +
        `${detailWords(question, documentsOf(records), records)}` +
        `${correction(records, proposal, question, review, keys)}${bar(records, proposal, question, review.filter, keys)}`
      : `<p class="decided-line">Já decidida: ${howDecided(decision)}</p>${correctionLines(itemChanges(proposal), records.profile.work)}` +
        `${ownedQuestion(question, proposal.state === "confirmed") ? ownedList(question) : ""}` +
        `${question.as === "told" ? toldList(question, records.ledger) : ""}` +
        `${seenInJob(records, proposal, question, (link) => `<p class="to-job-line">${link}</p>`)}` +
        `${seenInDocument(question)}${undoPart(records, proposal, question, review.filter, keys)}`;
  const alert = review.alert === undefined ? "" : `<p class="alert" role="alert">${review.alert}</p>`;
  return (
    `<section class="q-detail" aria-labelledby="pergunta">${alert}<h2 class="question" id="pergunta">` +
    `${headingOf(records, proposal, question)}</h2>${rest}</section>`
  );
}

/** The answers of a question that can only be dismissed. */
const dismissOnly: Answers = { confirm: undefined, reject: "Dispensar" };

/** What the quiet answer says, the same for every question. */
const deferWords = "Decidir depois";

/**
 * Why the last decision on a proposal cannot be undone, in plain words: from elsewhere only; a rename by hand in force
 * since names the person, the person was renamed again since, or an agreement is with the person, each undone first;
 * or something rests on it.
 */
const cannotUndo = {
  elsewhere: "Não dá para desfazer por aqui.",
  renamedSince: "Não dá para desfazer: o nome desta pessoa foi mudado depois. Desfaça primeiro a mudança de nome.",
  renamedAgain: "Não dá para desfazer: o nome foi mudado de novo depois. Desfaça primeiro a mudança mais recente.",
  agreedSince: "Não dá para desfazer: há um combinado com esta pessoa. Desfaça primeiro o combinado.",
  settledSince:
    "Não dá para desfazer: há um pagamento ligado a este combinado. Desfaça primeiro a ligação do pagamento.",
  paymentSettled:
    "Não dá para desfazer: este pagamento está ligado a um combinado. Desfaça primeiro a ligação do pagamento.",
  restedOn: "Não dá para desfazer: outro registro já depende deste.",
} as const;

/**
 * Why the engine refuses to undo a decided proposal's last decision, as the page says it: that a change it took back
 * has no reverse, so it cannot be undone from here; that a rename by hand (`renamingId`) in force names the person it
 * would take out, or that the person it would rename back was renamed again since, or that the ledger holds an obligation,
 * an agreement, of which the person it would take out is a party, or an allocation, a payment said of an agreement,
 * that names the obligation or the payment it would take out, each to be undone first; or, for any
 * other reason, such as a record that rests on what it would take out or that changed since, that another record
 * depends on it.
 */
export function undoRefusalWords(refusal: ProposalRefusal): string {
  if (refusal.reason === "no-reverse") {
    return cannotUndo.elsewhere;
  }
  const why = refusal.reason === "reverse-refused" ? refusal.refusal : undefined;
  if (why?.reason === "person-referred-to" && isRenaming(why.proposal)) {
    return cannotUndo.renamedSince;
  }
  if (why?.reason === "person-rested-on" && why.record === "obligation") {
    return cannotUndo.agreedSince;
  }
  if (why?.reason === "in-settlement") {
    return "Este registro faz parte de um fechamento já confirmado.";
  }
  if (why?.reason === "obligation-rested-on") {
    return cannotUndo.settledSince;
  }
  if (why?.reason === "payment-rested-on" && why.record === "allocation") {
    return cannotUndo.paymentSettled;
  }
  return why?.reason === "name-changed" ? cannotUndo.renamedAgain : cannotUndo.restedOn;
}

/**
 * Why the last decision on `proposal` cannot be undone from this screen now, in plain words: a proposal this screen
 * cannot decide is undone from elsewhere only, and any other is as the engine says; nothing when it can be.
 */
function whyNotUndone(records: Records, proposal: Proposal, question: Question): string | undefined {
  if (answerWords(question) === undefined) {
    return cannotUndo.elsewhere;
  }
  const refusal = undoRefusal(records, proposal.id);
  return refusal === undefined ? undefined : undoRefusalWords(refusal);
}

/** Under a decided proposal: the form that undoes its last decision, or one muted line that says why it cannot. */
function undoPart(
  records: Records,
  proposal: Proposal,
  question: Question,
  filter: ReviewFilter | undefined,
  keys: FormKeys,
): string {
  const why = whyNotUndone(records, proposal, question);
  return why === undefined ? undoForm(proposal, filter, keys) : `<p class="undo-none">${why}</p>`;
}

/** The hidden fields of a form of `proposal`: the version shown, then those of every form (`requestFields`). */
function hiddenFields(proposal: Proposal, keys: FormKeys): string {
  return `${hiddenField("versao", String(proposal.version))}${requestFields(keys)}`;
}

/** A form sent to the proposal's own address, keeping the filter, with its hidden fields and then `buttons`. */
function form(
  className: string,
  proposal: Proposal,
  filter: ReviewFilter | undefined,
  keys: FormKeys,
  buttons: string,
) {
  return (
    `<form class="${className}" method="post" action="${reviewAddress(filter, proposalCode(proposal))}">` +
    `${hiddenFields(proposal, keys)}${buttons}</form>`
  );
}

/** The form whose one button, Desfazer, undoes the last decision on `proposal`. */
export function undoForm(proposal: Proposal, filter: ReviewFilter | undefined, keys: FormKeys): string {
  return form(
    "undo",
    proposal,
    filter,
    keys,
    `<button class="btn" name="acao" value="${undoAction[0]}">Desfazer</button>`,
  );
}

/**
 * Above the bar of a receipt's item, a disclosure, closed unless a correction of it could not be taken, that holds the
 * form that confirms it with corrections: sent to the proposal's own address, keeping the filter, with the hidden fields
 * of the bar, its fields filled with what the proposal says or, after a correction that could not be taken, with what
 * was typed, the job's offering the jobs known (`knownJobs`). Nothing for any other question.
 */
function correction(records: Records, proposal: Proposal, question: Question, review: Review, keys: FormKeys): string {
  if (question.as !== "item") {
    return "";
  }
  const { correcting } = review;
  const known = knownJobs(records.ledger, records.proposals);
  const inside = correctionInside(question.item, correcting, known, records.profile.work);
  return (
    `<details class="disclosure correct"${correcting === undefined ? "" : " open"}><summary>${icon("right")}Corrigir ` +
    `antes de confirmar</summary>${form("disclosed correct-form", proposal, review.filter, keys, inside)}</details>`
  );
}

/**
 * The bar at the foot of the detail of a proposal that waits: a form sent to the proposal's own address, keeping the
 * filter, with the version shown, the id of the decision and the secret of this run, and a button for each answer the
 * chart allows in the proposal's state, the primary first, then, for a question that would record a new person,
 * `Sou eu`, secondary, when the engine would take that correction on `records` now (`mineOffered`), before leaving it
 * for later; a payment told that the ledger would no longer take again (`toldStale`) offers only to dismiss it; or, for
 * a proposal this screen cannot decide, a line that says so.
 */
function bar(
  records: Records,
  proposal: Proposal,
  question: Question,
  filter: ReviewFilter | undefined,
  keys: FormKeys,
): string {
  const answers = toldStale(question, records.ledger) ? dismissOnly : answerWords(question);
  if (answers === undefined) {
    return '<p class="q-actions none">Esta proposta ainda não pode ser decidida por aqui.</p>';
  }
  const mine = mineOffered(records, proposal) ? "Sou eu" : undefined;
  const labels = { confirm: answers.confirm, reject: answers.reject, mine, defer: deferWords };
  const kinds = { confirm: "btn primary", reject: "btn", mine: "btn", defer: "btn quiet" };
  const [confirm, reject, defer] = formActions;
  const buttons = [confirm, reject, mineAction, defer]
    .filter(([, action]) => allowed(proposal, action) && labels[action] !== undefined)
    .map(([name, action]) => `<button class="${kinds[action]}" name="acao" value="${name}">${labels[action]}</button>`);
  return form("q-actions", proposal, filter, keys, buttons.join(""));
}

/** Whether the chart allows, in the proposal's state, the action a button of the bar takes, `Sou eu` a correction. */
function allowed(proposal: Proposal, action: Exclude<FormAction, "undo" | "correct">): boolean {
  return proposalChart[proposal.state][action === "mine" ? "correct" : action] !== undefined;
}

/**
 * Whether `Sou eu` answers `proposal`: it is a question that would record a new person (`thisIsMe`), and the engine
 * would take, on `records` now, the correction that gives the business's own record what it holds in its place
 * (`correctionRefusal`): not when the record holds every identifier already, nor when the people refuse it, as when
 * another person holds one of them since, or, with no record yet, the name cannot be a person's.
 */
function mineOffered(records: Records, proposal: Proposal): boolean {
  const asking = thisIsMe(proposal, records.people);
  return asking !== undefined && correctionRefusal(records, proposal.id, asking.changes) === undefined;
}

/**
 * The line that says what was just decided, when the address names, by its code, a proposal whose last decision a
 * button of this screen records, the owner's on a proposal this screen can decide: for confirming, rejecting, leaving
 * for later, confirming a receipt's item with corrections or answering `Sou eu`, what it was (`doneWords`), worked out
 * from the records and never from the address, then the question, as a link to the proposal, keeping the filter, as its
 * heading says it (`headingOf`) but for a new person, records said to be the business's own and any rejection, which
 * their question itself says, never what was recorded nor that it was refused, for an item recorded the
 * link to its job, and at its end the form that undoes it, when the engine says it can be undone; for an undo, that the
 * question is back in the queue.
 */
function doneLine(records: Records, appearances: readonly Appearance[], review: Review, keys: FormKeys): string {
  const proposal = review.done === undefined ? undefined : proposalCoded(records.proposals, review.done);
  const last = proposal?.decisions.at(-1);
  if (proposal === undefined || last === undefined || last.author !== "owner") {
    return "";
  }
  const question = questionOf(proposal, records.people, appearances);
  const answers = answerWords(question);
  if (answers === undefined) {
    return "";
  }
  if (last.action === "undo") {
    return (
      `<div class="done-line" role="status">${icon("undo")}` +
      "<span>Desfeito. A pergunta voltou para a fila.</span></div>"
    );
  }
  const said = doneWords(last.action, answers, question);
  if (said === undefined) {
    return "";
  }
  const undo = whyNotUndone(records, proposal, question) === undefined ? undoForm(proposal, review.filter, keys) : "";
  const asked =
    question.as === "new-person" || question.as === "mine" || question.as === "identifiers" || last.action === "reject"
      ? questionWords(question, records)
      : headingOf(records, proposal, question);
  return (
    `<div class="done-line" role="status">${icon("done")}<span>${said}</span> ` +
    `<a href="${reviewAddress(review.filter, proposalCode(proposal))}">${asked}</a>` +
    `${seenInJob(records, proposal, question, (link) => ` ${link}`)}${undo}</div>`
  );
}

/** What the line of what was just decided says of the owner's yes and no to a payment of a document. */
const paymentDone = { confirm: "Pagamento registrado.", reject: "Anotado: não é o pagamento." } as const;

/** What the line of what was just decided says of the owner's yes and no to a payment said of an agreement. */
const settlementDone = {
  confirm: "Pagamento ligado ao combinado.",
  reject: "Anotado: não é deste combinado.",
} as const;

/** What the line of what was just decided says of the owner's yes and no to a reimbursement asked in the chat. */
const reimbursementDone = { confirm: "Reembolso registrado.", reject: "Anotado: não é reembolso." } as const;

/** What the line of what was just decided says of the owner's yes and no to an amount agreed in the chat. */
const settledAmountDone = { confirm: "Combinado registrado.", reject: "Anotado: não é um combinado." } as const;

/** What the line of what was just decided says of the owner's no to a payment told in the chat. */
const toldDeclined = "Anotado: não foi isso.";

/** What the line of what was just decided says once records were said to be the business's own. */
const ownedDone = "Anotado: é você.";

/**
 * What the line of what was just decided says of the owner's last decision, other than an undo, on a question this
 * screen can decide: `Deixada para depois.` for leaving it for later; `Confirmada com correções.` for confirming a
 * receipt's item with corrections; `Anotado: é você.` for answering a new person with `Sou eu` and for confirming the
 * owner's own claim that records are the business's (`correctedDone`); for a payment of a document, `Pagamento
 * registrado.` or `Anotado: não é o pagamento.`; for a payment said of an agreement, `Pagamento ligado ao combinado.` or `Anotado: não é deste
 * combinado.`; for a reimbursement asked, `Reembolso registrado.` or `Anotado: não é reembolso.`; for a payment told,
 * `Pagamento ligado a 3 itens.` or `Anotado: não foi isso.`; for an amount agreed in the chat, `Combinado registrado.`
 * or `Anotado: não é um combinado.`; and else `Decidido: ` and the words of the button that decision is, ending in one
 * full stop. Nothing for
 * a decision no button of this screen records: confirming a question that has no confirmation, or correcting any other
 * question.
 */
function doneWords(action: Exclude<Action, "undo">, answers: Answers, question: Question): string | undefined {
  switch (action) {
    case "defer":
      return "Deixada para depois.";
    case "correct":
      return correctedDone(question);
    default: {
      if (action === "confirm" && (question.as === "mine" || ownAsked(question))) {
        return ownedDone;
      }
      const words = answers[action];
      return answeredDone(action, question) ?? (words === undefined ? undefined : `Decidido: ${sentence(words)}`);
    }
  }
}

/**
 * What the line of what was just decided says of the owner's yes or no, `action`, to a question whose answers have
 * words of their own: a payment of a document, a payment said of an agreement, a reimbursement asked, a payment told and
 * an amount agreed in the chat; nothing for any other.
 */
export function answeredDone(action: "confirm" | "reject", question: Question): string | undefined {
  switch (question.as) {
    case "payment":
      return paymentDone[action];
    case "settlement":
      return settlementDone[action];
    case "reimbursement":
      return reimbursementDone[action];
    case "told":
      return action === "confirm" ? `Pagamento ligado a ${itemsWords(question.allocations.length)}.` : toldDeclined;
    case "settled-amount":
      return settledAmountDone[action];
    default:
      return undefined;
  }
}

/**
 * What the line of what was just decided says of a correction by a button of this screen: `Confirmada com correções.`
 * for a receipt's item, `Anotado: é você.` for a new person answered `Sou eu`; nothing for any other.
 */
function correctedDone(question: Question): string | undefined {
  if (question.as === "item") {
    return "Confirmada com correções.";
  }
  return question.as === "new-person" && question.mine ? ownedDone : undefined;
}

/**
 * The link to the page of the job of the item a confirmed or corrected proposal recorded, as `placed` puts it, when the
 * ledger holds that item now, its job as the ledger keeps it, `Ver na obra` as the profile names a piece of work
 * (`seeInJobWords`); nothing for any other proposal.
 */
function seenInJob(records: Records, proposal: Proposal, question: Question, placed: (link: string) => string): string {
  const item =
    (proposal.state === "confirmed" || proposal.state === "corrected") && question.as === "item"
      ? records.ledger.items.find(({ id }) => id === question.item.id)
      : undefined;
  const words = seeInJobWords(records.profile.work);
  return item === undefined ? "" : placed(`<a class="to-job" href="${jobPath(item.job)}">${words}</a>`);
}

/**
 * Under a decided payment of a document, a link to the document's section of the bank, where it shows as paid or
 * not; nothing for any other proposal.
 */
function seenInDocument(question: Question): string {
  return question.as === "payment"
    ? `<p class="to-document-line"><a href="${documentPath(question.document)}#${nearPlace}">Ver o documento</a></p>`
    : "";
}

/** `words` ended with a full stop, unless they end with one already, as a name such as `Marina L.` does. */
function sentence(words: string): string {
  return words.endsWith(".") ? words : `${words}.`;
}
