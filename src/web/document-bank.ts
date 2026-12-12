import { appearancesOf } from "../core/appearances.ts";
import type { Movement } from "../core/bank.ts";
import { jobTimeZone } from "../core/days.ts";
import {
  type DocumentPayment,
  documentPayment,
  otherSideOf,
  payingOf,
  paymentProposalOf,
} from "../core/document-payments.ts";
import { nameOf, ownerSaid } from "../core/entries.ts";
import type { Key } from "../core/evidence.ts";
import type { ReadingRecord } from "../core/kept-readings.ts";
import { ownSide } from "../core/ledger.ts";
import { type MoneyRow, moneyMoved } from "../core/money-moved.ts";
import { type Candidate, type NearMovements, nearMovements } from "../core/near-movements.ts";
import type { Outcome } from "../core/outcome.ts";
import { type MovementRefusal, type OtherSide, payees } from "../core/pay.ts";
import type { Proposal } from "../core/proposals.ts";
import { waits } from "../core/waiting.ts";
import type { Records } from "../store/rows.ts";
import { addressCode } from "./address-code.ts";
import { type FormKeys, hiddenField, requestFields } from "./form-fields.ts";
import { formatDay } from "./format.ts";
import { amount, escapeHtml, icon } from "./markup.ts";
import { moneyTable } from "./money-page.ts";
import { entryPath, personPath } from "./people-query.ts";
import { proposalCode, reviewAddress } from "./review-query.ts";

// A document's part of the bank, in Portuguese: while no payment names the document, the bank's movements near it,
// candidates the owner may say one of paid it, each with the button that says so when it can; once one does, the payment,
// its movement and the decision that recorded it. Every text from the records goes through `escapeHtml` and is only ever
// the content of an element; a movement is named in a form by the code of its key, never by its bank id.

/** The place of a document's page where its part of the bank is. */
export const nearPlace = "no-banco";

/** The address of the page of the document whose content is `hash`, escaped for an attribute. */
export function documentPath(hash: string): string {
  return escapeHtml(`/documentos/${hash}`);
}

/** The word of `feito` that says a document was just paid from its page. */
const paidWord = "pago";

/**
 * The address of the page of the document whose content is `hash`, at its part of the bank, saying it was just paid:
 * `feito=pago` and `#no-banco`.
 */
export function paidAddress(hash: string): string {
  return `/documentos/${hash}?feito=${paidWord}#${nearPlace}`;
}

/** Whether `search`, the query of a document's address, says, by its first `feito`, that it was just paid. */
export function paidOf(search: string): boolean {
  return new URLSearchParams(search).get("feito") === paidWord;
}

/** The code that names the movement `key` in a form: the code of the JSON of its source and its transaction. */
export function movementCode(key: Key): string {
  return addressCode(JSON.stringify([key.source, key.transaction]));
}

/**
 * What a document's part of the bank shows besides the records: what its forms carry, whether the address says the
 * document was just paid, and the alert of a payment refused.
 */
export type BankShown = { readonly keys: FormKeys; readonly paid: boolean; readonly alert: string | undefined };

/**
 * The part of the bank of the document `record` of `records`, which the place `#no-banco` points to: first, read as a
 * status, that the payment was just recorded, when the address says so and a payment names the document; the alert,
 * when there is one; then, when a payment of the ledger names the document (`documentPayment`), the payment; else the
 * movements near it, when it has any by its nature. The place is the section's own when nothing is above it, else that
 * of a block holding all. Nothing when there is nothing to show.
 */
export function bankSection(records: Records, record: ReadingRecord, shown: BankShown): string {
  const payment = documentPayment(records.ledger, record.hash);
  const done =
    shown.paid && payment !== undefined
      ? `<div class="done-line" role="status">${icon("done")}<span>Pagamento registrado.</span></div>`
      : "";
  const alert = shown.alert === undefined ? "" : `<p class="alert" role="alert">${shown.alert}</p>`;
  const above = `${done}${alert}`;
  const place = above === "" ? ` id="${nearPlace}"` : "";
  const section =
    payment === undefined ? nearView(records, record, shown.keys, place) : paidView(records, payment, place);
  return above === "" ? section : `<div class="near-part" id="${nearPlace}">${above}${section}</div>`;
}

/**
 * The row of the money page's table of the movement `evidence` names, as `records` keep it, in São Paulo, with what the
 * owner said of the bank (`ownerSaid`); none when there is no evidence or the bank does not keep that movement.
 */
export function movementRow(records: Records, evidence: Key | undefined): MoneyRow | undefined {
  return evidence === undefined
    ? undefined
    : moneyMoved(records.bank, undefined, jobTimeZone, ownerSaid(records.people, records.bank)).rows.find(
        ({ movement }) => movement.source === evidence.source && movement.transaction === evidence.transaction,
      );
}

