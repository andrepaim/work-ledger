import { agreedParty } from "../core/agreements.ts";
import type { Appearance } from "../core/appearances.ts";
import type { Bank } from "../core/bank.ts";
import { dayIn, jobTimeZone } from "../core/days.ts";
import {
  type DocumentPayment,
  documentPayment,
  movementDay,
  otherSideOf,
  paymentDay,
} from "../core/document-payments.ts";
import { ownerSaid } from "../core/entries.ts";
import type { ReadingRecord } from "../core/kept-readings.ts";
import { type Item, type Ledger, type Obligation, ownSide, type Refusal } from "../core/ledger.ts";
import type { Centavos } from "../core/money.ts";
import { nearMovements } from "../core/near-movements.ts";
import { tellAgainRefusal } from "../core/notices.ts";
import type { Identifier, People } from "../core/people.ts";
import { type Profile, type WorkWord, workSaid } from "../core/profile.ts";
import type { Change } from "../core/proposals.ts";
import type { DocumentKind } from "../core/reading.ts";
import type { Question } from "../core/review.ts";
import type { WaitingKind } from "../core/waiting.ts";
import { documentPath, nearPlace } from "./document-bank.ts";
import { labelOf, readView } from "./document-pages.ts";
import type { KeptDocument } from "./documents.ts";
import { formatDay, formatReais } from "./format.ts";
import { amount, escapeHtml, type Icon, icon } from "./markup.ts";
import { personPath } from "./people-query.ts";

// What each proposal of A conferir says, in the owner's words: its question, the muted line under it in the list, why
// it is asked, what confirming would record and the evidence. Every text from the records, a job, a description, a name
// or what was read, goes through `escapeHtml` and is only ever the content of an element; the only addresses written
// are those of the documents' pages, by the hash of their content. A chat sender's id is never shown.

/** The icon of each kind of decision, in the list. */
export const kindIcons: Readonly<Record<WaitingKind, Icon>> = {
  items: "documents",
  payments: "bank",
  asks: "chat",
  people: "person",
  relinks: "link",
  others: "review",
};

/**
 * Each kind of change, in words, when a proposal has no screen of its own, a job named by what the business calls a
 * piece of work, `work`: `Ligar um pagamento a uma obra`, `a um serviço`.
 */
const changeWordsOf = (work: WorkWord): Readonly<Record<Change["kind"], string>> => ({
  "record-item": `Registrar um item comprado para ${workSaid(work, "a")}`,
  "record-payment": "Registrar um pagamento",
  "record-obligation": "Registrar um valor a pagar ou a receber",
  allocate: "Ligar um pagamento a um valor a pagar ou a receber",
  "assign-job": `Ligar um pagamento a ${workSaid(work, "a")}`,
  withdraw: "Desfazer a ligação de um pagamento",
  refund: "Registrar uma devolução de um pagamento",
  "link-bank-evidence": "Ligar um pagamento a um movimento do banco",
  "relink-bank-evidence": "Religar um pagamento a outro movimento do banco",
  "record-person": "Registrar uma pessoa",
  "add-identifier": "Dar a uma pessoa mais um nome ou número",
  "remove-identifier": "Tirar de uma pessoa um nome ou número",
  "rename-person": "Mudar o nome de uma pessoa",
});

/** Where an appearance is, as a card says it and as the muted line says it. */
const places: Readonly<Record<Appearance["in"], readonly [title: string, line: string, mark: Icon]>> = {
  chat: ["Na conversa", "na conversa", "chat"],
  bank: ["No banco", "no banco", "bank"],
  documents: ["Nos documentos", "nos documentos", "documents"],
};

/**
 * What the words of a question are told from besides the question: the readings kept, the bank kept, the ledger and
 * the people as they are kept now, and the profile, whose word names a job.
 */
export type Kept = {
  readonly readings: readonly ReadingRecord[];
  readonly bank: Bank;
  readonly ledger: Ledger;
  readonly people: People;
  readonly profile: Profile;
};

/** The question a proposal asks, as text, given what is `kept`: the heading of the detail and the first line of its row. */
export function questionWords(question: Question, kept: Kept): string {
  switch (question.as) {
    case "item":
      return `Registrar este recibo de ${reais(question.item.amount)} em ${escapeHtml(question.item.job)}?`;
    case "new-person": {
      const { appearances, person } = question;
      const names = distinct(appearances.flatMap((appearance) => appearance.names.slice(0, 1)));
      if (names.length === 2) {
        return `${names.map(escapeHtml).join(" e ")} são a mesma pessoa?`;
      }
      return appearances.length > 1
        ? `Estes ${appearances.length} registros são da mesma pessoa, ${escapeHtml(person.name)}?`
        : `Registrar ${escapeHtml(person.name)} como uma pessoa?`;
    }
    case "identifiers":
      return identifiersWords(question);
    case "mine":
      return `Este registro é seu? ${ownedWords(question.name, question.identifiers)}`;
    case "rename":
      return `Mudar o nome de ${escapeHtml(question.replaces)} para ${escapeHtml(question.name)}?`;
    case "cash":
      return "Registrar o pagamento em dinheiro?";
    case "payment":
      return paymentQuestion(kept.readings.find(({ hash }) => hash === question.document));
    case "agreement":
      return `Registrar este combinado? ${agreedWords(question, true)}`;
    case "settlement":
      return `Este pagamento é deste combinado? ${settledWords(question, kept)}`;
    case "reimbursement":
      return reimbursementQuestion(question.obligation.amount, question.other?.name, owesIt(question.obligation));
    case "told":
      return toldQuestion(toldPaymentOf(question, kept)?.amount, question.allocations.length);
    case "settled-amount":
      return question.declined
        ? agreementToldQuestion(question.obligation.amount, question.person?.name)
        : `Registrar este combinado? ${agreedWords(question, true)}`;
    case "changes":
      return question.kind === "relinks" ? "Religar um pagamento ao banco?" : `Uma proposta com ${changes(question)}`;
  }
}

/**
 * The question of identifiers for someone, as text, the records by the first name they appear under, else their first
 * identifier: `De quem é «X»? A pessoa não está mais registrada.` once that someone is no longer recorded; for the
 * business's own record (`ownAsked`), `«X» é você?`, or `Estes N registros são seus?` for more than one; else `X é
 * <pessoa>?`.
 */
