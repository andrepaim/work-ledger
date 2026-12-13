import { agreementsWith, maySettle, type Payer, settlementProposalOf } from "../core/agreements.ts";
import { jobTimeZone } from "../core/days.ts";
import { paidDocuments, paymentDay } from "../core/document-payments.ts";
import { knownJobs } from "../core/item-corrections.ts";
import { activeAllocations, available, type Obligation, openBalance, ownSide, type Payment } from "../core/ledger.ts";
import { type Centavos, centavos } from "../core/money.ts";
import type { Person } from "../core/people.ts";
import { waits } from "../core/waiting.ts";
import type { Records } from "../store/rows.ts";
import { addressCode } from "./address-code.ts";
import {
  type Agreeing,
  type AgreementField,
  agreeAction,
  payerField,
  payerValues,
  settleAction,
  settleFields,
} from "./agreement-fields.ts";
import { correctionField, jobList } from "./correction-form.ts";
import { paidDocumentName } from "./document-pages.ts";
import { type FormKeys, hiddenField, requestFields } from "./form-fields.ts";
import { formatDay, formatPlan } from "./format.ts";
import { amount, escapeHtml, icon } from "./markup.ts";
import { jobPath } from "./pages.ts";
import { personPath } from "./people-query.ts";
import { proposalCode, reviewAddress } from "./review-query.ts";
import { owedWords, reais } from "./review-questions.ts";

// Combinados, in Portuguese: on a recorded person's page, what was agreed with them, each agreement with how much of it
// was paid as the ledger says, the payments put towards it, the payments recorded with the person that may be of it,
// each with the button that says it is, and the form that says a new one; on a job's page, what was agreed for it, each
// with whom. Every job goes through `escapeHtml`, and is only ever the content of an element or the value of a field; a
// job's address holds the code of its name, and an agreement and a payment are named in a form by the codes of their
// ids, never by the ids.

/**
 * The section `Combinados` of the page of `person`, recorded: the obligations of the ledger between them and the
 * business's own side (`agreementsWith`), the newest first, as a ruled sheet, each with the payments put towards it and
 * those that may be of it (`settlementLines`), or the line that says there is none; then the disclosure `Novo
 * combinado`, closed unless `agreeing` says what was typed in its form that could not be taken. Its forms are sent to
 * `path`, the person's own address, with the hidden fields of every form (`keys`).
 */
export function agreementsPart(
  records: Records,
  person: Person,
  path: string,
  keys: FormKeys,
  agreeing: Agreeing | undefined,
): string {
  const agreed = agreementsWith(records.ledger, person.id).toReversed();
  const rows = agreed.map((each) => row(records, each, jobLink(each), settlementLines(records, each, path, keys)));
  const listed =
    agreed.length === 0
      ? '<p class="sheet empty">Nenhum combinado com esta pessoa.</p>'
      : `<ul class="sheet agreements">${rows.join("")}</ul>`;
  return (
    `<section class="person-part"><h2 class="section-title">Combinados</h2>${listed}` +
    `${agreeForm(records, path, keys, agreeing?.cash === undefined ? agreeing : undefined)}</section>` +
    cashSection(records, person, path, keys, agreed, agreeing?.cash === undefined ? undefined : agreeing)
  );
}

/**
 * The section `Combinados` of the page of `job`: the obligations of the ledger for it between the business's own side
 * and someone else, the newest first, as a ruled sheet, each saying with whom; nothing when the job has none. It holds
 * no form.
 */
export function jobAgreementsPart(records: Records, job: string): string {
  const agreed = records.ledger.obligations
    .filter((each) => each.job === job && (each.debtor === ownSide || each.creditor === ownSide))
    .toReversed();
  return agreed.length === 0
    ? ""
    : `<section class="job-agreements"><h2 class="section-title">Combinados</h2><ul class="sheet agreements">` +
        `${agreed.map((each) => row(records, each, withWhom(records, each), "")).join("")}</ul></section>`;
}

/** The job of an agreement on a person's page, a link to the job's page. */
export const jobLink = ({ job }: Obligation) => `<a class="agreed-job" href="${jobPath(job)}">${escapeHtml(job)}</a>`;

/**
 * With whom an agreement on a job's page is: `com` and the person recorded under the id of its side that is not the
 * business's own, their name a link to their page; or, when nobody recorded has that id, `com alguém que não está
 * registrado`, never the id.
 */
