import { agreementOf, settlementOf } from "../core/agreements.ts";
import { type Appearances, appearancesOf } from "../core/appearances.ts";
import { dayIn, jobTimeZone } from "../core/days.ts";
import {
  appearancesIn,
  documentRoles,
  identifiersIn,
  inListOrder,
  isOwnEntry,
  lastDay,
  listedIn,
  moneyWith,
  nameOf,
  ownerSaid,
  type Seen,
  seenOf,
  touching,
} from "../core/entries.ts";
import { everyone, type Someone } from "../core/everyone.ts";
import type { Ledger } from "../core/ledger.ts";
import type { Centavos } from "../core/money.ts";
import { type Identifier, ownRecord } from "../core/people.ts";
import { type Proposal, undoRefusal } from "../core/proposals.ts";
import { longestName } from "../core/reading.ts";
import { mineOf, type NobodysEntry, recordingOf, renameOf } from "../core/register.ts";
import { type Waiting, waitingQuestions } from "../core/review.ts";
import type { Records } from "../store/rows.ts";
import type { Agreeing } from "./agreement-fields.ts";
import { agreementsPart } from "./agreements.ts";
import { balanceCell, balanceFigure, entryBalance, hasOpen } from "./balance-figure.ts";
import { documentPath } from "./document-bank.ts";
import { labelOf, movementLine } from "./document-pages.ts";
import { documentsOf } from "./documents.ts";
import { type FormKeys, requestFields } from "./form-fields.ts";
import { formatDay } from "./format.ts";
import { amount, escapeHtml, icon } from "./markup.ts";
import { figures, movementsTable, noMovement } from "./money-page.ts";
import { chooseDays, figuresOf } from "./money-period.ts";
import {
  type EntryDone,
  entryCoded,
  entryPath,
  type PeopleFilter,
  peopleAddress,
  peopleFilters,
} from "./people-query.ts";
import { notValidLine, periodControl } from "./period-control.ts";
import type { PeriodQuery } from "./period-query.ts";
import { undoForm } from "./review-page.ts";
import { proposalCode, reviewAddress } from "./review-query.ts";
import { appearanceCards, identifierWords, keptWords } from "./review-questions.ts";
import type { Page } from "./shell.ts";

// Pessoas, in Portuguese: everyone the business deals with as the engine finds them, the business's own record apart
// above them, and one entry's page with where it appears, what was agreed with a person, its money at the bank and its
// documents. Read only but for these forms: on the page of an entry of nobody's that no question waiting touches, one
// that registers it as a person and one that says it is the business's own, and on a person's page one that renames
// them and one that says what was agreed with them. Only what the engine can tell is shown: a person's balance is what
// is open of what was agreed with them, each way, never netted, and there is no role or timeline. Every name comes from
// the records and
// goes through `escapeHtml`, and is only ever the content of an element, but for the name a form's field holds, its
// value; an entry's address holds the code of its key, and neither a key nor an id, a person's or a chat sender's, is
// ever shown.

/** Each filter of the list, as its chip names it. */
const chipLabels: Readonly<Record<PeopleFilter, string>> = {
  people: "Registradas",
  chat: "Na conversa",
  documents: "Nos documentos",
  bank: "Só no banco",
  balance: "Com saldo",
};

/**
 * Whether the list under `filter` lists `entry`: under `balance`, a person recorded with something open with the
 * business, either way (`hasOpen`), on `ledger`; under any other, as `listedIn` says.
 */
function listedUnder(entry: Someone, filter: PeopleFilter, ledger: Ledger): boolean {
  return filter === "balance" ? hasOpen(entryBalance(ledger, entry)) : listedIn(entry, filter);
}

/** Everyone the records show, with what has no identity and the questions that wait, as both pages read them. */
type Everyone = {
  readonly entries: readonly Someone[];
  readonly unidentified: Appearances["unidentified"];
  readonly waiting: readonly Waiting[];
};

function everyoneIn(records: Records): Everyone {
  const { appearances, unidentified } = appearancesOf(records.conversations, records.bank, records.readings);
  return {
    entries: everyone(records.people, appearances),
    unidentified,
    waiting: waitingQuestions(records.proposals, records.people, appearances),
  };
}

/**
 * What the list shows besides what the records hold: whether the address says an entry was just said to be the
 * business's own, and what its forms carry.
 */