function identifiersWords(question: IdentifiersQuestion): string {
  const shown = question.appearances.flatMap((appearance) => appearance.names)[0];
  const who = shown === undefined ? shownAs(question.identifiers[0]) : escapeHtml(shown);
  if (question.recorded === undefined) {
    return `De quem é «${who}»? ${notRecorded}`;
  }
  if (ownAsked(question)) {
    const many = question.appearances.length;
    return many > 1 ? `Estes ${many} registros são seus?` : `«${who}» é você?`;
  }
  return `${who} é ${escapeHtml(question.recorded.name)}?`;
}

/** How a payment's question names a document by its kind read, when it is one a payment may be told from. */
const documentWords: Partial<Readonly<Record<DocumentKind, string>>> = {
  receipt: "recibo",
  "payment-proof": "comprovante",
};

/**
 * The question of a payment of a document, stored or a pair's, by the record of the document's reading: `Este movimento
 * pagou este recibo?`, or `este comprovante`, when the reading is kept and read and its kind is one of those; else
 * `este documento`.
 */
export function paymentQuestion(record: ReadingRecord | undefined): string {
  return `Este movimento pagou este ${documentNamed(record)}?`;
}

/**
 * A document as a question names it, by the record of its reading: `recibo` or `comprovante` when the reading is kept
 * and read and its kind is one of those; else `documento`.
 */
export function documentNamed(record: ReadingRecord | undefined): string {
  const kind = record?.state === "read" ? record.reading.kind : undefined;
  return (kind?.state === "read" ? documentWords[kind.value] : undefined) ?? "documento";
}

/**
 * The muted line under a question of a payment of a document, stored or a pair's: the other side's name, the amount and
 * the day of the movement, in that order, each left out when it is not known.
 */
export function paymentLine(name: string | undefined, paying: Item["amount"], day: string | undefined): string {
  const known = [
    name === undefined ? undefined : escapeHtml(name),
    reais(paying),
    day === undefined ? undefined : formatDay(day),
  ];
  return known.filter((each) => each !== undefined).join(" · ");
}

/** How much cash changed hands, in which direction, and how much went towards an agreement. */
export function cashWords({ payment, person, allocation }: Extract<Question, { as: "cash" }>): string {
  const said = payment.payer === ownSide ? "Paguei" : "Recebi";
  const part = allocation === undefined ? "" : ` · ${reais(allocation.amount)} no combinado`;
  return `${said} em dinheiro · ${paymentLine(person?.name, payment.amount, payment.statedDay)} · ${escapeHtml(payment.job ?? "sem trabalho definido")}${part}`;
}

/**
 * Records said to be the business's own, as text: the name they record or appear under as `«name»`, or `sem nome`, and
 * how many ways of appearing they hold: `«Dona Inventada» e 2 formas de aparecer`, `e 1 forma de aparecer`.
 */
function ownedWords(name: string | undefined, identifiers: readonly Identifier[]): string {
  const who = name === undefined ? "sem nome" : `«${escapeHtml(name)}»`;
  return `${who} e ${counted(identifiers.length, "forma de aparecer", "formas de aparecer")}`;
}

/** A question of identifiers for someone. */
type IdentifiersQuestion = Extract<Question, { readonly as: "identifiers" }>;

/**
 * Whether `question` gives identifiers to the business's own record (`ownSide`), so that it asks the owner whether
 * records are theirs, in the second person.
 */
export function ownAsked(question: Question): boolean {
  return question.as === "identifiers" && question.person === ownSide;
}

/**
 * A question whose records were said to be the business's own: a new person answered so, the owner's own claim, or
 * identifiers given to the business's own record.
 */
export type OwnedQuestion =
  | Extract<Question, { readonly as: "mine" }>
  | (Extract<Question, { readonly as: "new-person" }> & { readonly mine: true })
  | IdentifiersQuestion;

/**
 * Whether `question` is one whose records its last decision said are the business's own: a new person answered with
 * `Sou eu`, or, once `confirmed` says its proposal is confirmed, the owner's own claim from an entry's page or
 * identifiers given to the business's own record (`ownAsked`).
 */
export function ownedQuestion(question: Question, confirmed: boolean): question is OwnedQuestion {
  return (
    (question.as === "new-person" && question.mine) || ((question.as === "mine" || ownAsked(question)) && confirmed)
  );
}

/**
 * What records said to be the business's own recorded, as text: `É você: ` and what they are (`ownedWords`), named by
 * the name the owner's claim or the new person records, or, for identifiers, the first name they appear under.
 */
export function ownedRecordedWords(question: OwnedQuestion): string {
  const name =
    question.as === "identifiers"
      ? question.appearances.flatMap(({ names }) => names)[0]
      : question.as === "mine"
        ? question.name
        : question.person.name;
  return `É você: ${ownedWords(name, question.identifiers)}`;
}

/** The identifiers records said to be the business's own hold, in words, in the order the proposal lists them. */
export function ownedList(question: OwnedQuestion): string {
  return heldList(question.identifiers, "ids owned");
}

/** A question of a rename by hand. */
type RenameQuestion = Extract<Question, { readonly as: "rename" }>;

/** What a rename by hand recorded, as text: `Nome mudado: <antes> → <depois>`. */
export function renamedWords(question: RenameQuestion): string {
  return `Nome mudado: ${escapeHtml(question.replaces)} → ${escapeHtml(question.name)}`;
}

/** A question of an agreement by hand. */
type AgreementQuestion = Extract<Question, { readonly as: "agreement" }>;

/** What an agreement's words are told from: its obligation, and the person it is with, as recorded now, if they are. */
type Agreed = Pick<AgreementQuestion, "obligation" | "person">;

/** What the words of an agreement say of a person who is no longer recorded, in place of their name. */
const goneWords = "pessoa que não está mais registrada";

/**
 * What an agreement by hand records, as text, a sentence: `Casa do Cimento paga a você R$ 5.000,00, em cozinha.` when
 * the person pays, `você paga a Casa do Cimento R$ 5.000,00, em cozinha.` when the business pays; the person by their
 * name as recorded now, or as `uma pessoa que não está mais registrada`; its first word capitalised when `opening` says
 * it opens a sentence.
 */
export function agreedWords(question: Agreed, opening: boolean): string {
  const { obligation, person } = question;
  const out = obligation.debtor === ownSide;
  const start = (word: string) => (opening ? `${word.charAt(0).toUpperCase()}${word.slice(1)}` : word);
  const who = person === undefined ? `${out ? "uma" : start("uma")} ${goneWords}` : escapeHtml(person.name);
  const said = out ? `${start("você")} paga a ${who}` : `${who} paga a você`;
  return `${said} ${reais(obligation.amount)}, em ${escapeHtml(obligation.job)}.`;
}

