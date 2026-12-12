import type { ItemPayment, JobReceipt, JobReceipts } from "../core/job-receipts.ts";
import { type Ledger, ownSide } from "../core/ledger.ts";
import type { Centavos } from "../core/money.ts";
import type { Person } from "../core/people.ts";
import { capitalised, type WorkWord, workSaid } from "../core/profile.ts";
import { type Flow, type JobItems, type JobTotals, jobItems, jobs } from "../core/totals.ts";
import { addressCode } from "./address-code.ts";
import { documentPath, nearPlace } from "./document-bank.ts";
import { formatDay } from "./format.ts";
import { amount, escapeHtml, icon } from "./markup.ts";
import { personPath } from "./people-query.ts";
import { reviewAddress } from "./review-query.ts";
import type { Page } from "./shell.ts";

// The pages of the jobs, in Portuguese, each naming a job by what the business calls a piece of work, in the form its
// sentence needs (`workSaid`): a word of letters, spaces and hyphens only. Everything that comes from the data, a job, a
// supplier or a description, goes through `escapeHtml` before it enters a page, and is only ever the content of an
// element; a job's address holds the code of its name, never the name, and is the same whatever the word.

/** The address of a job's page: `/obras/` and the code of its name. */
export function jobPath(job: string): string {
  return `/obras/${addressCode(job)}`;
}

/**
 * The list of the jobs the ledger knows, at `/obras`, titled with many of `work`, `Obras`, in the order `jobs` gives:
 * each a row that opens its page, with, when it has items, how many and what they add up to; with none, that there is
 * none, `Nenhuma obra ainda.`
 */
export function jobsPage(ledger: Ledger, work: WorkWord): Page {
  const rows = jobs(ledger).map((job) => jobRow(job, jobItems(ledger, job)));
  const listed =
    rows.length === 0
      ? `<p class="sheet empty">${noJobsWords(work)}</p>`
      : `<ul class="sheet rows">${rows.join("")}</ul>`;
  const title = capitalised(work.plural);
  return { title, screen: "jobs", content: `<h1>${title}</h1>${listed}` };
}

/** That the ledger knows no job, of `work`: `Nenhuma obra ainda.`, `Nenhum serviço ainda.` */
export function noJobsWords(work: WorkWord): string {
  return `${capitalised(workSaid(work, "none"))} ainda.`;
}

/** The words of a link to a job's page, of `work`: `Ver na obra`, `Ver no serviço`. */
export function seeInJobWords(work: WorkWord): string {
  return `Ver ${workSaid(work, "in-the")}`;
}

function jobRow(job: string, { items, total }: JobItems): string {
  const line = items.length === 0 ? "" : `<span class="sub">${receipts(items.length)} · ${amount(total)}</span>`;
  return (
    `<li><a href="${jobPath(job)}"><span class="job">${escapeHtml(job)}${line}</span>` + `${icon("right")}</a></li>`
  );
}

/** How many receipts, in words: `1 recibo`, `3 recibos`. */
function receipts(count: number): string {
  return `${count} ${count === 1 ? "recibo" : "recibos"}`;
}

/**
 * What a job's page shows besides its name: what the business received and paid, as the business named sees it or its
 * own side, when anything of the job is recorded for that side; the items recorded for it, with who paid them; the people recorded, by whom a payer is named; how many
 * proposals of an item of it wait for a decision; its section of what was agreed for it, drawn as a person's is, or
 * nothing; and what the business calls a piece of work.
 */
export type JobView = {
  readonly totals: JobTotals | undefined;
  readonly receipts: JobReceipts;
  readonly people: readonly Person[];
  readonly waiting: number;
  readonly agreements: string;
  readonly work: WorkWord;
};

/**
 * A job's page: what the business received, what it paid and the advances to recover, side by side, never added, when
 * there are totals to show; then what was agreed for it, when anything was; then the receipts recorded for the job, with who paid them and what waits counted apart
 * and never in them.
 */
