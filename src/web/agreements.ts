import { knownJobs } from "../core/item-corrections.ts";
import { type Obligation, openBalance, ownSide } from "../core/ledger.ts";
import { centavos } from "../core/money.ts";
import type { Person } from "../core/people.ts";
import type { Records } from "../store/rows.ts";
import { type Agreeing, agreeAction, payerField, payerValues } from "./agreement-fields.ts";
import { correctionField, jobList } from "./correction-form.ts";
import { type FormKeys, requestFields } from "./form-fields.ts";
import { amount, escapeHtml, icon } from "./markup.ts";
import { jobPath } from "./pages.ts";
import { personPath } from "./people-query.ts";
import { owedWords, reais } from "./review-questions.ts";

// Combinados, in Portuguese: on a recorded person's page, what was agreed with them, each agreement with how much of it
// was paid as the ledger says, and the form that says a new one; on a job's page, what was agreed for it, each with whom. Every job goes through `escapeHtml`, and is only ever
// the content of an element or the value of a field; a job's address holds the code of its name.

/**
 * The section `Combinados` of the page of `person`, recorded: the obligations of the ledger between them and the
 * business's own side, the newest first, as a ruled sheet, or the line that says there is none; then the disclosure
 * `Novo combinado`, closed unless `agreeing` says what was typed in its form that could not be taken. Its form is sent
 * to `path`, the person's own address, with the hidden fields of every form (`keys`).
 */
export function agreementsPart(
  records: Records,
  person: Person,
  path: string,
  keys: FormKeys,
  agreeing: Agreeing | undefined,
): string {
  const agreed = records.ledger.obligations
    .filter(
      ({ debtor, creditor }) =>
        (debtor === person.id && creditor === ownSide) || (debtor === ownSide && creditor === person.id),
    )
    .toReversed();
  const listed =
    agreed.length === 0
      ? '<p class="sheet empty">Nenhum combinado com esta pessoa.</p>'
      : `<ul class="sheet agreements">${agreed.map((each) => row(records, each, jobLink(each))).join("")}</ul>`;
  return (
    `<section class="person-part"><h2 class="section-title">Combinados</h2>${listed}` +
    `${agreeForm(records, path, keys, agreeing)}</section>`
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
        `${agreed.map((each) => row(records, each, withWhom(records, each))).join("")}</ul></section>`;
}

/** The job of an agreement on a person's page, a link to the job's page. */
const jobLink = ({ job }: Obligation) => `<a class="agreed-job" href="${jobPath(job)}">${escapeHtml(job)}</a>`;

/**
 * With whom an agreement on a job's page is: `com` and the person recorded under the id of its side that is not the
 * business's own, their name a link to their page; or, when nobody recorded has that id, `com alguém que não está
 * registrado`, never the id.
 */
function withWhom(records: Records, { debtor, creditor }: Obligation): string {
  const other = debtor === ownSide ? creditor : debtor;
  const person = records.people.find(({ id }) => id === other);
  return person === undefined
    ? '<span class="agreed-with">com alguém que não está registrado</span>'
    : `<span class="agreed-with">com <a href="${personPath(person)}">${escapeHtml(person.name)}</a></span>`;
}

/**
 * An agreement as a row: its tag, `A receber` when the other side owes the business and `A pagar` when the business
 * owes them; its amount; `what` it is, its job on a person's page and with whom on a job's; and under them what was paid
 * of it, by the allocations in force, and what is left (`openBalance`), or that nothing is.
 */
function row(records: Records, obligation: Obligation, what: string): string {
  const open = openBalance(records.ledger, obligation);
  const out = obligation.debtor === ownSide;
  const paid = `${out ? "Pago" : "Recebido"} ${reais(centavos(obligation.amount - open))}`;
  const left = open === 0 ? "Quitado" : `falta ${reais(open)}`;
  return (
    `<li class="agreement"><span class="tag ${out ? "owe" : "due"}">${owedWords({ obligation })}</span>` +
    `<span class="agreed">${amount(obligation.amount)}</span>${what}` +
    `<span class="progress">${paid} · ${left}</span></li>`
  );
}

/** What each choice of who pays says beside its button, in the order the form draws them. */
const payerLabels = [
  ["person", "Esta pessoa paga a você"],
  ["own-side", "Você paga a esta pessoa"],
] as const;

/**
 * The disclosure `Novo combinado`, in the shared look of a disclosure, open when `agreeing` says what was typed, holding
 * the form sent to `path` with the hidden fields of every form: who pays, two required choices in a group under its
 * legend, neither chosen at first; the amount and the job, side by side where there is room, as the correction of an
 * item draws them, the job offering the jobs known (`knownJobs`); each holding what was chosen and typed, and each that
 * cannot be taken marked, with the line that says why under it; and the primary button, which sends `acao=combinar`.
 */
function agreeForm(records: Records, path: string, keys: FormKeys, agreeing: Agreeing | undefined): string {
  const typed = agreeing?.typed ?? { payer: undefined, amount: "", job: "" };
  const faulty = (field: "payer" | "amount" | "job") => agreeing?.faults.includes(field) ?? false;
  const fault = faulty("payer") ? ' aria-invalid="true" aria-describedby="quem-erro"' : "";
  const choices = payerLabels.map(
    ([payer, label]) =>
      `<label class="choice"><input type="radio" name="${payerField}" value="${payerValues[payer]}" required` +
      `${typed.payer === payer ? " checked" : ""}>${label}</label>`,
  );
  const line = faulty("payer") ? '<p class="field-error" id="quem-erro">Escolha quem paga.</p>' : "";
  return (
    `<details class="disclosure agree"${agreeing === undefined ? "" : " open"}><summary>${icon("right")}` +
    `Novo combinado</summary><form class="disclosed agree-form" method="post" action="${path}">${requestFields(keys)}` +
    `<fieldset class="choices" role="radiogroup"${fault}><legend>Quem paga</legend>${choices.join("")}${line}` +
    `</fieldset><div class="pair">${correctionField("amount", typed.amount, faulty("amount"))}` +
    `${correctionField("job", typed.job, faulty("job"), jobList(knownJobs(records.ledger, records.proposals)))}</div>` +
    `<button class="btn primary" name="acao" value="${agreeAction}">Registrar o combinado</button></form></details>`
  );
}