/**
 * What an agreement recorded, by hand or from what the chat told, as text: `Combinado registrado: ` and what it records
 * (`agreedWords`).
 */
export function agreementRecordedWords(question: Agreed): string {
  return `Combinado registrado: ${agreedWords(question, false)}`;
}

/** A question of an amount agreed in the chat, stored. */
type SettledAmountQuestion = Extract<Question, { readonly as: "settled-amount" }>;

/**
 * The question of an amount agreed in the chat, the one asked of it before any answer and the one it asks once undone
 * after a no: `Combinado de R$ 6.000,00 com Joana?`, the other side by `name`, or as `uma pessoa que não está mais
 * registrada` when there is none.
 */
export function agreementToldQuestion(value: Centavos, name: string | undefined): string {
  return `Combinado de ${reais(value)} com ${name === undefined ? `uma ${goneWords}` : escapeHtml(name)}?`;
}

/** What the answers of an amount agreed in the chat say, yes and no. */
export const agreementToldAnswers = { confirm: "Registrar o combinado", reject: "Não é um combinado" } as const;

/**
 * What the owner's no to an amount agreed in the chat recorded, as text, a sentence: `Não é um combinado: R$ 6.000,00
 * com Joana.`, the person by their name as recorded now, or as `uma pessoa que não está mais registrada`.
 */
export function notAgreedWords(question: SettledAmountQuestion): string {
  const { obligation, person } = question;
  const who = person === undefined ? `uma ${goneWords}` : escapeHtml(person.name);
  return `Não é um combinado: ${reais(obligation.amount)} com ${who}.`;
}

/** A question of a payment said of an agreement. */
type SettlementQuestion = Extract<Question, { readonly as: "settlement" }>;

/**
 * What a payment said of an agreement puts towards it, as text, a sentence: `R$ 350,00 de 03/02/2026, no combinado com
 * Casa do Cimento, em cozinha.`, the amount it puts; the day in São Paulo of the payment's movement as `kept` keeps it
 * (`paymentDay`), left out when it keeps none; and the agreement's person by their name as recorded now, or as `uma
 * pessoa que não está mais registrada`, and its job; or, once the ledger no longer keeps the agreement, `num combinado
 * que não está mais registrado.`.
 */
export function settledWords(question: SettlementQuestion, kept: Kept): string {
  const { allocation } = question;
  const day = paymentDay(kept.ledger, kept.bank, allocation.payment, jobTimeZone);
  const obligation = kept.ledger.obligations.find(({ id }) => id === allocation.obligation);
  const of = day === undefined ? "" : ` de ${formatDay(day)}`;
  if (obligation === undefined) {
    return `${reais(allocation.amount)}${of}, num combinado que não está mais registrado.`;
  }
  const person = kept.people.find(({ id }) => id === agreedParty(obligation));
  const who = person === undefined ? `uma ${goneWords}` : escapeHtml(person.name);
  return `${reais(allocation.amount)}${of}, no combinado com ${who}, em ${escapeHtml(obligation.job)}.`;
}

/** What a payment said of an agreement did, as text: `Pagamento ligado: ` and what it puts (`settledWords`). */
export function settlementRecordedWords(question: SettlementQuestion, kept: Kept): string {
  return `Pagamento ligado: ${settledWords(question, kept)}`;
}

/**
 * The question of a reimbursement asked in the chat, the one asked of it before any answer and the one it asks once
 * undone: `Reembolsar R$ 176,79 a Joana?` when `repays` says the business repays, `Cobrar R$ 176,79 de Joana?` when the
 * other side does; the other side by `name`, or as `uma pessoa que não está mais registrada` when there is none.
 */
export function reimbursementQuestion(value: Centavos, name: string | undefined, repays: boolean): string {
  const who = name === undefined ? `uma ${goneWords}` : escapeHtml(name);
  return repays ? `Reembolsar ${reais(value)} a ${who}?` : `Cobrar ${reais(value)} de ${who}?`;
}

/** Whether the business owes `obligation`, its own side being the debtor. */
function owesIt(obligation: Obligation): boolean {
  return obligation.debtor === ownSide;
}

/** A question of a reimbursement asked in the chat. */
type ReimbursementQuestion = Extract<Question, { readonly as: "reimbursement" }>;

/**
 * What a reimbursement asked recorded, as text, a sentence: `Reembolso de R$ 176,79 a Joana, em cozinha.` when the
 * business repays, `Reembolso de R$ 176,79 a receber de Joana, em cozinha.` when the other side does; the other side
 * by their name as recorded now, or as `uma pessoa que não está mais registrada`.
 */
export function reimbursementRecordedWords(question: ReimbursementQuestion): string {
  const { obligation, other } = question;
  const who = other === undefined ? `uma ${goneWords}` : escapeHtml(other.name);
  const whom = owesIt(obligation) ? `a ${who}` : `a receber de ${who}`;
  return `Reembolso de ${reais(obligation.amount)} ${whom}, em ${escapeHtml(obligation.job)}.`;
}

/** A question of a payment of a document. */
type PaymentQuestion = Extract<Question, { readonly as: "payment" }>;

/**
 * What a payment of a document records, as text, a sentence: `Pagamento de R$ 2.020,00 a <nome>, em 22/01/2026.` when the
 * business paid, `Recebimento de R$ 2.020,00 de <nome>, em …` when it received; the other side by the name of the person
 * recorded as it, left out when nobody is; and the day in São Paulo of the movement that is its evidence, as `bank`
 * keeps it, left out when it does not keep it.
 */
export function paidWords(question: PaymentQuestion, bank: Bank): string {
  const { payment, other, evidence } = question;
  const out = payment.payer === ownSide;
  const whom = other === undefined ? "" : ` ${out ? "a" : "de"} ${escapeHtml(other.name)}`;
  const kept = movementDay(bank, evidence, jobTimeZone);
  const day = kept === undefined ? "" : `, em ${formatDay(kept)}`;
  return `${out ? "Pagamento" : "Recebimento"} de ${reais(payment.amount)}${whom}${day}.`;
}

/**
 * What the answers of a question say on their buttons, as text: confirming it, when it can be confirmed, and rejecting
 * it.
 */
export type Answers = { readonly confirm: string | undefined; readonly reject: string };