export function withWhom(records: Records, { debtor, creditor }: Obligation): string {
  const other = debtor === ownSide ? creditor : debtor;
  const person = records.people.find(({ id }) => id === other);
  return person === undefined
    ? '<span class="agreed-with">com alguém que não está registrado</span>'
    : `<span class="agreed-with">com <a href="${personPath(person)}">${escapeHtml(person.name)}</a></span>`;
}

/** Keep the same identifying terms beside a payment offer and inside the cash selector. */
export function terms({ plan }: Obligation): string {
  return plan ? ` · ${formatPlan(plan)} · vencimento ${formatDay(plan.due)}` : "";
}

/**
 * An agreement as a row: its tag, `A receber` when the other side owes the business and `A pagar` when the business
 * owes them; its amount; `what` it is, its job on a person's page and with whom on a job's; for a reimbursement, the
 * description of its item, as the ledger keeps it, in the secondary look; under them what was paid of it, by the
 * allocations in force, and what is left (`openBalance`), or that nothing is; and then `below`.
 */
function row(records: Records, obligation: Obligation, what: string, below: string): string {
  const open = openBalance(records.ledger, obligation);
  const out = obligation.debtor === ownSide;
  const paid = `${out ? "Pago" : "Recebido"} ${reais(centavos(obligation.amount - open))}`;
  const left = open === 0 ? "Quitado" : `falta ${reais(open)}`;
  return (
    `<li class="agreement"><span class="tag ${out ? "owe" : "due"}">${owedWords({ obligation })}</span>` +
    `<span class="agreed">${amount(obligation.amount)}</span>${what}${reimbursedItem(records, obligation)}` +
    `<span class="progress">${paid} · ${left}${terms(obligation)}</span>${below}</li>`
  );
}

/**
 * The item of a reimbursement, in a row of Combinados: `reembolso de` and its description, as the ledger keeps the item
 * it points at, in the secondary look; nothing for any other obligation. The ledger holds the item of every
 * reimbursement it holds.
 */
export function reimbursedItem(records: Records, { purpose }: Obligation): string {
  const item =
    purpose.kind === "reimbursement" ? records.ledger.items.find(({ id }) => id === purpose.item) : undefined;
  return item === undefined ? "" : `<span class="agreed-what">reembolso de ${escapeHtml(item.description)}</span>`;
}

/** Active shares of payments towards this obligation, in payment order, then allocation order. */
export function allocatedPayments({ ledger }: Records, obligation: Obligation) {
  const put = activeAllocations(ledger).filter((each) => each.obligation === obligation.id);
  return ledger.payments.flatMap((payment) =>
    put.filter((each) => each.payment === payment.id).map((allocation) => ({ payment, allocation })),
  );
}

/**
 * Under an agreement on a person's page: the payments put towards it, by the allocations in force that name it, in the
 * ledger's order of the payments and then of the allocations, each one quiet line (`paymentLine`) of the amount put
 * towards it; then, when any payment of the ledger
 * may be of it (`maySettle`), in the ledger's order, a closed disclosure that says how many, holding a line of each, of
 * the amount it has available, and what may be done of it (`settleChoice`). Nothing of either when there is none.
 */
function settlementLines(records: Records, obligation: Obligation, path: string, keys: FormKeys): string {
  const { ledger } = records;
  const putLines = allocatedPayments(records, obligation).map(
    ({ payment, allocation }) => `<li>${paymentLine(records, payment, allocation.amount)}</li>`,
  );
  const offered = ledger.payments.filter((payment) => maySettle(ledger, payment, obligation));
  const offeredLines = offered.map(
    (payment) =>
      `<li><span class="offered-what">${paymentLine(records, payment, available(ledger, payment))}</span>` +
      `${settleChoice(records, payment, obligation, path, keys)}</li>`,
  );
  const said =
    offered.length === 1
      ? "1 pagamento pode ser deste combinado"
      : `${offered.length} pagamentos podem ser deste combinado`;
  return (
    `${putLines.length === 0 ? "" : `<ul class="settled-lines">${putLines.join("")}</ul>`}` +
    `${
      offeredLines.length === 0
        ? ""
        : `<details class="disclosure offered"><summary>${icon("right")}${said}</summary>` +
          `<ul class="offered-lines">${offeredLines.join("")}</ul></details>`
    }`
  );
}

