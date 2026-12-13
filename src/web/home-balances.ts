import { aging, type Direction, directions, type Group, type Line, totals } from "../core/aging.ts";
import { daysBetween } from "../core/days.ts";
import { centavos } from "../core/money.ts";
import type { Records } from "../store/rows.ts";
import { chargeLink, personLink, proposedShares } from "./aging-page.ts";
import { formatDay } from "./format.ts";
import { sheet } from "./home-sheets.ts";
import { amount } from "./markup.ts";
import { peopleAddress } from "./people-query.ts";
import { reais } from "./review-questions.ts";

type Charge = { side: Direction; person: string; line: Line; due: string; days: number };

/** The bank period never backdates an open balance. Total in Dinheiro uses the same reference day as Hoje. */
export function homeBalances(records: Records, today: string) {
  const suggested = proposedShares(records);
  const sides = directions.map((side) => ({ side, groups: aging(records.ledger, suggested, today, side) }));
  const dated = sides.flatMap(({ side, groups }) =>
    groups.flatMap(({ person, lines }) =>
      lines.flatMap((line) =>
        line.due === undefined ? [] : [{ side, person, line, due: line.due, days: daysBetween(today, line.due) }],
      ),
    ),
  );
  if (dated.length === 0) return undefined;
  const upcoming = dated.filter((each) => each.days <= 14).sort((a, b) => a.days - b.days);
  const list =
    upcoming.length === 0
      ? '<p class="lead-line">Nenhum vencimento em atraso ou nos próximos 14 dias.</p>'
      : `<ul class="maturities">${upcoming.map((each) => row(records, each)).join("")}</ul>`;
  const more = `<a href="${peopleAddress("balance")}">Pessoas com saldo</a>`;
  const note = '<p class="note open-note">Só o que foi combinado e registrado aqui. Não é o saldo do banco.</p>';
  return {
    figures: sides.map(({ side, groups }) => figure(side, groups)).join(""),
    panel: sheet("vencimentos", "Próximos vencimentos", more, list + note),
  };
}

function figure(side: Direction, groups: readonly Group[]): string {
  const { waiting, late, soon, undated, total } = totals(groups.flatMap((group) => group.lines));
  const n = groups.length;
  const people = `${side === "receber" ? "de" : "a"} ${n} ${n === 1 ? "pessoa" : "pessoas"}`;
  const detail = [
    people,
    late && `${reais(late)} vencido`,
    soon && `${reais(soon)} em até 7 dias`,
    waiting && `${reais(waiting)} a conferir`,
    undated && `${reais(undated)} sem data`,
  ]
    .filter(Boolean)
    .join(" · ");
  const value = total === 0 ? "Nada em aberto" : amount(total);
  return (
    `<a class="sheet figure-link ${side}" href="/dinheiro?periodo=total&amp;lado=${side}"><span class="label">A ${side} · saldo atual</span>` +
    `<span class="figure">${value}</span>${n === 0 ? "" : `<span class="count">${detail}</span>`}` +
    '<span class="sr-only">: ver em Dinheiro</span></a>'
  );
}

function timing(days: number): string {
  if (days < 0) return `<span>vencido há ${-days} ${days === -1 ? "dia" : "dias"}</span>`;
  return days === 0 ? "<span>vence hoje</span>" : "";
}

function row(records: Records, { side, person, line, due, days }: Charge): string {
  const pending = line.waiting === 0 ? "" : `<a href="/conferir">${amount(line.waiting)} a conferir</a>`;
  const unpaid = centavos(line.open - line.waiting);
  return (
    `<li><div><time datetime="${due}">${formatDay(due)}</time>${unpaid === 0 ? "" : timing(days)}</div>` +
    `<div>${personLink(records, person)}${chargeLink(line)}</div>` +
    `<div class="${side}"><span>A ${side}</span>${unpaid === 0 ? "" : amount(unpaid)}${pending}</div></li>`
  );
}
