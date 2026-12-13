import { type Obligation, openBalance, ownSide } from "../core/ledger.ts";
import { type Centavos, centavos } from "../core/money.ts";
import { capitalised, shapes } from "../core/profile.ts";
import { lastApplied } from "../core/proposals.ts";
import type { Records } from "../store/rows.ts";
import { addressCode, coded } from "./address-code.ts";
import { allocatedPayments, jobLink, paymentLine, reimbursedItem, withWhom } from "./agreements.ts";
import type { FormKeys } from "./form-fields.ts";
import { formatDay } from "./format.ts";
import { amount, escapeHtml, icon } from "./markup.ts";
import { packSection } from "./pack.ts";
import { proposalCode, reviewAddress } from "./review-query.ts";
import { owedWords, reais } from "./review-questions.ts";
import { scheduleOf } from "./schedule.ts";
import { shapeFilter } from "./shape-filter.ts";
import type { Page } from "./shell.ts";
import { stageCosts } from "./stage-costs.ts";

const receive = "/combinados";
const pay = "/combinados?lado=pagar";
function shape(o: Obligation) {
  const p = o.plan;
  if (!p) return '<span class="tag">Único</span>';
  const count = p.shape === "pack" ? ` · ${p.count} unidades` : p.count === 1 ? "" : ` · ${p.part}/${p.count}`;
  return `<span class="tag">${shapes[p.shape]}${count}</span>`;
}

/** Combinados on one side of the ledger, newest first, with the count on both sides. */
export function agreementList(records: Records, query: string, today: string): Page {
  const out = new URLSearchParams(query).get("lado") === "pagar";
  const { matches, filters, receive, pay } = shapeFilter(records.profile, query, out);
  const charges = records.ledger.obligations.filter(matches);
  const incoming = charges.filter(({ creditor }) => creditor === ownSide);
  const outgoing = charges.filter(({ debtor }) => debtor === ownSide);
  const agreements = out ? outgoing : incoming;
  const current = ' aria-current="true"';
  const listed =
    agreements.length === 0
      ? `<p class="sheet empty">Nenhum combinado ${out ? "a pagar" : "a receber"}. Para registrar um, escolha a pessoa em <a href="/pessoas">Pessoas</a>.</p>`
      : table(records, agreements.toReversed(), out, today);
  return {
    title: "Combinados",
    screen: "agreements",
    content:
      '<div class="head"><h1>Combinados</h1><a class="btn primary" href="/combinados?novo=1">Novo combinado</a></div>' +
      (records.profile.settings === undefined
        ? '<p class="lead">Tudo o que foi combinado com clientes e fornecedores.</p>'
        : `<p class="lead">A receber de cada ${escapeHtml(records.profile.settings.client)} e a pagar a fornecedores.</p>`) +
      '<div class="chips" role="group" aria-label="Filtrar combinados">' +
      `<a href="${receive}"${out ? "" : current}>A receber<span class="n">${incoming.length}</span></a>` +
      `<a href="${pay}"${out ? current : ""}>A pagar<span class="n">${outgoing.length}</span></a></div>` +
      filters +
      listed,
  };
}

function table(records: Records, agreements: readonly Obligation[], out: boolean, today: string): string {
  return (
    '<div class="sheet table"><table class="deals" role="table"><thead role="rowgroup"><tr role="row">' +
    '<th role="columnheader">Combinado</th><th role="columnheader">Pessoa</th>' +
    `<th role="columnheader">${out ? "Pago" : "Recebido"}</th>` +
    '<th role="columnheader" class="num">Em aberto</th><th role="columnheader">Situação</th></tr></thead>' +
    `<tbody role="rowgroup">${agreements.map((each) => row(records, each, today)).join("")}</tbody></table></div>`
  );
}

function row(records: Records, obligation: Obligation, today: string): string {
  const { paid, open, bar, status } = progress(records, obligation, today);
  const path = `${receive}/${addressCode(obligation.id)}`;
  return (
    `<tr role="row"><td role="cell"><a class="deal-name" href="${path}">${escapeHtml(obligation.job)}</a>` +
    `${shape(obligation)}${reimbursedItem(records, obligation)}</td><td role="cell">${withWhom(records, obligation)}</td>` +
    `<td role="cell" class="paid-part">${reais(paid)} de ${reais(obligation.amount)}${bar}</td>` +
    `<td role="cell" class="num">${amount(open)}</td><td role="cell">${status}</td></tr>`
  );
}

/** The amounts alongside the bar already say all that it shows. */
function progress(records: Records, obligation: Obligation, today: string) {
  const open = openBalance(records.ledger, obligation);
  const paid = centavos(obligation.amount - open);
  const due = obligation.plan?.due;
  const status = open === 0 ? "Quitado" : due ? maturity(due, today) : paid === 0 ? "Em aberto" : "Parcial";
  const bar = `<progress aria-hidden="true" max="${obligation.amount}" value="${paid}"></progress>`;
  return { paid, open, status, bar };
}

/** One agreement of the business, reached by the code of its id. */
export function agreementPage(records: Records, code: string, today: string, keys: FormKeys): Page | undefined {
  const obligation = coded(records.ledger.obligations, code, ({ id }) => id);
  if (obligation === undefined || (obligation.creditor !== ownSide && obligation.debtor !== ownSide)) {
    return undefined;
  }
  const out = obligation.debtor === ownSide;
  const { paid, open, bar, status } = progress(records, obligation, today);
  return {
    title: `${obligation.job} · Combinados`,
    screen: "agreements",
    content:
      `<a class="back" href="${out ? pay : receive}">${icon("left")}Combinados</a><h1>${escapeHtml(obligation.job)}</h1>` +
      `<p class="lead deal-about">${shape(obligation)} ${owedWords({ obligation })} ${withWhom(records, obligation)}${reimbursedItem(records, obligation)}</p>` +
      `<div class="figures">${figure("Combinado", obligation.amount)}${figure(out ? "Pago" : "Recebido", paid)}` +
      `${figure("Em aberto", open)}</div><p class="deal-state">${status}${bar}</p>` +
      packSection(obligation, keys) +
      stageCosts(records, obligation) +
      scheduleOf(records, obligation, today) +
      `<section class="sheet deal-payments"><h2>Pagamentos</h2>${payments(records, obligation)}</section>` +
      `<p class="after">${capitalised(records.profile.work.singular)} · ${jobLink(obligation)}</p>`,
  };
}

function figure(label: string, value: Centavos): string {
  return `<section class="sheet"><h2>${label}</h2><p class="figure">${amount(value)}</p></section>`;
}

function payments(records: Records, obligation: Obligation): string {
  const lines = allocatedPayments(records, obligation).map(({ payment, allocation }) => {
    const proposal = records.proposals.find((each) =>
      lastApplied(each).some((change) => change.kind === "allocate" && change.allocation.id === allocation.id),
    );
    const link =
      proposal === undefined
        ? ""
        : ` · <a href="${reviewAddress("decided", proposalCode(proposal))}">Ver a decisão</a>`;
    return `<li>${paymentLine(records, payment, allocation.amount)}${link}</li>`;
  });
  return lines.length === 0
    ? '<p class="muted">Nenhum pagamento ligado a este combinado.</p>'
    : `<ul class="settled-lines">${lines.join("")}</ul>`;
}

function maturity(due: string, today: string) {
  switch (Math.sign(due.localeCompare(today))) {
    case 0:
      return "Vence hoje";
    case -1:
      return `Vencido em ${formatDay(due)}`;
    default:
      return `Vence em ${formatDay(due)}`;
  }
}