export function jobPage(job: string, { totals, receipts, people, waiting, agreements, work }: JobView): Page {
  return {
    title: job,
    screen: "jobs",
    content:
      `<a class="back" href="/obras">${icon("left")}${capitalised(work.plural)}</a><h1>${escapeHtml(job)}</h1>` +
      `${totals === undefined ? "" : summary(totals)}${agreements}${receiptsSection(receipts, people, waiting, work)}`,
  };
}

/** What the business received, what it paid and the advances to recover, side by side, never added. */
function summary(totals: JobTotals): string {
  const costs = totals.paid.total === 0 ? "Cobertura dos custos ainda não informada." : "Custos registrados até agora.";
  return (
    `<div class="figures"><section class="sheet"><h2>Recebido</h2>${flow(totals.received, "Material reembolsado")}` +
    `</section><section class="sheet"><h2>Pago a fornecedores e equipe</h2>${flow(totals.paid, "Reembolsos pagos")}` +
    `<p class="note">${costs}</p></section>` +
    `<section class="sheet"><h2>Adiantamentos a recuperar</h2>` +
    `<p class="figure">${amount(totals.advancesToRecover)}</p>` +
    `<p class="note">Material que você pagou e ainda não foi reembolsado.</p></section></div>` +
    `<p class="after">Recebido e pago aparecem lado a lado e não são somados em um resultado.</p>`
  );
}

/**
 * The receipts recorded for the job: their total, how many, what of them the business paid, when it paid any, and what
 * they show, then the line of what waits, when any does, then the table; or, with none, a line that says so, then the
 * line of what waits.
 */
function receiptsSection(found: JobReceipts, people: readonly Person[], waiting: number, work: WorkWord): string {
  const { receipts: listed, total, paidByOwnSide } = found;
  const paidLine =
    paidByOwnSide.count === 0
      ? ""
      : `<p class="paid-count">${amount(paidByOwnSide.total)} pagos por você, em ${receipts(paidByOwnSide.count)}</p>`;
  const shown =
    listed.length === 0
      ? `<p class="sheet empty">Nenhum recibo registrado ${workSaid(work, "in-this")} ainda.</p>` +
        waitingLine(waiting, work)
      : `<div class="figures"><div class="sheet figure-sheet"><p class="figure">${amount(total)}</p>` +
        `<p class="count">${receipts(listed.length)}</p>${paidLine}<p class="note">${whoPaidWords(listed, work)}</p>` +
        `</div></div>${waitingLine(waiting, work)}${table(listed, total, people)}`;
  return `<section class="job-items"><h2 class="section-title">Recibos registrados</h2>${shown}</section>`;
}

/**
 * What the receipts show, and what they do not: who paid them, while none has a payment; that those with none do not,
 * when some have and some have not; nothing of it once all have.
 */
function whoPaidWords(listed: readonly JobReceipt[], work: WorkWord): string {
  const shows = `O que os recibos confirmados mostram que foi comprado para ${workSaid(work, "this")}.`;
  const unpaid = listed.filter(({ paid }) => paid === undefined).length;
  if (unpaid === 0) {
    return shows;
  }
  return unpaid === listed.length
    ? `${shows} Não dizem quem pagou.`
    : `${shows} Os recibos sem pagamento ligado não dizem quem pagou.`;
}

/** How many proposals of an item of the job wait for a decision, linking to the items in A conferir; none at zero. */
function waitingLine(waiting: number, work: WorkWord): string {
  if (waiting === 0) {
    return "";
  }
  return (
    `<p class="line warn">${icon("clock")}${waitingWords(waiting, work)} ` +
    `<a href="${reviewAddress("items")}">Ver em A conferir</a></p>`
  );
}

/**
 * How many receipts read for a job wait for a decision, in words, of `work`: `1 recibo lido desta obra espera sua
 * decisão.`, `3 recibos lidos deste serviço esperam sua decisão.`
 */
export function waitingWords(waiting: number, work: WorkWord): string {
  const of = workSaid(work, "of-this");
  return waiting === 1
    ? `1 recibo lido ${of} espera sua decisão.`
    : `${waiting} recibos lidos ${of} esperam sua decisão.`;
}