export type PeopleShown = { readonly owned: boolean; readonly keys: FormKeys };

/**
 * The list at `/pessoas`: every entry of `everyone` that `filter` lists, all when there is none, but the business's own
 * (`isOwnEntry`), which is no one it deals with, in the order of the list, with how many beside the title, the chips of
 * the filters that list any, the line of what has no identity, and when nobody appears at all, what to import; above
 * them, the line of what was just done when the address says an entry was just said to be the business's own, and the
 * business's own row when it has a record.
 */
export function peoplePage(records: Records, filter: PeopleFilter | undefined, shown: PeopleShown): Page {
  const all = everyoneIn(records);
  const { ledger } = records;
  const entries = all.entries.filter((entry) => !isOwnEntry(entry));
  const listed = inListOrder(entries).filter((entry) => filter === undefined || listedUnder(entry, filter, ledger));
  const body =
    entries.length === 0
      ? '<p class="sheet empty">Ninguém ainda: importe uma conversa ou o extrato do banco.</p>'
      : `${chips(entries, filter, ledger)}${listed.length === 0 ? nobodyListed : table(listed, all.waiting, ledger)}`;
  return {
    title: "Pessoas",
    screen: "people",
    content:
      `<h1 class="people-title">Pessoas<span class="n">${listed.length}</span></h1>` +
      `${shown.owned ? ownedLine(records, shown.keys) : ""}${ownRow(all.entries)}${body}` +
      `${unidentifiedLine(all.unidentified)}`,
  };
}

/**
 * The line of what was just done, as A conferir draws it, once an entry was said to be the business's own from its page:
 * `Anotado: é você.`, a link `Ver a decisão` to the last such proposal that stands (`mineOf`), and at its end the form
 * that undoes it, when the engine says it can be undone; the proposal found in the records, never in the address.
 * Nothing when no such proposal stands.
 */
function ownedLine(records: Records, keys: FormKeys): string {
  const proposal = mineOf(records.proposals);
  if (proposal === undefined) {
    return "";
  }
  const undo = undoRefusal(records, proposal.id) === undefined ? undoForm(proposal, undefined, keys) : "";
  return (
    `<div class="done-line" role="status">${icon("done")}<span>Anotado: é você.</span> ` +
    `<a href="${reviewAddress(undefined, proposalCode(proposal))}">Ver a decisão</a>${undo}</div>`
  );
}

/** The muted dot before a part of the business's own row, kept on the line of what follows it. */
const dot = '<span class="sep">·\u00a0</span>';

/**
 * The business's own row, when the records hold its own record: one quiet line, a link to its page, `Você`, the
 * record's name and how many ways of appearing it holds. Nothing when it has none.
 */
function ownRow(entries: readonly Someone[]): string {
  const own = entries.find(isOwnEntry);
  if (own === undefined) {
    return "";
  }
  const held = identifiersIn(own).length;
  return (
    `<a class="own-row" href="${entryPath(own)}"><span class="own-text"><span class="you">Você</span> ` +
    `<span class="own-name">${dot}${shownName(own)}</span> ` +
    `<span class="own-ways">${dot}${counted(held, "forma de aparecer", "formas de aparecer")}</span></span>${icon("right")}</a>`
  );
}

const nobodyListed = `<p class="sheet empty">Ninguém com essa situação. <a href="${peopleAddress(undefined)}">Ver todas</a></p>`;

/**
 * The chips of the list: Todas, then each filter that lists any entry, `Com saldo` last, each with how many, the one
 * listed marked.
 */
function chips(entries: readonly Someone[], filter: PeopleFilter | undefined, ledger: Ledger): string {
  const chip = (each: PeopleFilter | undefined, label: string, count: number) =>
    `<a href="${peopleAddress(each)}"${each === filter ? ' aria-current="true"' : ""}>${label}` +
    `<span class="n">${count}</span></a>`;
  const others = peopleFilters.flatMap((each) => {
    const count = entries.filter((entry) => listedUnder(entry, each, ledger)).length;
    return count === 0 ? [] : [chip(each, chipLabels[each], count)];
  });
  return (
    `<div class="chips" role="group" aria-label="Filtrar pessoas">${chip(undefined, "Todas", entries.length)}` +
    `${others.join("")}</div>`
  );
}