/**
 * The answers of a question that can be decided on this screen: an item, a new person, said as the same person when it
 * appears more than once, identifiers for someone, named as the question names them, or, when that someone is no
 * longer recorded, only dismissing it, since the people would refuse to confirm it, a rename by hand, a payment of a
 * document, an agreement by hand, only dismissing it when the person it is with is no longer recorded, a payment said
 * of an agreement, a reimbursement asked, only dismissing it when its other side is no longer recorded, and a payment
 * told (`toldAnswers`); none for any other proposal, which has no screen of its own.
 */
export function answerWords(question: Question): Answers | undefined {
  switch (question.as) {
    case "item":
      return { confirm: "Registrar", reject: "Não registrar" };
    case "new-person":
      return question.appearances.length > 1
        ? { confirm: "Sim, é a mesma pessoa", reject: "Não é a mesma pessoa" }
        : { confirm: "Sim, registrar", reject: "Não registrar" };
    case "identifiers":
      if (question.recorded === undefined) {
        return { confirm: undefined, reject: "Dispensar" };
      }
      return ownAsked(question)
        ? { confirm: "Sim, sou eu", reject: "Não sou eu" }
        : { confirm: `Sim, é ${escapeHtml(question.recorded.name)}`, reject: "Não é" };
    case "mine":
      return { confirm: "Sim, sou eu", reject: "Não sou eu" };
    case "rename":
      return { confirm: "Sim, mudar o nome", reject: "Não mudar" };
    case "payment":
      return { confirm: "Sim, registrar o pagamento", reject: "Não" };
    case "cash":
    case "agreement":
      return question.person === undefined
        ? { confirm: undefined, reject: "Dispensar" }
        : { confirm: "Sim, registrar", reject: "Não registrar" };
    case "settlement":
      return { confirm: "Sim, é deste combinado", reject: "Não é" };
    case "reimbursement":
      return question.other === undefined ? { confirm: undefined, reject: "Dispensar" } : reimbursementAnswers;
    case "told":
      return toldAnswers(question.allocations.length);
    case "settled-amount":
      return settledAnswers(question);
    case "changes":
      return undefined;
  }
}

/**
 * The answers of an amount agreed in the chat, stored and waiting again: those of an agreement by hand, `Sim,
 * registrar` and `Não registrar`; only `Dispensar` when the person it is with is no longer recorded; and only `Não é um
 * combinado` after a no, which chose neither who pays nor the job, so that nothing can be recorded from here.
 */
function settledAnswers(question: SettledAmountQuestion): Answers {
  if (question.person === undefined) {
    return { confirm: undefined, reject: "Dispensar" };
  }
  return question.declined
    ? { confirm: undefined, reject: agreementToldAnswers.reject }
    : { confirm: "Sim, registrar", reject: "Não registrar" };
}

/**
 * The muted line under a question in the list: for an item, its supplier and its day, each when known, or else what it
 * is; for who is who, where the appearances are; for a rename, that it is one; for a payment of a document, its other
 * side, when a person is it, its amount and the day of its movement as the bank `kept` keeps it (`paymentLine`); for an
 * agreement, that it is one; for a payment said of an agreement, that it is one; for a reimbursement asked, its
 * item; for a payment told, its other side and its day (`toldLine`), each when known; for the rest, how many changes.
 */
export function mutedWords(question: Question, kept: Kept): string {
  switch (question.as) {
    case "item": {
      const { supplierName, day, description } = question.item;
      const known = [supplierName, day === undefined ? undefined : formatDay(day)].filter((each) => each !== undefined);
      return escapeHtml(known.length === 0 ? description : known.join(" · "));
    }
    case "new-person":
    case "identifiers":
    case "mine": {
      const where = distinct(question.appearances.map((appearance) => places[appearance.in][1]));
      return where.length === 0 ? "em nenhum registro guardado" : where.join(" · ");
    }
    case "rename":
      return "mudança de nome";
    case "cash":
      return cashWords(question);
    case "payment":
      return paymentLine(
        question.other?.name,
        question.payment.amount,
        movementDay(kept.bank, question.evidence, jobTimeZone),
      );
    case "agreement":
      return "combinado";
    case "settlement":
      return "pagamento de um combinado";
    case "reimbursement":
      return reimbursedItem(question, kept.ledger);
    case "told": {
      const payment = toldPaymentOf(question, kept);
      return toldLine(payment?.person?.name, payment?.day, 0);
    }
    case "settled-amount":
      return "combinado da conversa";
    case "changes":
      return changes(question);
  }
}

/**
 * The detail of a proposal that waits, under its question: why it is asked, what confirming would record and the
 * evidence, each a section headed by its label; `documents` are the documents kept, in which an item's file is found,
 * and `kept` holds the bank kept, whose movements near an item's document its evidence counts, the ledger kept, whose
 * payment of an item's document its evidence says in their place, and the people, by whom a payment said of an
 * agreement names the agreement's person and the owner says which movements are to or from the business itself.
 */