/**
 * A payment as one line under an agreement, given `part`, the amount of it the line is about: the day of its movement
 * (`paymentDay`), when it has one; `part`, followed, when it is not the payment's amount, by `de um pagamento de` and
 * that amount; and each of its documents as the line of what a movement pays names them (`paidDocumentName`), in its
 * order; the parts apart by a middle dot.
 */
export function paymentLine(records: Records, payment: Payment, part: Centavos): string {
  const day = paymentDay(records.ledger, records.bank, payment.id, jobTimeZone);
  const whole = part === payment.amount ? "" : ` de um pagamento de ${reais(payment.amount)}`;
  const documents = paidDocuments(records.ledger, records.readings, payment).map(paidDocumentName);
  return [
    ...(day === undefined ? [] : [formatDay(day)]),
    `${reais(part)}${whole}`,
    ...(payment.statedDay === undefined ? [] : ["em dinheiro"]),
    ...documents,
  ].join(" · ");
}

/**
 * What may be done of a payment that may be of an agreement, as the document's page does of a movement near it: when a
 * proposal that says the payment is of that agreement waits (`settlementProposalOf`), one muted line that its question
 * waits in A conferir, linking to it; when the owner refused it, one muted line that they said it is not, linking to the
 * decision; else a form of its own, sent to `path`, the person's own address, with the hidden fields of every form and
 * the codes of the agreement's id and the payment's, whose one secondary button, `É deste combinado`, sends
 * `acao=quitar`.
 */
function settleChoice(
  records: Records,
  payment: Payment,
  obligation: Obligation,
  path: string,
  keys: FormKeys,
): string {
  const asked = settlementProposalOf(records.proposals, payment.id, obligation.id);
  if (asked !== undefined && waits(asked)) {
    const question = reviewAddress(undefined, proposalCode(asked));
    return `<span class="pay-note">A pergunta sobre este pagamento espera em <a href="${question}">A conferir</a>.</span>`;
  }
  if (asked?.state === "rejected") {
    const decision = reviewAddress(undefined, proposalCode(asked));
    return `<span class="pay-note">Você disse que não é deste combinado. <a href="${decision}">Ver a decisão</a></span>`;
  }
  return (
    `<form class="settle" method="post" action="${path}">${requestFields(keys)}` +
    `${hiddenField(settleFields.agreement, addressCode(obligation.id))}` +
    `${hiddenField(settleFields.payment, addressCode(payment.id))}` +
    `<button class="btn small" name="acao" value="${settleAction}">É deste combinado</button></form>`
  );
}

/** What each choice of who pays says beside its button on a person's page. */
const payerLabels: Readonly<Record<Payer, string>> = {
  person: "Esta pessoa paga a você",
  "own-side": "Você paga a esta pessoa",
};

/**
 * The disclosure `Novo combinado`, in the shared look of a disclosure, open when `agreeing` says what was typed, holding
 * the form sent to `path` with the hidden fields of every form, its fields (`agreementFields`) and the primary button,
 * which sends `acao=combinar`.
 */
function agreeForm(records: Records, path: string, keys: FormKeys, agreeing: Agreeing | undefined): string {
  const typed = agreeing?.typed ?? { payer: undefined, amount: "", job: "" };
  return (
    `<details class="disclosure agree"${agreeing === undefined ? "" : " open"}><summary>${icon("right")}` +
    `Novo combinado</summary><form class="disclosed agree-form" method="post" action="${path}">${requestFields(keys)}` +
    `${agreementFields(records, { typed, faults: agreeing?.faults ?? [] }, payerLabels)}` +
    `<button class="btn primary" name="acao" value="${agreeAction}">Registrar o combinado</button></form></details>`
  );
}

/**
 * The fields of a form that says an agreement, holding what `agreeing` says was chosen and typed: who pays, two required
 * choices in a group under its legend, each saying what `labels` gives it, the one chosen checked, none at first; the
 * amount and the job, side by side where there is room, as the correction of an item draws them, the job offering the
 * jobs known (`knownJobs`) and named by what the profile calls a piece of work; each that cannot be taken marked, with
 * the line that says why under it.
 */