/**
 * A payment of the document: that it was paid, `Pago`, when the business paid, else received, `Recebido`, on the day in
 * São Paulo of its movement when the bank brings it, to or from the person recorded as the other side, linked to their
 * page, when one is; the movement in the money page's table, with what the owner said of the bank (`ownerSaid`); and a
 * link to the decision that recorded it, when one stands. No candidate and no button. `place` is the attribute of the place, when the section holds it.
 */
function paidView(records: Records, { payment, evidence }: DocumentPayment, place: string): string {
  const out = payment.payer === ownSide;
  const other = records.people.find(({ id }) => id === otherSideOf(payment));
  const row = movementRow(records, evidence);
  const when = row === undefined ? "" : ` em ${formatDay(row.day)}`;
  const whom =
    other === undefined ? "" : `, ${out ? "a" : "de"} <a href="${personPath(other)}">${escapeHtml(other.name)}</a>`;
  const decision = payingOf(records.proposals, payment.id);
  return (
    `<section class="sheet table near"${place}><h2>Pagamento</h2><p class="paid-line">${out ? "Pago" : "Recebido"}${when}` +
    `${whom}.</p>${row === undefined ? "" : moneyTable([{ row, aside: "" }], undefined)}` +
    `${decision === undefined ? "" : `<p class="note"><a href="${reviewAddress(undefined, proposalCode(decision))}">Ver a decisão</a></p>`}` +
    "</section>"
  );
}

/**
 * The movements near the document, none when it has none by its nature (`nearMovements`, looked for by what was
 * registered from it when an item of the ledger has it in its evidence, with what the owner said of the bank): first, when what it was looked for by is not
 * what was read, a line that says so (`unlikeLine`); then the movements of that amount near that day in the money
 * page's table, each with how far its day is from that day and whether its name is the same, never called the payment,
 * then the button that says it paid the document, or why it cannot; or that there is none; then, when the imports did
 * not cover all the days, that part of them was not imported, up to which day when it is the last ones. When the
 * imports covered none of the days and no movement is there, it says only that the bank was not imported, for the date
 * when it was for other days. `place` is the attribute of the place, when the section holds it.
 */
function nearView(records: Records, record: ReadingRecord, keys: FormKeys, place: string): string {
  const near = nearMovements(
    records.bank,
    records.ledger,
    record,
    jobTimeZone,
    ownerSaid(records.people, records.bank),
  );
  if (near === undefined || record.state !== "read") {
    return "";
  }
  const { total, window, candidates, covered, importedTo } = near;
  const between = `de ${amount(total)} entre ${formatDay(window.from)} e ${formatDay(window.to)}`;
  const head = (kind: string) =>
    `<section class="sheet${kind} near"${place}><h2>Movimentos parecidos no banco</h2>${unlikeLine(near)}`;
  const part = covered === "all" ? "" : `<p class="note">${partWords(near)}</p>`;
  if (candidates.length > 0) {
    const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
    const sideOf = payees(records, appearances);
    const choice = ({ row: { movement } }: Candidate) =>
      answerOf(records.proposals, record.hash, movement) ??
      choiceLine(record.hash, movement, sideOf(record.reading, movement), keys);
    return (
      `${head(" table")}<p class="note">Movimentos ${between}. Nenhum foi confirmado como o pagamento deste ` +
      `documento.</p>${moneyTable(
        candidates.map((candidate) => ({
          row: candidate.row,
          aside: `${candidateLine(candidate)}${choice(candidate)}`,
        })),
        undefined,
      )}${part}</section>`
    );
  }
  if (covered === "none") {
    const words =
      importedTo === undefined ? "O banco ainda não foi importado." : "O banco ainda não foi importado para esta data.";
    return `${head("")}<p>${words}</p></section>`;
  }
  return `${head("")}<p>Nenhum movimento ${between} no banco.</p>${part}</section>`;
}

/**
 * What a document was looked for by that is not what was read, as one line in the secondary text, the amount first,
 * then the day, each with what was read or that nothing was: `Pelo valor registrado, R$ 490,00; o lido foi R$ 480,00.`
 * and `Pela data registrada, 15/01/2026; a lida foi 14/01/2026.`. Nothing when both are what was read.
 */
export function unlikeLine({ total, date, unlikeReading }: NearMovements): string {
  const parts = unlikeReading.map((unlike) =>
    unlike.field === "amount"
      ? `Pelo valor registrado, ${amount(total)}; ${unlike.read === undefined ? "nenhum foi lido" : `o lido foi ${amount(unlike.read)}`}.`
      : `Pela data registrada, ${formatDay(date)}; ${unlike.read === undefined ? "nenhuma foi lida" : `a lida foi ${formatDay(unlike.read)}`}.`,
  );
  return parts.length === 0 ? "" : `<p class="note unlike">${parts.join(" ")}</p>`;
}