/**
 * The entries as a ruled table, a row each that opens its page. The table says the role of each of its parts, so that
 * it is still read as a table on a phone, where its rows are drawn stacked.
 */
function table(entries: readonly Someone[], waiting: readonly Waiting[], ledger: Ledger): string {
  return (
    '<div class="sheet table"><table class="people" role="table"><thead role="rowgroup"><tr role="row">' +
    '<th role="columnheader">Pessoa</th><th role="columnheader">Onde aparece</th>' +
    '<th class="num" role="columnheader">Entrou</th><th class="num" role="columnheader">Saiu</th>' +
    '<th class="num" role="columnheader">Saldo</th><th role="columnheader">Última vez</th>' +
    '<th class="num" role="columnheader">A conferir</th></tr></thead>' +
    `<tbody role="rowgroup">${entries.map((entry) => row(entry, waiting, ledger)).join("")}</tbody></table></div>`
  );
}

const dash = '<span class="muted">—</span>';

/**
 * An entry of the list: its avatar, its name as a link to its page and its status under it; where it appears; what came
 * in from them and went out to them at the bank, or a dash; what is open with them of what was agreed, on `ledger`
 * (`balanceCell`), or a dash; the last day it appears in the chat or at the bank, or a dash; and how many questions of
 * who is who that touch it wait, in a pill, or nothing.
 */
function row(entry: Someone, waiting: readonly Waiting[], ledger: Ledger): string {
  const seen = seenOf(entry);
  const day = lastDay(entry, jobTimeZone);
  const asking = touching(waiting, entry).length;
  return (
    `<tr class="link" role="row"><td class="who" role="cell"><span class="person">${avatar(entry, "")}` +
    `<span class="person-text"><a href="${entryPath(entry)}">${shownName(entry)}</a>` +
    `<span class="status">${statusOf(entry)}</span></span></span></td>` +
    `<td class="where" role="cell">${whereWords(seen)}</td>` +
    `${moneyCell(seen.bank?.cameIn, "in")}${moneyCell(seen.bank?.wentOut, "out")}` +
    `${balanceCell(entryBalance(ledger, entry), dash)}` +
    `<td class="date" role="cell">${day === undefined ? dash : formatDay(day)}</td>` +
    `<td class="num ask" role="cell">${asking === 0 ? "" : `<span class="pill">${asking}</span>`}</td></tr>`
  );
}

/** The word that names each side of the money where the columns' heads are not seen, on a phone. */
const sideWords = { in: "entrou", out: "saiu" } as const;

/**
 * A cell of the money at the bank on one side, with the word that names it where the columns' heads are not seen, on a
 * phone; a side with nothing on it marked `zero`, to be drawn quiet; a dash when the entry does not appear at the bank.
 */
function moneyCell(value: Centavos | undefined, side: keyof typeof sideWords): string {
  return value === undefined
    ? `<td class="num ${side}" role="cell">${dash}</td>`
    : `<td class="num ${side}${value === 0 ? " zero" : ""}" role="cell">` +
        `<span class="word">${sideWords[side]} </span>${amount(value)}</td>`;
}

/**
 * Where an entry appears, in words, only what there is, or a dash: `12 mensagens · 3 movimentos · 2 documentos`, each
 * count kept on one line with its word and the dot after it.
 */
function whereWords({ chat, bank, files }: Seen): string {
  const parts = [
    chat === undefined ? undefined : counted(chat.messages, "mensagem", "mensagens"),
    bank === undefined ? undefined : counted(bank.movements, "movimento", "movimentos"),
    files.length === 0 ? undefined : counted(files.length, "documento", "documentos"),
  ].filter((part) => part !== undefined);
  return parts.length === 0 ? dash : parts.map((part) => part.replace(" ", "\u00a0")).join("\u00a0· ");
}

/**
 * The one muted line of what has no identity, each part only when there is any: the messages of senders with no id,
 * the movements with no name of who paid or received, and the parties of documents with no name.
 */
