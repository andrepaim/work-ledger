import { jobTimeZone } from "../core/days.ts";
import { paymentDay } from "../core/document-payments.ts";
import { type Obligation, openBalance, ownSide } from "../core/ledger.ts";
import { type Centavos, centavos, sum } from "../core/money.ts";
import type { Plan } from "../core/plan.ts";
import type { Records } from "../store/rows.ts";
import { addressCode } from "./address-code.ts";
import { allocatedPayments, paymentLine, withWhom } from "./agreements.ts";
import { formatDay } from "./format.ts";
import { amount, signedAmount } from "./markup.ts";

type Charge = Obligation & { readonly plan: Plan };

/** Only a tab collects separate requests. A pool alone can span counterparties. */
function related(record: Obligation, selected: Obligation, plan: Plan): record is Charge {
  if (record.plan?.shape !== plan.shape || record.job !== selected.job) return false;
  if (plan.shape !== "tab" && record.plan.group !== plan.group) return false;
  if (plan.shape === "pool")
    return selected.debtor === ownSide ? record.debtor === ownSide : record.creditor === ownSide;
  return record.creditor === selected.creditor && record.debtor === selected.debtor;
}

function installment(records: Records, charge: Charge, selected: Obligation) {
  const open = openBalance(records.ledger, charge);
  const paid = centavos(charge.amount - open);
  const payments = allocatedPayments(records, charge).map(({ payment, allocation }) => ({
    payment,
    part: allocation.amount,
    day: paymentDay(records.ledger, records.bank, payment.id, jobTimeZone),
  }));
  const current = charge.id === selected.id ? ' aria-current="true"' : "";
  const link = (label: string) => `<a href="/combinados/${addressCode(charge.id)}"${current}>${label}</a>`;
  return { charge, open, paid, payments, link };
}
type Part = ReturnType<typeof installment>;

/** A date of settlement requires a known day for every active payment applied to the charge. */
function status(part: Part, today: string) {
  const { open, paid, charge, payments } = part;
  if (open === 0) {
    const days = payments.map((each) => each.day).sort();
    const last = days.at(-1);
    return last === undefined ? "Pago · data desconhecida" : `Pago em ${formatDay(last)}`;
  }
  if (paid !== 0) return "Parcial";
  return dueWords(charge.plan.due, today);
}

function dueWords(day: string, today: string) {
  switch (Math.sign(day.localeCompare(today))) {
    case 0:
      return "Vence hoje";
    case -1:
      return `Vencido em ${formatDay(day)}`;
    default:
      return `A vencer em ${formatDay(day)}`;
  }
}

/** A charge page keeps its own balance, evidence and decision links below the context of the entire plan. */
export function scheduleOf(records: Records, selected: Obligation, today: string): string {
  const plan = selected.plan;
  if (!plan || plan.shape === "single" || plan.shape === "pack") return "";
  const parts = records.ledger.obligations
    .filter((each): each is Charge => related(each, selected, plan))
    .sort((a, b) => a.plan.part - b.plan.part)
    .map((each) => installment(records, each, selected));
  const paid = selected.debtor === ownSide ? "Pago" : "Recebido";
  const total = amount(sum(parts.map((part) => part.charge.amount)));
  const received = amount(sum(parts.map((part) => part.paid)));
  const open = sum(parts.map((part) => part.open));
  const summary = `<p class="schedule-sums">Total ${total} · ${paid} ${received} · Em aberto ${amount(open)}</p>`;
  const { heading, table } = layout(records, selected, plan.shape, parts, today, paid, open);
  return `<section class="sheet schedule ${plan.shape}"><h2>${heading}</h2>${summary}<div class="schedule-scroll">${table}</div></section>`;
}

function layout(
  records: Records,
  selected: Obligation,
  shape: "staged" | "recurring" | "pool" | "tab",
  parts: Part[],
  today: string,
  paid: string,
  open: Centavos,
) {
  switch (shape) {
    case "tab":
      return { heading: "Conta", table: account(records, parts) };
    case "recurring":
      return { heading: "Mensalidades", table: months(records, selected, parts, today, open) };
    case "pool":
      return { heading: "Rateio", table: portions(records, parts, today, paid, true) };
    case "staged":
      return { heading: "Etapas", table: portions(records, parts, today, paid, false) };
  }
}

function portions(records: Records, parts: Part[], today: string, paid: string, pool: boolean) {
  const first = pool ? "Cota" : "Etapa";
  const rows = parts.map((part) => {
    const { charge } = part;
    const label = part.link(`${first} ${charge.plan.part}`);
    const who = pool ? `<div>${withWhom(records, charge)}</div>` : "";
    const bar = `<progress aria-hidden="true" max="${charge.amount}" value="${part.paid}"></progress>`;
    const due = part.paid !== 0 && part.open !== 0 ? ` · ${dueWords(charge.plan.due, today)}` : "";
    return `<tr><td>${label}${who}</td><td>${formatDay(charge.plan.due)}</td><td>${amount(charge.amount)}</td><td data-direction="${paid}">${amount(part.paid)}${bar}</td><td>${amount(part.open)}</td><td>${status(part, today)}${due}</td></tr>`;
  });
  return `<table><thead><tr><th>${first}</th><th>Vencimento</th><th>Valor</th><th>${paid}</th><th>Em aberto</th><th>Situação</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

function months(records: Records, selected: Obligation, parts: Part[], today: string, open: Centavos) {
  const headings = parts.map(({ charge }) => `<th>${formatDay(charge.plan.due).slice(3)}</th>`);
  const cells = parts.map((part) => {
    const due = part.paid !== 0 && part.open !== 0 ? `<div>${dueWords(part.charge.plan.due, today)}</div>` : "";
    return `<td data-month="${formatDay(part.charge.plan.due).slice(3)}">${part.link(status(part, today))}${due}<div>${amount(part.open)} em aberto</div></td>`;
  });
  return `<table><thead><tr><th>Pessoa</th>${headings.join("")}<th>Em aberto</th></tr></thead><tbody><tr><td>${withWhom(records, selected)}</td>${cells.join("")}<td>${amount(open)}</td></tr></tbody></table>`;
}

type Line = { day: string | undefined; label: string; add: boolean; value: Centavos };

/** Charge dates are maturities. For movements use bank evidence or the recorded cash day. On the same day charges
 * precede allocations. A payment without a day still reduces the balance and appears last, explicitly undated. */
function account(records: Records, parts: Part[]): string {
  const lines = parts.flatMap(({ charge, payments, link }): Line[] => [
    { day: charge.plan.due, label: link("Vencimento da cobrança"), add: true, value: charge.amount },
    ...payments.map(({ payment, part, day }) => ({
      day,
      label: `${link("Pagamento")}<details><summary>Ver origem</summary>${paymentLine(records, payment, part)}</details>`,
      add: false,
      value: part,
    })),
  ]);
  let balance = centavos(0);
  const rows = lines.sort(chronological).map(({ day, label, add, value }) => {
    balance = centavos(balance + (add ? value : -value));
    const date = day === undefined ? "Sem data" : formatDay(day);
    return `<tr><td>${date}</td><td>${label}</td><td>${signedAmount(value, add ? "in" : "out")}</td><td>${amount(balance)}</td></tr>`;
  });
  return `<table><thead><tr><th>Data</th><th>Movimento</th><th>Valor</th><th>Saldo</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

function chronological(a: Line, b: Line) {
  if (a.day === b.day) return Number(b.add) - Number(a.add);
  if (a.day === undefined) return 1;
  if (b.day === undefined) return -1;
  return a.day.localeCompare(b.day);
}
