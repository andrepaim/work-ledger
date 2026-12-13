import { ages, aging, type Direction, directions, type Group, type Line, totals } from "../core/aging.ts";
import { centavos } from "../core/money.ts";
import { toldChanges } from "../core/notice-asks.ts";
import { waits } from "../core/waiting.ts";
import type { Records } from "../store/rows.ts";
import { addressCode } from "./address-code.ts";
import { formatDay, formatPlan } from "./format.ts";
import { amount, escapeHtml } from "./markup.ts";
import { chooseDays } from "./money-period.ts";
import { toldOf } from "./notices.ts";
import { personPath } from "./people-query.ts";
import { notValidLine, periodHead } from "./period-control.ts";
import { addressOf, oneOf, type PeriodQuery, periodPairs } from "./period-query.ts";
import type { Page } from "./shell.ts";

const labels = {
  waiting: "Chegou, a conferir",
  late: "Vencido",
  soon: "Próximos 7 dias",
  later: "Depois",
  undated: "Sem data",
  total: "Total",
};
const columns = ["waiting", ...ages, "total"] as const;

/** Each view carries the chosen period. Movement filters apply only to Movimentos. */
export function moneyTabs(period: PeriodQuery, chosen?: Direction): string {
  const pairs = periodPairs(period);
  const link = (text: string, direction?: Direction) => {
    const path = addressOf("/dinheiro", direction === undefined ? pairs : [...pairs, ["lado", direction]]);
    return `<a href="${escapeHtml(path)}"${direction === chosen ? ' aria-current="true"' : ""}>${text}</a>`;
  };
  return `<nav class="money-tabs" aria-label="Visões de Dinheiro">${link("Movimentos")}${link("A receber", "receber")}${link("A pagar", "pagar")}</nav>`;
}

/** A ledger balance cannot be backdated from due dates. Use the end of the chosen period only for the aging bands. */
export function agingPage(records: Records, search: string, query: PeriodQuery, today: string): Page | undefined {
  const direction = oneOf(directions, new URLSearchParams(search).get("lado"));
  if (!direction) return undefined;
  const head = periodHead("Dinheiro", undefined, query, { path: "/dinheiro", kept: [["lado", direction]] });
  const { shown } = query;
  const body =
    shown.kind === "nothing"
      ? chooseDays
      : balances(records, direction, shown.kind === "days" ? shown.period.to : today);
  return {
    screen: "money",
    title: "Dinheiro",
    content: head + moneyTabs(query, direction) + notValidLine(query) + body,
  };
}

/** Proposed allocations whose confirmation is still pending in A conferir. */
export function proposedShares(records: Records) {
  const waiting = records.proposals.filter(waits).flatMap((each) => each.changes);
  const told = toldOf(records).flatMap((each) => toldChanges(each, each.payment.id));
  return [...waiting, ...told];
}

function balances(records: Records, side: Direction, end: string): string {
  const groups = aging(records.ledger, proposedShares(records), end, side);
  if (groups.length === 0) return `<p class="sheet empty">Nenhum combinado a ${side} em aberto.</p>`;
  const headers = columns.map((key) => `<th scope="col" class="num">${labels[key]}</th>`).join("");
  const rows = groups.map((group) => row(records, group)).join("");
  const foot = cells(groups.flatMap((each) => each.lines));
  return (
    `<p class="aging-intro">Saldos atuais. A data de ${formatDay(end)} serve apenas para classificar os vencimentos.</p>` +
    `<div class="sheet table"><table class="aging ${side}"><thead><tr><th scope="col">Pessoa</th>${headers}</tr></thead>` +
    `<tbody>${rows}</tbody><tfoot><tr><th scope="row">Total</th>${foot}</tr></tfoot></table></div>` +
    '<p class="note">Os valores a conferir continuam no total em aberto até a confirmação.</p>'
  );
}

function cells(lines: readonly Line[]): string {
  const values = totals(lines);
  return columns.map((key) => `<td class="num" data-label="${labels[key]}">${amount(values[key])}</td>`).join("");
}

export function personLink(records: Records, id: string): string {
  const person = records.people.find((each) => each.id === id);
  return person === undefined
    ? "Pessoa não registrada"
    : `<a href="${personPath(person)}">${escapeHtml(person.name)}</a>`;
}

function row(records: Records, group: Group): string {
  const who = personLink(records, group.person);
  const agreements = new Set(group.lines.map(({ obligation }) => obligation.plan?.group ?? obligation)).size;
  const count = agreements === 1 ? "1 combinado" : `${agreements} combinados`;
  const details = group.lines.map(detail).join("");
  return `<tr><th scope="row">${who}<details><summary>${count}</summary><ul>${details}</ul></details></th>${cells(group.lines)}</tr>`;
}

export function chargeLink({ obligation }: Line): string {
  const { plan } = obligation;
  const part =
    plan?.shape === "pack"
      ? ` · ${formatPlan(plan)}`
      : plan && plan.count > 1
        ? ` · parte ${plan.part} de ${plan.count}`
        : "";
  return `<a href="/combinados/${addressCode(obligation.id)}">${escapeHtml(obligation.job)}${part}</a>`;
}

function detail(line: Line): string {
  const { waiting, open, age, due } = line;
  const label = waiting === open ? "A conferir" : labels[age];
  const date = due === undefined ? "" : `${formatDay(due)} · `;
  const ask = waiting === 0 ? "" : `<a href="/conferir">${amount(waiting)} a conferir</a>`;
  const unpaid = waiting === open ? "" : amount(centavos(open - waiting));
  return `<li>${chargeLink(line)}<span>${date}${label}</span>${unpaid}${ask}</li>`;
}