function unidentifiedLine({ messages, movements, parties }: Appearances["unidentified"]): string {
  const parts = [
    messages === 0
      ? undefined
      : counted(messages, "mensagem de remetente sem identificação", "mensagens de remetentes sem identificação"),
    movements === 0
      ? undefined
      : counted(
          movements,
          "movimento sem nome de quem pagou ou recebeu",
          "movimentos sem nome de quem pagou ou recebeu",
        ),
    parties === 0 ? undefined : counted(parties, "parte de documento sem nome", "partes de documentos sem nome"),
  ].filter((part) => part !== undefined);
  return parts.length === 0 ? "" : `<p class="note unidentified">Sem identificação: ${parts.join(", ")}.</p>`;
}

/**
 * What an entry's page shows besides what the records hold: its money in the period `query` asks for; what its forms
 * carry; what the address says was just done from it, the person registered or renamed, an agreement recorded or a
 * payment said of one; after
 * a registration or a rename refused for its name, the name as it was typed, which the form's field then holds and says
 * cannot be taken; after an agreement whose fields cannot be taken, what was chosen and typed in its form and which
 * fields cannot be taken; and, after one refused for anything else, the alert that says why.
 */
export type EntryShown = {
  readonly query: PeriodQuery;
  readonly keys: FormKeys;
  readonly done: EntryDone | undefined;
  readonly name: string | undefined;
  readonly agreeing: Agreeing | undefined;
  readonly alert: string | undefined;
};

/** The page of the first entry, in the order of everyone, whose code is `code`, as `shown`; none when no entry has it. */
export function entryPage(records: Records, code: string, shown: EntryShown): Page | undefined {
  const { entries, waiting } = everyoneIn(records);
  const entry = entryCoded(entries, code);
  return entry === undefined ? undefined : pageOf(records, entry, waiting, shown);
}

/** The page of `entry`, one of the entries of everyone `records` show, as `shown`. */
export function entryPageOf(records: Records, entry: Someone, shown: EntryShown): Page {
  return pageOf(records, entry, everyoneIn(records).waiting, shown);
}

/**
 * The page of `entry`: the way back to the list; the line that says the person was just registered or renamed; its
 * head, with, right of the name, what is open with a person of what was agreed (`balanceFigure`); the alert of a registration or a rename refused; the form that registers it, for an entry of nobody's that no
 * question touches, or the one that renames a person; then where it appears, for a person what was agreed with them, its
 * money, its documents and its messages.
 */
function pageOf(records: Records, entry: Someone, waiting: readonly Waiting[], shown: EntryShown): Page {
  const name = shownName(entry);
  const asking = touching(waiting, entry);
  const alert = shown.alert === undefined ? "" : `<p class="alert person-alert" role="alert">${shown.alert}</p>`;
  return {
    title: name,
    screen: "people",
    content:
      `<a class="back" href="${peopleAddress(undefined)}">${icon("left")}Pessoas</a>` +
      `${doneLine(records, entry, shown)}` +
      `<div class="person-head">${avatar(entry, " lg")}<div class="person-id"><h1>${name}</h1>` +
      `<p class="status">${statusOf(entry)}</p>${unconfirmed(entry, asking)}</div>` +
      `${balanceFigure(entryBalance(records.ledger, entry))}</div>` +
      `${alert}${registerForm(records, entry, asking, shown)}${renameForm(entry, shown)}` +
      `${appearing(entry)}${agreementsOf(records, entry, shown)}${moneyPart(records, entry, shown.query)}` +
      `${documentsPart(records, entry)}${chatPart(entry)}`,
  };
}

/**
 * What the line of what was just done says of each thing done from a person's page, how the proposal that did it is
 * found in the records, and whether the line ends with the form that undoes it: `Registrada.`, the proposal that
 * recorded them, never undone from here; `Nome mudado.`, their rename by hand in force (`renameOf`); `Combinado
 * registrado.`, their agreement by hand in force (`agreementOf`); and `Pagamento ligado ao combinado.`, the last payment
 * said of one of their agreements that stands (`settlementOf`).
 */
const dones: Readonly<
  Record<EntryDone, readonly [string, (records: Records, person: string) => Proposal | undefined, boolean]>
> = {
  registered: ["Registrada.", ({ proposals }, person) => recordingOf(proposals, person), false],
  renamed: ["Nome mudado.", ({ proposals }, person) => renameOf(proposals, person), true],
  agreed: ["Combinado registrado.", ({ proposals }, person) => agreementOf(proposals, person), true],
  settled: [
    "Pagamento ligado ao combinado.",
    ({ proposals, ledger }, person) => settlementOf(proposals, ledger, person),
    true,
  ],
};