/**
 * That part of the days near a document was not imported: up to which day the bank was, when the last days of the
 * window are after it; else only that part was not.
 */
function partWords({ window, importedTo }: NearMovements): string {
  return importedTo !== undefined && importedTo < window.to
    ? `O banco foi importado até ${formatDay(importedTo)}: parte deste período ainda não foi importada.`
    : "Parte deste período ainda não foi importada do banco.";
}

/** The line under a candidate's description: how far its day is from the document's, and whether the name is the same. */
export function candidateLine({ daysAfter, sameName }: Candidate): string {
  const days = `${Math.abs(daysAfter)} ${Math.abs(daysAfter) === 1 ? "dia" : "dias"}`;
  const far = daysAfter < 0 ? `${days} antes` : daysAfter > 0 ? `${days} depois` : "no mesmo dia";
  return `<span class="near">${far}${sameName ? ' <span class="tag">mesmo nome</span>' : ""}</span>`;
}

/**
 * Under a candidate, what the owner answered of it, when a proposal of a payment of the document `hash` by `movement`
 * is kept (`paymentProposalOf`), as one muted line with no button: that the question waits in A conferir, linking to it,
 * while it waits; that they said it is not the payment, linking to the decision, once rejected. Nothing for any other
 * state, nor with no such proposal.
 */
function answerOf(proposals: readonly Proposal[], hash: string, movement: Movement): string | undefined {
  const asked = paymentProposalOf(proposals, hash, movement);
  if (asked !== undefined && waits(asked)) {
    return (
      '<span class="pay-note">A pergunta sobre este movimento espera em ' +
      `<a href="${reviewAddress(undefined, proposalCode(asked))}">A conferir</a>.</span>`
    );
  }
  return asked?.state === "rejected"
    ? '<span class="pay-note">Você disse que não é o pagamento. ' +
        `<a href="${reviewAddress(undefined, proposalCode(asked))}">Ver a decisão</a></span>`
    : undefined;
}

/**
 * Under a candidate, what saying it paid the document does, as `side` tells it: when it can, a muted line that it
 * records the other side in Pessoas too, when it does, then the form, of its own, sent to the document's own address at
 * its part of the bank, with the fields every form carries and the code of the movement, whose one button says it; when
 * it cannot, one muted line that says why, with a link where there is somewhere to say who it is.
 */
function choiceLine(
  hash: string,
  movement: Movement,
  side: Outcome<OtherSide, MovementRefusal>,
  keys: FormKeys,
): string {
  if (!side.ok) {
    return `<span class="pay-note">${whyNot(side.refusal, movement)}</span>`;
  }
  const { person, registers } = side.value;
  const also = registers ? `<span class="pay-note">Registra também ${escapeHtml(person.name)} em Pessoas.</span>` : "";
  return (
    `${also}<form class="pay" method="post" action="${documentPath(hash)}#${nearPlace}">${requestFields(keys)}` +
    `${hiddenField("movimento", movementCode(movement))}<button class="btn small">É este o pagamento</button></form>`
  );
}

/**
 * Why a movement cannot be said to have paid the document, in words: it moved between the owner's own accounts; it is a
 * payment already; neither the document nor
 * the bank names the other side; it may be more than one person, linking to it under Pessoas; a question of who is who
 * asks about it, linking to it; or it has no name, linking to its page under Pessoas, where it can be registered.
 */
function whyNot(refusal: MovementRefusal, movement: Movement): string {
  const who = movement.direction === "out" ? "quem recebeu" : "quem pagou";
  switch (refusal.reason) {
    case "own-accounts":
      return "Entre suas contas: não é um pagamento a outra pessoa.";
    case "movement-paid":
      return "Este movimento já está registrado como um pagamento.";
    case "no-other-side":
      return `Nem o documento nem o banco dizem ${who}.`;
    case "ambiguous":
      return (
        `Não dá para saber ${who}: pode ser mais de uma pessoa. ` +
        `<a href="${entryPath(refusal.entry)}">Ver em Pessoas</a>`
      );
    case "asked-in-review": {
      const name = nameOf(refusal.entry);
      const review = `<a href="${reviewAddress(undefined, addressCode(refusal.proposal))}">A conferir</a>`;
      return name === undefined
        ? `Diga antes em ${review} ${who}.`
        : `Diga antes quem é ${escapeHtml(name)} em ${review}.`;
    }
    case "nameless":
      return `Não se sabe o nome de ${who}: <a href="${entryPath(refusal.entry)}">registre em Pessoas</a> antes.`;
  }
}