export function agreementFields(
  records: Records,
  agreeing: Agreeing,
  labels: Readonly<Record<Payer, string>>,
  prefix = "",
): string {
  const { typed, faults } = agreeing;
  const faulty = (field: AgreementField) => faults.includes(field);
  const fault = faulty("payer") ? ` aria-invalid="true" aria-describedby="${prefix}quem-erro"` : "";
  const choices = payers.map(
    (payer) =>
      `<label class="choice"><input type="radio" name="${payerField}" value="${payerValues[payer]}" required` +
      `${typed.payer === payer ? " checked" : ""}>${labels[payer]}</label>`,
  );
  const line = faulty("payer") ? `<p class="field-error" id="${prefix}quem-erro">Escolha quem paga.</p>` : "";
  const { work } = records.profile;
  const known = knownJobs(records.ledger, records.proposals);
  return (
    `<fieldset class="choices" role="radiogroup"${fault}><legend>${prefix === "" ? "Quem paga" : "Quem pagou"}</legend>${choices.join("")}${line}` +
    `</fieldset><div class="pair">${correctionField("amount", { value: typed.amount, faulty: faulty("amount"), work }, "", prefix)}` +
    `${correctionField("job", { value: typed.job, faulty: faulty("job"), work }, prefix === "" ? jobList(known) : "", prefix)}</div>`
  );
}

/** Who may pay in an agreement, in the order the form draws the choices. */
const payers = ["person", "own-side"] as const satisfies readonly Payer[];

/** Only declared cash appears here. The person's regular money figures continue to show bank movements. */
function cashSection(
  records: Records,
  person: Person,
  path: string,
  keys: FormKeys,
  agreements: readonly Obligation[],
  correction: Agreeing | undefined,
): string {
  const { ledger } = records;
  const payments = ledger.payments.toReversed().flatMap(({ statedDay, payer, receiver, job, amount: value }) => {
    if (statedDay === undefined || (payer !== person.id && receiver !== person.id)) {
      return [];
    }
    return [
      `<li><span class="who">${payer === ownSide ? "Paguei" : "Recebi"} · ${escapeHtml(job ?? "sem trabalho definido")}</span>` +
        `<span class="amount">${amount(value)}</span><span class="date">${formatDay(statedDay)}</span>` +
        '<span class="badge-cell">Informado por você</span></li>',
    ];
  });
  const listed = payments.length === 0 ? "" : `<ul class="sheet latest">${payments.join("")}</ul>`;
  const fields = correction ?? { typed: { payer: undefined, amount: "", job: "" }, faults: [] };
  const cash = fields.cash;
  const options = agreements
    .filter((each) => openBalance(ledger, each) > 0)
    .map((each) => {
      const code = addressCode(each.id);
      const side = each.debtor === ownSide ? "Pagar" : "Receber";
      return `<option value="${code}"${cash?.agreement === code ? " selected" : ""}>${side} · ${escapeHtml(each.job)}${terms(each)} · ${reais(openBalance(ledger, each))}</option>`;
    });
  const link =
    options.length === 0
      ? hiddenField("combinado", "")
      : '<div class="field"><label for="combinado">Combinado (opcional)</label>' +
        '<select class="input" id="combinado" name="combinado"><option value="">Sem vínculo</option>' +
        `${options.join("")}</select><p class="note">Só o saldo em aberto será abatido.</p></div>`;
  const invalid = cash?.badDay ? ' aria-invalid="true" aria-describedby="data-erro"' : "";
  const message = cash?.badDay ? '<p class="field-error" id="data-erro">Informe uma data válida.</p>' : "";
  return (
    '<section class="person-part"><h2 class="section-title">Em dinheiro</h2>' +
    listed +
    `<details class="disclosure agree"${cash === undefined ? "" : " open"}><summary>${icon("right")}Registrar em dinheiro</summary>` +
    `<form class="disclosed agree-form" method="post" action="${path}">${requestFields(keys)}` +
    '<p class="note">Use para dinheiro em espécie. O valor entra na conta do trabalho sem confirmação do banco.</p>' +
    agreementFields(
      records,
      fields,
      { person: "Recebi desta pessoa", "own-side": "Paguei a esta pessoa" },
      "dinheiro-",
    ) +
    '<div class="pair"><div class="field"><label for="data">Data</label>' +
    `<input class="input" type="date" id="data" name="data" required value="${escapeHtml(cash?.day ?? "")}"${invalid}>${message}</div>${link}</div>` +
    '<button class="btn primary" name="acao" value="dinheiro">Registrar pagamento em dinheiro</button></form></details></section>'
  );
}