/**
 * For a person whose page the address says something was just done from, the line of what was just done, as A conferir
 * draws it (`dones`): what was done and a link to the proposal that did it, and at its end, for a rename, an agreement
 * or a payment said of one, the form that undoes it, when the engine says it can be undone; each proposal found in the records, never
 * in the address. Nothing for any other entry or address, or when no such proposal stands.
 */
function doneLine(records: Records, entry: Someone, shown: EntryShown): string {
  if (entry.as !== "person" || shown.done === undefined) {
    return "";
  }
  const [said, find, undoable] = dones[shown.done];
  const proposal = find(records, entry.person.id);
  if (proposal === undefined) {
    return "";
  }
  const undo =
    undoable && undoRefusal(records, proposal.id) === undefined ? undoForm(proposal, undefined, shown.keys) : "";
  return (
    `<div class="done-line" role="status">${icon("done")}<span>${said}</span> ` +
    `<a href="${reviewAddress(undefined, proposalCode(proposal))}">Ver a decisão</a>${undo}</div>`
  );
}

/**
 * For an entry that is not a person recorded, that it is not confirmed as one, and a link to the first question of who
 * is who that touches it, of `asking`, when one waits; nothing for a person.
 */
function unconfirmed(entry: Someone, asking: readonly Waiting[]): string {
  if (entry.as === "person") {
    return "";
  }
  const [first] = asking;
  const answer =
    first === undefined
      ? ""
      : ` <a href="${reviewAddress(undefined, proposalCode(first.proposal))}">Responder em A conferir</a>`;
  return `<p class="unconfirmed">Estes registros ainda não foram confirmados como uma pessoa.${answer}</p>`;
}

/**
 * For an entry of nobody's that no question of who is who that waits touches, the form that registers it as a person,
 * sent to the entry's own address with the id of its request and the secret of this run: the field of the name, holding
 * the name typed when a registration was refused for it, marked as one that cannot be taken with the line under it that
 * says how long a name may be, as the form that corrects an item says it, else the entry's, else nothing, as long as a
 * person's name may be and required; the product's primary button; and what registering does. Nothing for any other
 * entry.
 */
function registerForm(records: Records, entry: Someone, asking: readonly Waiting[], shown: EntryShown): string {
  if (entry.as !== "unknown" || asking.length > 0) {
    return "";
  }
  const name = shown.name ?? entry.name ?? "";
  const refused = shown.name !== undefined;
  return (
    `<form class="sheet register" method="post" action="${entryPath(entry)}">${requestFields(shown.keys)}` +
    '<label for="nome">Nome</label><div class="register-row">' +
    `<input class="input name" id="nome" name="nome" type="text" value="${escapeHtml(name)}" ` +
    `maxlength="${longestName}" required${refused ? ' aria-invalid="true" aria-describedby="nome-erro"' : ""}>` +
    '<button class="btn primary">Registrar como pessoa</button></div>' +
    `${refused ? nameError : ""}<p class="note">Junta estes registros sob este nome. Dá para desfazer depois.</p></form>` +
    `${ownForm(records, entry, shown)}`
  );
}

/**
 * Under the form that registers an entry of nobody's, one quiet line, `É você ou o seu negócio?`, and the secondary
 * button `Sou eu`, a form of its own sent to the entry's own address with the hidden fields of every form and
 * `acao=sou-eu`; only when the business has a record, or the entry a name to record it under.
 */
function ownForm(records: Records, entry: NobodysEntry, shown: EntryShown): string {
  if (entry.name === undefined && ownRecord(records.people) === undefined) {
    return "";
  }
  return (
    `<form class="mine-line" method="post" action="${entryPath(entry)}">${requestFields(shown.keys)}` +
    `<span>É você ou o seu negócio?</span><button class="btn" name="acao" value="${ownAction}">Sou eu</button></form>`
  );
}

/** What the button of the form that renames a person sends in `acao`; the form that registers sends none. */
export const renameAction = "renomear";

/** What the button that says an entry is the business's own sends in `acao`. */
export const ownAction = "sou-eu";

/** What the helper line of the business's own record's `Mudar o nome` says, in place of what a rename keeps. */
const ownKeptWords = "É como o seu negócio aparece aqui.";