export function detailWords(question: Question, documents: readonly KeptDocument[], kept: Kept): string {
  const { bank } = kept;
  const { work } = kept.profile;
  switch (question.as) {
    case "item": {
      const document = documents.find(({ record }) => record.hash === question.file);
      return (
        section("Por que estou perguntando", `<p>${why.item}</p>`) +
        section("A proposta", strip(documentCard(document), itemLine(question.item))) +
        section("As evidências", `${readingOf(document)}${nearLine(document, kept)}`)
      );
    }
    case "new-person":
    case "identifiers": {
      return (
        section("Por que estou perguntando", `<p>${peopleWhy(question)}</p>`) +
        section("A proposta", strip(appearanceCards(question.appearances), personLine(question))) +
        section("As evidências", appearanceFacts(question.appearances, documents))
      );
    }
    case "mine":
      return (
        section("Por que estou perguntando", `<p>${why.mine}</p>`) +
        section(
          "A proposta",
          strip(
            appearanceCards(question.appearances),
            `<div class="to-line"><span>Você, o seu negócio, aparecendo como:</span>` +
              `${heldList(question.identifiers, "ids")}</div>`,
          ),
        ) +
        section("As evidências", appearanceFacts(question.appearances, documents))
      );
    case "rename":
      return (
        section("Por que estou perguntando", `<p>${why.renamed}</p>`) +
        section(
          "A proposta",
          `<div class="to-line"><span>Passa a se chamar ${escapeHtml(question.name)}, em vez de ` +
            `${escapeHtml(question.replaces)}.</span><span class="m">${keptWords}</span></div>`,
        )
      );
    case "cash":
      return section("A proposta", `<p>${cashWords(question)}</p><p>Informado por você, sem confirmação do banco.</p>`);
    case "payment": {
      const document = documents.find(({ record }) => record.hash === question.document);
      const registers =
        question.registers === undefined
          ? ""
          : `<span class="m">Registra também ${escapeHtml(question.registers.name)} em Pessoas.</span>`;
      return (
        section("Por que estou perguntando", `<p>${question.declined ? why.declined : why.payment}</p>`) +
        section(
          "A proposta",
          strip(
            documentCard(document),
            `<div class="to-line"><span>${paidWords(question, bank)}</span>${registers}</div>`,
          ),
        ) +
        section("As evidências", readingOf(document))
      );
    }
    case "agreement":
      return (
        section("Por que estou perguntando", `<p>${question.person === undefined ? why.agreedGone : why.agreed}</p>`) +
        section(
          "A proposta",
          `<div class="to-line"><span>${agreedWords(question, true)}</span>` +
            `<span class="m">${owedWords(question)} ${workSaid(work, "in-the")} ` +
            `${escapeHtml(question.obligation.job)}</span></div>`,
        )
      );
    case "settlement":
      return (
        section("Por que estou perguntando", `<p>${why.settled}</p>`) +
        section("A proposta", `<div class="to-line"><span>${settledWords(question, kept)}</span></div>`)
      );
    case "reimbursement": {
      const registers =
        question.registers === undefined
          ? ""
          : `<span class="m">Registra também ${escapeHtml(question.registers.name)} em Pessoas.</span>`;
      return (
        section("Por que estou perguntando", `<p>${reimbursedWhy(question)}</p>`) +
        section(
          "A proposta",
          `<div class="to-line"><span>${reimbursementRecordedWords(question)}</span>` +
            `<span class="m">${reimbursedItem(question, kept.ledger)}</span>${registers}</div>`,
        )
      );
    }
    case "told":
      return (
        section("Por que estou perguntando", `<p>${toldWhy(question, kept.ledger)}</p>`) +
        section(
          "A proposta",
          `<div class="to-line"><span>${toldRecordedWords(question, kept)}</span></div>${toldList(question, kept.ledger)}`,
        )
      );
    case "settled-amount":
      return (
        section("Por que estou perguntando", `<p>${settledWhy(question, work)}</p>`) +
        section("A proposta", settledLine(question, work))
      );
    case "changes": {
      const listed = question.changes.map((change) => `<li>${changeWordsOf(work)[change.kind]}</li>`);
      return (
        section("Por que estou perguntando", `<p>${why.changes}</p>`) +
        section("A proposta", `<ol class="changes">${listed.join("")}</ol>`)
      );
    }
  }
}

/**
 * Why an amount agreed in the chat waits again: when the person it is with is no longer recorded, that the question
 * should be dismissed; after a no, that nothing can be recorded from here; else, as an agreement by hand undone, that it
 * was recorded and undone, the job named by `work`.
 */
function settledWhy(question: SettledAmountQuestion, work: WorkWord): string {
  if (question.person === undefined) {
    return why.agreedGone;
  }
  return question.declined ? settledDeclinedWhy(work) : why.agreed;
}

/**
 * Why an amount agreed in the chat and said to be no agreement waits again, once undone, the job named by `work`: `Sem
 * dizer quem paga e a obra`, `e o serviço`.
 */
function settledDeclinedWhy(work: WorkWord): string {
  return (
    `Você disse que isto não é um combinado e depois desfez. Sem dizer quem paga e ${workSaid(work, "the")}, ele não ` +
    "pode ser registrado daqui: recuse de novo, ou registre o combinado na página da pessoa."
  );
}

/**
 * What confirming an amount agreed in the chat would record: as an agreement by hand, what it records and its tag and
 * job; after a no, the amount and the person with nothing chosen, and where an agreement is said by hand, a link to the
 * person's page while they are recorded. The job is named by `work`.
 */
function settledLine(question: SettledAmountQuestion, work: WorkWord): string {
  const { obligation, person } = question;
  if (!question.declined) {
    return (
      `<div class="to-line"><span>${agreedWords(question, true)}</span>` +
      `<span class="m">${owedWords(question)} ${workSaid(work, "in-the")} ${escapeHtml(obligation.job)}</span></div>`
    );
  }
  const where =
    person === undefined
      ? ""
      : `<span class="m">Para registrar, use Novo combinado na <a href="${personPath(person)}">página de ` +
        `${escapeHtml(person.name)}</a>.</span>`;
  return `<div class="to-line"><span>${reais(obligation.amount)}, sem quem paga nem ${work.singular}.</span>${where}</div>`;
}

/** What the buttons of a reimbursement asked say, yes and no. */
export const reimbursementAnswers = { confirm: "Sim, registrar o reembolso", reject: "Não é reembolso" } as const;

/**
 * The item a reimbursement asked is of, in words: its description as `ledger` keeps it, or that it is no longer
 * registered.
 */
function reimbursedItem(question: ReimbursementQuestion, ledger: Ledger): string {
  const item = ledger.items.find(({ id }) => id === question.item);
  return item === undefined ? "Item que não está mais registrado" : escapeHtml(item.description);
}

/**
 * Why a reimbursement asked waits again: once confirmed and undone, that it was; once said to be none and undone, that
 * it was; and when the other side is no longer recorded, that the question should be dismissed.
 */
function reimbursedWhy(question: ReimbursementQuestion): string {
  if (question.other === undefined) {
    return why.reimbursedGone;
  }
  return question.declined ? why.reimbursementDeclined : why.reimbursed;
}

/** A question of a payment told in the chat. */
type ToldQuestion = Extract<Question, { readonly as: "told" }>;

/** How many things, in words: `1 item`, `3 itens`. */
export function itemsWords(count: number): string {
  return counted(count, "item", "itens");
}

/**
 * The question of a payment told in the chat, the one asked of it before any answer and the one it asks once undone:
 * `Este pagamento de R$ 400,00 cobriu estes 3 itens?`, `este item` for one; with no amount when it is not known.
 */
export function toldQuestion(value: Centavos | undefined, count: number): string {
  const what = count === 1 ? "este item" : `estes ${count} itens`;
  return `Este pagamento${value === undefined ? "" : ` de ${reais(value)}`} cobriu ${what}?`;
}

/** What the buttons of a payment told say, yes and no, by how many things it puts the payment towards. */
export function toldAnswers(count: number): Answers {
  return { confirm: count === 1 ? "Sim, ligar" : `Sim, ligar aos ${count}`, reject: "Não foi isso" };
}