/**
 * The items as a ruled table, in the order given, with the foot row of their total. The table says the role of each of
 * its parts, so that it is still read as a table on a phone, where its rows are drawn stacked.
 */
function table(listed: readonly JobReceipt[], total: Centavos, people: readonly Person[]): string {
  return (
    '<div class="sheet table"><table class="items" role="table"><thead role="rowgroup"><tr role="row">' +
    '<th role="columnheader">Data</th><th role="columnheader">Fornecedor</th><th role="columnheader">Descrição</th>' +
    '<th class="num" role="columnheader">Valor</th>' +
    '<th role="columnheader"><span class="sr-only">Documentos</span></th></tr></thead>' +
    `<tbody role="rowgroup">${listed.map((each) => row(each, people)).join("")}</tbody>` +
    `<tfoot role="rowgroup"><tr role="row"><td colspan="3" role="cell">Total, ${receipts(listed.length)}</td>` +
    `<td class="num" role="cell">${amount(total)}</td><td role="cell"></td></tr></tfoot></table></div>`
  );
}

const dash = '<span class="muted">—</span>';

/**
 * An item: its day, its supplier, each or a dash, what it is with under it who paid it, when a payment names one of its
 * documents, its amount, and a link to each of its documents.
 */
function row({ item, paid }: JobReceipt, people: readonly Person[]): string {
  const { day, supplierName, description, amount: value, evidence } = item;
  const links = evidence.map(
    (hash, index) => `<a href="${documentPath(hash)}">Ver documento${index === 0 ? "" : ` ${index + 1}`}</a>`,
  );
  return (
    `<tr role="row"><td class="date" role="cell">${day === undefined ? dash : formatDay(day)}</td>` +
    `<td class="who" role="cell">${supplierName === undefined ? dash : escapeHtml(supplierName)}</td>` +
    `<td class="desc" role="cell">${escapeHtml(description)}${paid === undefined ? "" : paidBy(paid, people)}</td>` +
    `<td class="num" role="cell">${amount(value)}</td><td class="docs" role="cell">${links.join(" ")}</td></tr>`
  );
}

/**
 * Who paid an item, a fact with the check mark: `Pago por você`, when the business's own side paid it, `Pago por` and
 * the person recorded as its payer, linked to their page, else `Pago` alone; then `em` the day of its movement, when
 * there is one. The words link to the section of the bank of the document the payment names, unless a person's name
 * does.
 */
function paidBy({ payment, document, day }: ItemPayment, people: readonly Person[]): string {
  const when = day === undefined ? "" : ` em ${formatDay(day)}`;
  const payer = people.find(({ id }) => id === payment.payer);
  const to = (words: string) => `<a href="${documentPath(document)}#${nearPlace}">${words}</a>`;
  const said =
    payment.payer === ownSide
      ? to(`Pago por você${when}`)
      : payer === undefined
        ? to(`Pago${when}`)
        : `Pago por <a href="${personPath(payer)}">${escapeHtml(payer.name)}</a>${when}`;
  return `<span class="paid">${icon("done")}${said}</span>`;
}

/** The page for an address the application does not know, which belongs to no screen. */
export function notFoundPage(): Page {
  return { title: "Página não encontrada", screen: undefined, content: "<h1>Página não encontrada</h1>" };
}

/** A flow's total, then each part that has an amount, then how much of it rests on a statement alone. */
function flow(amounts: Flow, reimbursements: string): string {
  const parts: readonly (readonly [string, Centavos])[] = [
    ["Empreitada", amounts.contract],
    ["Serviços", amounts.service],
    [reimbursements, amounts.reimbursement],
    ["A identificar", amounts.toIdentify],
  ];
  const shown = parts
    .filter(([, value]) => value !== 0)
    .map(([label, value]) => `<div><dt>${label}</dt><dd>${amount(value)}</dd></div>`);
  const declared =
    amounts.declared === 0
      ? ""
      : `<p class="note">Dos quais ${amount(amounts.declared)} informados por você, sem confirmação do banco.</p>`;
  return `<p class="figure">${amount(amounts.total)}</p><dl class="parts">${shown.join("")}</dl>${declared}`;
}