/** The line under a field of a name that cannot be taken, as the forms that register and rename say it. */
const nameError = `<p class="field-error" id="nome-erro">Escreva um nome com até ${longestName} letras.</p>`;

/**
 * For a person recorded, under the head, a disclosure `Mudar o nome`, closed unless a rename was refused for its name,
 * in the look of the correction's of A conferir, holding the form that renames them, sent to the entry's own address with
 * the hidden fields of every form: the field of the name, holding the name typed when a rename was refused for it,
 * marked as one that cannot be taken with the line under it that says how long a name may be, as the form that
 * registers says it, else the person's, as long as a person's name may be and required; the line of what a rename leaves
 * as it was (`keptWords`), which the field points to; and the primary button, which sends `acao=renomear`. Nothing for
 * any other entry.
 */
function renameForm(entry: Someone, shown: EntryShown): string {
  if (entry.as !== "person") {
    return "";
  }
  const refused = shown.name !== undefined;
  const described = refused ? "nome-erro nome-ajuda" : "nome-ajuda";
  return (
    `<details class="disclosure rename"${refused ? " open" : ""}><summary>${icon("right")}Mudar o nome</summary>` +
    `<form class="disclosed" method="post" action="${entryPath(entry)}">${requestFields(shown.keys)}` +
    '<div class="field"><label for="nome">Nome</label>' +
    `<input class="input text" id="nome" name="nome" type="text" value="${escapeHtml(shown.name ?? entry.person.name)}" ` +
    `maxlength="${longestName}" required${refused ? ' aria-invalid="true"' : ""} aria-describedby="${described}">` +
    `${refused ? nameError : ""}<p class="note" id="nome-ajuda">${isOwnEntry(entry) ? ownKeptWords : keptWords}</p></div>` +
    `<button class="btn primary" name="acao" value="${renameAction}">Salvar o nome</button></form></details>`
  );
}

/**
 * For a person recorded, what was agreed with them (`agreementsPart`); nothing for any other entry, nor for the
 * business's own record, which agrees nothing with itself.
 */
function agreementsOf(records: Records, entry: Someone, shown: EntryShown): string {
  return entry.as === "person" && !isOwnEntry(entry)
    ? agreementsPart(records, entry.person, entryPath(entry), shown.keys, shown.agreeing)
    : "";
}

/** Where the entry appears, a card for each appearance as A conferir draws them, then its identifiers in words. */
function appearing(entry: Someone): string {
  const identifiers = identifiersIn(entry);
  const line =
    identifiers.length === 0
      ? ""
      : `<p class="ids-line">Reconhecido por: ${identifiers.map(identifierWords).join(" · ")}</p>`;
  return part("Como aparece", `<div class="cards">${appearanceCards(appearancesIn(entry))}</div>${line}`);
}

/**
 * The money at the bank, when the entry appears there at all: the period control, then for the period what came in
 * and went out, counting only what counts, with what the owner said of the bank (`ownerSaid`), and the movements as the
 * money page's table, each with what it pays or the
 * documents it is near under its description (`movementLine`), or that there are none; for Outro with no days yet, how
 * to choose them.
 */
function moneyPart(records: Records, entry: Someone, query: PeriodQuery): string {
  const said = ownerSaid(records.people, records.bank);
  if (moneyWith(records.bank, entry, undefined, jobTimeZone, said).rows.length === 0) {
    return "";
  }
  const { shown } = query;
  const head =
    '<div class="head has-period part-head"><h2 class="section-title">Dinheiro</h2>' +
    `${periodControl(query, { path: entryPath(entry), kept: [] })}</div>${notValidLine(query)}`;
  if (shown.kind === "nothing") {
    return `<section class="person-part">${head}${chooseDays}</section>`;
  }
  const money = moneyWith(records.bank, entry, shown.kind === "days" ? shown.period : undefined, jobTimeZone, said);
  const listed = money.rows.length === 0 ? noMovement : movementsTable(money.rows, "tudo", movementLine(records));
  return `<section class="person-part">${head}${figures(figuresOf(money), "h3")}${listed}</section>`;
}

/** What each pair of roles in a document is said as. */
const roleWords = (asReceiver: boolean, asPayer: boolean) =>
  asReceiver && asPayer ? "como recebedor e pagador" : asReceiver ? "como recebedor" : "como pagador";