/**
 * The muted line under a payment told in the list: the other side's name, the payment's day and, when some parts are
 * matched to nothing, how many, `2 sem registro`, in that order, each left out when it is not known or there is none.
 */
export function toldLine(name: string | undefined, day: string | undefined, unmatched: number): string {
  const known = [
    name === undefined ? undefined : escapeHtml(name),
    day === undefined ? undefined : formatDay(day),
    unmatched === 0 ? undefined : `${unmatched} sem registro`,
  ];
  return known.filter((each) => each !== undefined).join(" · ");
}

/**
 * The payment a stored payment told is of, as `kept` keeps it: its amount, the day in São Paulo of its movement
 * (`paymentDay`), if any, and the person recorded as its other side, if any; nothing once the ledger keeps it no more.
 */
function toldPaymentOf(question: ToldQuestion, kept: Kept) {
  const payment = kept.ledger.payments.find(({ id }) => id === question.payment);
  return payment === undefined
    ? undefined
    : {
        amount: payment.amount,
        day: paymentDay(kept.ledger, kept.bank, payment.id, jobTimeZone),
        person: kept.people.find(({ id }) => id === otherSideOf(payment)),
      };
}

/**
 * What a payment told recorded, as text, a sentence: `Pagamento ligado a 3 itens: R$ 400,00 de 25/10/2026, com Joana.`,
 * the payment's amount, its day and its other side each as `kept` keeps them, left out when not known; once the ledger
 * keeps the payment no more, `Pagamento ligado a 3 itens.`.
 */
export function toldRecordedWords(question: ToldQuestion, kept: Kept): string {
  const payment = toldPaymentOf(question, kept);
  const said =
    payment === undefined
      ? ""
      : `: ${reais(payment.amount)}${payment.day === undefined ? "" : ` de ${formatDay(payment.day)}`}` +
        `${payment.person === undefined ? "" : `, com ${escapeHtml(payment.person.name)}`}`;
  return `Pagamento ligado a ${itemsWords(question.allocations.length)}${said}.`;
}

/**
 * What an obligation a payment is put towards is, in words: `Reembolso de` and its item's description as `ledger`
 * keeps it, for a reimbursement; `Combinado` for any other.
 */
export function coveredWords(obligation: Obligation, ledger: Ledger): string {
  const { purpose } = obligation;
  const item = purpose.kind === "reimbursement" ? ledger.items.find(({ id }) => id === purpose.item) : undefined;
  return item === undefined ? "Combinado" : `Reembolso de ${escapeHtml(item.description)}`;
}

/**
 * What a stored payment told puts the payment towards, a ruled list in the order of its allocations: what each
 * obligation is (`coveredWords`) and its job, as `ledger` keeps it, or that it is no longer registered, then the amount
 * put towards it.
 */
export function toldList(question: ToldQuestion, ledger: Ledger): string {
  const lines = question.allocations.map((allocation) => {
    const obligation = ledger.obligations.find(({ id }) => id === allocation.obligation);
    const what =
      obligation === undefined
        ? "Algo que não está mais registrado"
        : `${coveredWords(obligation, ledger)} <span class="told-job">· ${escapeHtml(obligation.job)}</span>`;
    return `<li><span class="told-main">${what}</span><span class="told-amount">${amount(allocation.amount)}</span></li>`;
  });
  return `<ul class="told-list">${lines.join("")}</ul>`;
}

/**
 * Why a payment told waits again: when confirming it again would be refused on `ledger` now (`tellAgainRefusal`), what
 * changed and that it should be dismissed; else, once confirmed and undone, that it was; once said not to be what the
 * payment covered and undone, that it was.
 */
function toldWhy(question: ToldQuestion, ledger: Ledger): string {
  const again = tellAgainRefusal(ledger, question);
  if (again !== undefined) {
    return `${changedWords(again)} Dispense a pergunta.`;
  }
  return question.declined ? why.toldDeclined : why.told;
}

/** What changed since a payment told was answered, as the ledger's refusal to put the payment towards it again says. */
function changedWords(refusal: Refusal): string {
  switch (refusal.reason) {
    case "exceeds-open-balance":
      return "Desde então, um destes itens foi pago por outro pagamento.";
    case "exceeds-available":
      return "Desde então, parte deste pagamento foi ligada a outra coisa.";
    default:
      return "Desde então, o pagamento ou um destes itens mudou.";
  }
}

/** Whether confirming again the stored payment told `question` would be refused on `ledger` now (`tellAgainRefusal`). */
export function toldStale(question: Question, ledger: Ledger): boolean {
  return question.as === "told" && tellAgainRefusal(ledger, question) !== undefined;
}

/**
 * What confirming who is who would record: one person with the identifiers in words, or the person recorded holding
 * them too; or, when the person they were proposed for is no longer recorded, that they are not.
 */
function personLine(question: Extract<Question, { readonly as: "new-person" | "identifiers" }>): string {
  const holder = question.as === "new-person" ? question.person : question.recorded;
  if (holder === undefined) {
    return `<div class="to-line"><span>${notRecorded}</span></div>`;
  }
  const lead =
    question.as === "new-person"
      ? `Uma pessoa: ${escapeHtml(holder.name)}`
      : `${ownAsked(question) ? `Você (${escapeHtml(holder.name)})` : escapeHtml(holder.name)} passa a ter também:`;
  return `<div class="to-line"><span>${lead}</span>${heldList(question.identifiers, "ids")}</div>`;
}

/** Identifiers in words, each an item of a list of the class `className`, in their order. */
function heldList(identifiers: readonly Identifier[], className: string): string {
  return `<ul class="${className}">${identifiers.map((each) => `<li>${identifierWords(each)}</li>`).join("")}</ul>`;
}

/**
 * Why who is who is asked: for a registration the owner made and undid, that they did; for identifiers proposed for a
 * person no longer recorded, that the question should be dismissed; and else that names alone do not prove who is who.
 */
function peopleWhy(question: Extract<Question, { readonly as: "new-person" | "identifiers" }>): string {
  if (question.as === "new-person") {
    return question.registered ? why.registered : why.people;
  }
  if (question.recorded === undefined) {
    return why.gone;
  }
  return ownAsked(question) ? why.own : why.people;
}

