import type { Records } from "../store/rows.ts";
import { formatDayInWords } from "./format.ts";
import { latestSheet, sourcesSheet, waitingSheet } from "./home-sheets.ts";
import { amount, escapeHtml, icon } from "./markup.ts";
import { type Figure, periodMoney } from "./money-period.ts";
import { filterAddress } from "./money-query.ts";
import { notValidLine, periodHead } from "./period-control.ts";
import type { PeriodQuery } from "./period-query.ts";
import type { Page } from "./shell.ts";

// Hoje, the home page, in Portuguese: in ten seconds, where the business stands and what needs the owner. It shows only
// what the engine can tell: the money that moved in the period, as the money page shows it, and, whatever the period,
// the decisions that wait, how far each source reaches and the latest movements. Read only, with no script.

/** Hoje on `today`, a real day in São Paulo, for the records kept and the period `query` asks for. */
export function homePage(records: Records, query: PeriodQuery, today: string): Page {
  const head = periodHead("Hoje", `<p class="date">${formatDayInWords(today)}</p>`, query, { path: "/", kept: [] });
  const money = periodMoney(records.bank, { ...query, filter: "tudo" }, (each) => figures(each, query));
  return {
    title: "Hoje",
    screen: "home",
    content:
      `${head}${notValidLine(query)}${money.shown}<div class="cols">${waitingSheet(records)}` +
      `<div class="stack">${sourcesSheet(records)}${latestSheet(records.bank)}</div></div>`,
  };
}

/**
 * The two figures, each a sheet that is a link to the money page on the same period under its filter. Its name, read
 * aloud, is the label, the amount, the count and where it goes: "Entrou, R$ 5.800,00, 2 movimentos: ver em Dinheiro".
 */
function figures(each: readonly Figure[], query: PeriodQuery): string {
  const figure = ({ label, value, count, filter }: Figure) =>
    `<a class="sheet figure-link" href="${escapeHtml(filterAddress(query, filter))}">` +
    `<span class="label">${label}${icon(filter === "entradas" ? "in" : "out")}</span><span class="sr-only">, </span>` +
    `<span class="figure">${amount(value)}</span><span class="sr-only">, </span><span class="count">${count}</span>` +
    '<span class="sr-only">: ver em Dinheiro</span></a>';
  return `<div class="figures two">${each.map(figure).join("")}</div>`;
}