/**
 * The documents read in which the entry is a party, in the order of the list of documents, each a link to its page
 * with what it is, its total and its date when read, and as which party; nothing when there is none.
 */
function documentsPart(records: Records, entry: Someone): string {
  const roles = documentRoles(entry, records.readings);
  const rows = documentsOf(records).flatMap(({ record }) => {
    const role = roles.find((each) => each.file === record.hash);
    if (role === undefined || record.state !== "read") {
      return [];
    }
    const { total, date } = record.reading;
    const facts = [
      total.state === "read" ? amount(total.value) : undefined,
      date.state === "read" ? escapeHtml(formatDay(date.value)) : undefined,
      roleWords(role.asReceiver, role.asPayer),
    ].filter((fact) => fact !== undefined);
    return [
      `<li><a href="${documentPath(record.hash)}"><span class="item">${labelOf(record)}` +
        `<span class="sub">${facts.join(" · ")}</span></span>${icon("right")}</a></li>`,
    ];
  });
  return rows.length === 0 ? "" : part("Documentos", `<ul class="sheet rows">${rows.join("")}</ul>`);
}

/** How many messages the entry has in the chat, and from which day to which, in São Paulo; nothing when none. */
function chatPart(entry: Someone): string {
  const { chat } = seenOf(entry);
  if (chat === undefined) {
    return "";
  }
  const [from, to] = [chat.first, chat.last].map((instant) => formatDay(dayIn(instant, jobTimeZone)));
  const when = from === to ? `em ${from}` : `de ${from} a ${to}`;
  return part(
    "Conversa",
    `<p class="sheet chat-line">${counted(chat.messages, "mensagem", "mensagens")}, ${when}.</p>`,
  );
}

/** A section of an entry's page: its heading, then its content. */
function part(title: string, content: string): string {
  return `<section class="person-part"><h2 class="section-title">${title}</h2>${content}</section>`;
}

/**
 * The name an entry is shown by, as text: a person's, the name the records show, or for one with none, a sender of the
 * chat as `Remetente sem nome` and anything else by its first identifier in words.
 */
function shownName(entry: Someone): string {
  const name = nameOf(entry);
  return name === undefined ? nameless(identifiersIn(entry)[0]) : escapeHtml(name);
}

function nameless(identifier: Identifier | undefined): string {
  return identifier?.kind === "chat-sender" || identifier === undefined
    ? "Remetente sem nome"
    : identifierWords(identifier);
}

/**
 * Whether an entry is the business's own record, a person recorded, not yet one, or may be of more than one person,
 * named.
 */
function statusOf(entry: Someone): string {
  switch (entry.as) {
    case "person":
      return isOwnEntry(entry) ? "você" : "registrada";
    case "unknown":
      return "ainda não registrada";
    case "ambiguous":
      return `pode ser de mais de uma pessoa: ${entry.people.map(({ name }) => escapeHtml(name)).join(", ")}`;
  }
}

/** The words that are not initials: the articles and the conjunction of Portuguese names. */
const linking = /^(da|das|de|do|dos|e)$/i;

/**
 * The circle with an entry's initials, hidden from assistive technology, the name beside it saying who: the first
 * letter or digit of each of the first two words of its name that have one, but for `da`, `das`, `de`, `do`, `dos` and
 * `e`, or `?` when it has none; a person's in one of six quiet tints chosen by their name, one not yet a person
 * drawn dashed.
 */
function avatar(entry: Someone, size: string): string {
  const initials = (nameOf(entry) ?? "")
    .split(/\s/)
    .filter((word) => !linking.test(word))
    .flatMap((word) => word.match(/[\p{L}\p{N}]/u) ?? [])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const tint = entry.as === "person" ? tintOf(entry.person.name) : "unknown";
  return `<span class="av ${tint}${size}" aria-hidden="true">${escapeHtml(initials === "" ? "?" : initials)}</span>`;
}

/** One of six tints, `t1` to `t6`, by a hash of the name, the same for the same name. */
function tintOf(name: string): string {
  let hash = 0;
  for (const character of name) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }
  return `t${1 + (hash % 6)}`;
}

/** A count with the word that agrees with it. */
function counted(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}