/** Why each form of question is asked. */
const why = {
  item: "Este valor foi lido de um recibo recebido na conversa. Nada foi registrado ainda.",
  people:
    "Os nomes são parecidos ou apareceram juntos num documento. Nomes sozinhos não provam quem é quem: por isso a " +
    "pergunta.",
  registered: "Você registrou esta pessoa e depois desfez. Confirme para registrar de novo, ou recuse.",
  renamed: "Você mudou o nome desta pessoa e depois desfez. Confirme para mudar de novo, ou recuse.",
  own:
    "Estes nomes ou números aparecem junto dos seus, ou parecidos com eles. Nomes sozinhos não provam que são seus: por " +
    "isso a pergunta.",
  mine: "Você disse que estes registros são seus e depois desfez. Confirme para dizer de novo, ou recuse.",
  payment:
    "Você disse que este movimento do banco pagou este documento e depois desfez. Confirme para registrar o " +
    "pagamento de novo, ou recuse.",
  declined:
    "Você disse que este movimento do banco não pagou este documento e depois desfez. Confirme para registrar o " +
    "pagamento, ou recuse de novo.",
  agreed: "Você registrou este combinado e depois desfez. Confirme para registrar de novo, ou recuse.",
  settled:
    "Você disse que este pagamento é deste combinado e depois desfez. Confirme para ligar de novo, ou recuse se não é.",
  agreedGone:
    "Este combinado era com uma pessoa que foi retirada. Dispense a pergunta; se a pessoa voltar a ser registrada, " +
    "ela pode ser respondida.",
  reimbursed:
    "Você registrou este reembolso pedido na conversa e depois desfez. Confirme para registrar de novo, ou recuse.",
  reimbursementDeclined:
    "Você disse que isto não é um reembolso e depois desfez. Confirme para registrar o reembolso, ou recuse de novo.",
  told: "Você disse que este pagamento cobriu estes itens e depois desfez. Confirme para ligar de novo, ou recuse.",
  toldDeclined: "Você disse que não foi isso e depois desfez. Confirme para ligar o pagamento, ou recuse de novo.",
  reimbursedGone:
    "Este reembolso era com uma pessoa que foi retirada. Dispense a pergunta; se a pessoa voltar a ser registrada, ela " +
    "pode ser respondida.",
  changes: "Esta proposta ainda não tem uma tela própria.",
  gone:
    "Esta pergunta dava este nome ou número a uma pessoa que foi retirada. Dispense a pergunta; se a pessoa voltar a " +
    "ser registrada, ela pode ser respondida.",
} as const;

/**
 * What an agreement's obligation is to the business, as a person's page tags it: `A receber` when the person owes it,
 * `A pagar` when the business owes the person.
 */
export function owedWords({ obligation }: Pick<Agreed, "obligation">): string {
  return obligation.debtor === ownSide ? "A pagar" : "A receber";
}

/** What a rename leaves as it was, as the form that renames and the question of a rename say it. */
export const keptWords =
  "Muda só como a pessoa aparece aqui. O que a identifica, como o nome no banco e o telefone, continua igual.";

/** What the page says of the person an identifier was proposed for, once they are no longer recorded. */
const notRecorded = "A pessoa não está mais registrada.";

/** A part of the detail: its label, as a heading under the question, then its content. */
export function section(label: string, content: string): string {
  return `<section class="q-section"><h3 class="label">${label}</h3>${content}</section>`;
}

/** The "from → to" strip: the evidence at the left, an arrow, and at the right what confirming would record. */
function strip(from: string, to: string): string {
  return (
    `<div class="strip"><div class="from">${from}</div><span class="arrow">${icon("arrow")}</span>` +
    `<div class="to">${to}</div></div>`
  );
}

/** An amount as text, the `R$` and its number kept together. */
export function reais(value: Item["amount"]): string {
  return formatReais(value).replace(" ", " ");
}

/** How many changes a proposal holds, in words. */
function changes({ changes: held }: { readonly changes: readonly Change[] }): string {
  return held.length === 1 ? "1 mudança" : `${held.length} mudanças`;
}

/**
 * The card of an item's document, a link to its page: what it is, and when it was read its total, its receiver and its
 * day, each when read; or, when the document is not kept any more, a card that links nowhere.
 */
function documentCard(document: KeptDocument | undefined): string {
  if (document === undefined) {
    return card("documents", "Documento", ["leitura não guardada"]);
  }
  const { record } = document;
  const reading = record.state === "read" ? record.reading : undefined;
  const more = [
    reading?.receiver.name.state === "read" ? escapeHtml(reading.receiver.name.value) : undefined,
    reading?.date.state === "read" ? escapeHtml(formatDay(reading.date.value)) : undefined,
  ].filter((each) => each !== undefined);
  return card("documents", titleOf(document), more.length === 0 ? [] : [more.join(", ")], documentPath(record.hash));
}

/** What a document is and, when its total was read, the total. */
function titleOf({ record }: KeptDocument): string {
  const total = record.state === "read" && record.reading.total.state === "read" ? record.reading.total : undefined;
  return total === undefined ? labelOf(record) : `${labelOf(record)}, ${amount(total.value)}`;
}

/** A small card of evidence: its icon, its title and its lines; a link when it has an address. */
function card(mark: Icon, title: string, lines: readonly string[], address?: string): string {
  const inside =
    `<span class="ev-ic">${icon(mark)}</span><span class="ev-text"><span class="t">${title}</span>` +
    `${lines.map((line) => `<span class="m">${line}</span>`).join("")}</span>`;
  return address === undefined
    ? `<div class="ev-card">${inside}</div>`
    : `<a class="ev-card" href="${address}">${inside}</a>`;
}

/** What confirming an item would record: the item, its amount and job, then what it is, its supplier and its day. */
function itemLine({ amount: value, job, description, supplierName, day }: Item): string {
  const known = [supplierName, day === undefined ? undefined : formatDay(day)];
  const more = known.filter((each) => each !== undefined).map(escapeHtml);
  return (
    `<div class="to-line"><span>Um item de ${amount(value)} em ${escapeHtml(job)}</span>` +
    `<span class="m">${escapeHtml(description)}</span>` +
    `${more.length === 0 ? "" : `<span class="m">${more.join(" · ")}</span>`}</div>`
  );
}

/**
 * What was read of an item's document, as its page shows it, and a link to that page; or, when its reading is not
 * kept any more or was not read, that it is not, with the link while the page is there.
 */
function readingOf(document: KeptDocument | undefined): string {
  const missing = '<p class="missing">A leitura deste documento não está mais guardada.</p>';
  if (document === undefined) {
    return missing;
  }
  const { record } = document;
  const open = `<p class="open"><a href="${documentPath(record.hash)}">Abrir o documento</a></p>`;
  return `${record.state === "read" ? readView(record, "h4") : missing}${open}`;
}

/**
 * What the bank has near an item's document, as one line of its evidence: when a payment of `ledger` names the
 * document (`documentPayment`), that it was paid, or received when the business's own side did not pay it, on the day
 * in São Paulo of its movement when the bank keeps one, linking to the payment on the document's page; else how many
 * movements of the amount it is looked for by are near the day it is looked for by (`nearMovements`, on `ledger`, so
 * by what was registered from it once its item is in the ledger, with what the owner said of the bank, given the
 * people), linking to them there; that there is none, when the
 * bank covers every day near it; or that the bank was not imported for that day. Nothing when the document is not kept
 * or has no such movements by its nature.
 */
function nearLine(document: KeptDocument | undefined, { bank, ledger, people }: Kept): string {
  if (document === undefined) {
    return "";
  }
  const near = nearMovements(bank, ledger, document.record, jobTimeZone, ownerSaid(people, bank));
  if (near === undefined) {
    return "";
  }
  const at = `${documentPath(document.record.hash)}#${nearPlace}`;
  const paid = documentPayment(ledger, document.record.hash);
  const { length } = near.candidates;
  const said =
    paid !== undefined
      ? `<a href="${at}">${paidOnWords(paid, bank)}</a>`
      : length > 0
        ? `<a href="${at}">${counted(length, "movimento", "movimentos")} do mesmo valor perto da data.</a>`
        : near.covered === "all"
          ? "nenhum movimento do mesmo valor perto da data."
          : "ainda não importado para esta data.";
  return `<p class="near-line">No banco: ${said}</p>`;
}

/**
 * That a document was paid, `pago`, or `recebido` when the business's own side did not pay it, `em` the day in São
 * Paulo of its movement when the bank keeps one, as one sentence.
 */
function paidOnWords({ payment, evidence }: DocumentPayment, bank: Bank): string {
  const day = movementDay(bank, evidence, jobTimeZone);
  return `${payment.payer === ownSide ? "pago" : "recebido"}${day === undefined ? "" : ` em ${formatDay(day)}`}.`;
}

/** An identifier as the question names someone by it: a name's key or a tax number as it is, a chat sender in words. */
function shownAs(identifier: Identifier): string {
  return identifier.kind === "chat-sender" ? "Quem escreve na conversa" : escapeHtml(identifier.value);
}

/** An identifier in words, never a chat sender's id. */
export function identifierWords(identifier: Identifier): string {
  switch (identifier.kind) {
    case "name":
      return `nome «${escapeHtml(identifier.value)}»`;
    case "tax-number":
      return `CPF ou CNPJ ${escapeHtml(identifier.value)}`;
    case "chat-sender":
      return "quem escreve na conversa";
  }
}

/**
 * A card for each appearance: where it is, the names it was written as, and its numbers; or that there is none. A conferir
 * shows them for who is who, and a person's page for where they appear.
 */
export function appearanceCards(appearances: readonly Appearance[]): string {
  if (appearances.length === 0) {
    return '<p class="m">Nada do que foi importado traz estes nomes ou números.</p>';
  }
  return appearances
    .map((appearance) => {
      const [title, , mark] = places[appearance.in];
      const names = appearance.names.length === 0 ? "Sem nome" : appearance.names.map(escapeHtml).join(", ");
      return card(mark, title, [names, numbersOf(appearance)]);
    })
    .join("");
}

/**
 * The numbers of an appearance, in words, leaving out a side that is zero: the messages; the movements, with what came
 * in and what went out; the documents, with how many have them as receiver and as payer, or, with only one side, which.
 */
function numbersOf(appearance: Appearance): string {
  switch (appearance.in) {
    case "chat":
      return counted(appearance.messages, "mensagem", "mensagens");
    case "bank": {
      const sides = [
        ["entrou", appearance.cameIn],
        ["saiu", appearance.wentOut],
      ] as const;
      const moved = sides.filter(([, value]) => value > 0).map(([word, value]) => `${word} ${amount(value)}`);
      const count = counted(appearance.movements, "movimento", "movimentos");
      return moved.length === 0 ? count : `${count}: ${moved.join(", ")}`;
    }
    case "documents": {
      const sides = [
        ["como recebedor", appearance.asReceiver],
        ["como pagador", appearance.asPayer],
      ] as const;
      const held = sides.filter(([, times]) => times > 0);
      const count = counted(appearance.files.length, "documento", "documentos");
      const [only, other] = held;
      if (only === undefined) {
        return count;
      }
      return other === undefined
        ? `${count}, ${only[0]}`
        : `${count}: ${held.map(([word, times]) => `${times} ${word}`).join(", ")}`;
    }
  }
}

/**
 * The evidence of each appearance: where it is and the first name it is shown by, when it has one, then its first and
 * last days in São Paulo, and for the bank the texts it was written as; for the documents, a link to the page of each
 * document kept.
 */
function appearanceFacts(appearances: readonly Appearance[], documents: readonly KeptDocument[]): string {
  if (appearances.length === 0) {
    return '<p class="m">Nenhuma evidência guardada.</p>';
  }
  const facts = appearances.map((appearance) => {
    const lines = (() => {
      switch (appearance.in) {
        case "chat":
          return [days(appearance.first, appearance.last)];
        case "bank":
          return [
            days(appearance.first, appearance.last),
            `Escrito como ${appearance.names.map((each) => `«${escapeHtml(each)}»`).join(", ")}`,
          ];
        case "documents": {
          const kept = documents.filter(({ record }) => appearance.files.includes(record.hash));
          return kept.length === 0
            ? ["Os documentos não estão mais guardados."]
            : kept.map((each) => `<a href="${documentPath(each.record.hash)}">${titleOf(each)}</a>`);
        }
      }
    })();
    const [shown] = appearance.names;
    const where =
      `<span class="where"><strong>${places[appearance.in][0]}</strong>` +
      `${shown === undefined ? "" : `, como ${escapeHtml(shown)}`}</span>`;
    return `<li>${where}${lines.map((line) => `<span>${line}</span>`).join("")}</li>`;
  });
  return `<ul class="facts">${facts.join("")}</ul>`;
}

/** The first and last days of two instants in São Paulo: one day, or from one to the other. */
function days(first: string, last: string): string {
  const [from, to] = [first, last].map((instant) => formatDay(dayIn(instant, jobTimeZone)));
  return from === to ? `Em ${from}` : `De ${from} a ${to}`;
}

/** A count with the word that agrees with it. */
function counted(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function distinct(values: readonly string[]): readonly string[] {
  return values.filter((value, index) => values.indexOf(value) === index);
}
