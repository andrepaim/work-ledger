import type { Bank, Movement } from "../core/bank.ts";
import { isDay, jobTimeZone } from "../core/days.ts";
import { type Centavos, centavos, sum } from "../core/money.ts";
import { bankReach, type MoneyMoved, type MoneyRow, moneyMoved, type Own } from "../core/money-moved.ts";
import { formatDay, formatPeriod, formatTime } from "./format.ts";
import { amount, bankBadge, escapeHtml, icon, signedAmount } from "./markup.ts";
import {
  filterAddress,
  type MoneyFilter,
  type MoneyQuery,
  moneyFilters,
  type PeriodChoice,
  periodAddress,
  periodChoices,
  type Shown,
} from "./money-query.ts";
import type { Page } from "./shell.ts";

// The money page, Dinheiro, in Portuguese: the bank's movements of the period the owner picked, what counts as money
// in and out, and what only moved between the owner's own accounts, kept apart. Read only, with no script. Every text
// from the bank, a counterparty or a description, goes through `escapeHtml` and is only ever the content of an
// element, never an attribute; the addresses the page writes come from `money-query.ts`, escaped too.

/** The name of each source of the bank's movements, as the page says it. */
const sourceNames: Readonly<Record<Movement["source"], string>> = { saldo: "Saldo" };

const choiceLabels: Readonly<Record<PeriodChoice, string>> = {
  dia: "Dia",
  semana: "Semana",
  "15dias": "15 dias",
  mes: "Mês",
  total: "Total",
  outro: "Outro",
};

const filterLabels: Readonly<Record<MoneyFilter, string>> = {
  tudo: "Tudo",
  entradas: "Entradas",
  saidas: "Saídas",
  "suas-contas": "Entre suas contas",
  cartao: "No cartão",
};

/** Whether a row counts as money in or out: it is not between the owner's own accounts. */
const counts = (row: MoneyRow) => row.own === undefined;

/** What each filter lists of the period's rows. */
const listedBy: Readonly<Record<MoneyFilter, (row: MoneyRow) => boolean>> = {
  tudo: () => true,
  entradas: (row) => counts(row) && row.movement.direction === "in",
  saidas: (row) => counts(row) && row.movement.direction === "out",
  "suas-contas": (row) => !counts(row),
  cartao: (row) => row.movement.accountKind === "card",
};

const whyWords: Readonly<Record<Own["why"], string>> = {
  redemption: "resgate de aplicação",
  "card-bill": "fatura do cartão",
  transfer: "transferência",
  investment: "aplicação",
};

/** The money page for `bank`, showing what `query` asks for. */
export function moneyPage(bank: Bank, query: MoneyQuery): Page {
  return { title: "Dinheiro", screen: "money", content: `${head(query)}${notValid(query)}${body(bank, query)}` };
}

/** The title, and the period control with the range it shows and, for Outro, the form of its two days. */
function head(query: MoneyQuery): string {
  return (
    `<div class="head has-period"><h1>Dinheiro</h1><div class="period">${control(query)}${range(query.shown)}` +
    `${query.choice === "outro" ? form(query) : ""}</div></div>`
  );
}

function control({ choice, filter }: MoneyQuery): string {
  const links = periodChoices.map((each) => link(periodAddress(each, filter), choiceLabels[each], each === choice));
  return `<div class="seg" role="group" aria-label="Período">${links.join("")}</div>`;
}

function range(shown: Shown): string {
  switch (shown.kind) {
    case "days":
      return `<p class="range">${formatPeriod(shown.period)}</p>`;
    case "everything":
      return '<p class="range all">tudo o que foi importado</p>';
    case "nothing":
      return "";
  }
}

/**
 * The form of the period Outro: its two days, each holding the day asked when it is a real day, which is only digits
 * and hyphens, and the filter chosen, which is one the page knows.
 */
function form({ asked, filter }: MoneyQuery): string {
  const value = (day: string | undefined) => (day !== undefined && isDay(day) ? ` value="${day}"` : "");
  const kept = filter === "tudo" ? "" : `<input type="hidden" name="filtro" value="${filter}">`;
  return (
    '<form class="dates" method="get" action="/dinheiro">' +
    `<label>De <input class="input" type="date" name="de"${value(asked?.from)}></label>` +
    `<label>Até <input class="input" type="date" name="ate"${value(asked?.to)}></label>` +
    `${kept}<button class="btn" type="submit">Ver</button></form>`
  );
}

function notValid(query: MoneyQuery): string {
  return query.invalid ? '<p class="line">O período pedido não é válido; mostrando o mês.</p>' : "";
}

/** What the page shows under its head: what the bank's movements of the period are, or why there are none to show. */
function body(bank: Bank, query: MoneyQuery): string {
  const { importedTo } = bankReach(bank);
  if (importedTo === undefined) {
    return (
      '<div class="sheet empty"><p class="title">Nenhum extrato importado ainda.</p>' +
      "<p>Importe o período do banco com <code>npm run import:bank</code>.</p></div>"
    );
  }
  const { shown } = query;
  if (shown.kind === "nothing") {
    return '<p class="sheet empty">Escolha o primeiro e o último dia do período e clique em Ver.</p>';
  }
  const period = shown.kind === "days" ? shown.period : undefined;
  const moved = moneyMoved(bank, period, jobTimeZone);
  const beyond =
    period !== undefined && period.to > importedTo
      ? `<p class="line warn">${icon("clock")}O banco foi importado até ${formatDay(importedTo)}; depois disso nada ` +
        `aparece aqui. ${link(periodAddress("total", query.filter), "Ver tudo o que foi importado", false)}</p>`
      : "";
  return `${figures(moved)}${ownLine(moved, query)}${beyond}${chips(query)}${listing(moved.rows, query.filter)}`;
}

/** What came in and what went out, counting only what counts, each with how many movements. */
function figures({ rows, counted }: MoneyMoved): string {
  const figure = (label: string, value: Centavos, filter: MoneyFilter) =>
    `<section class="sheet"><h2>${label}</h2><p class="figure">${amount(value)}</p>` +
    `<p class="count">${movements(rows.filter(listedBy[filter]).length)}</p></section>`;
  return `<div class="figures two">${figure("Entrou", counted.in, "entradas")}${figure("Saiu", counted.out, "saidas")}</div>`;
}

/** The one line that says what moved between the owner's own accounts and stays out of the figures, when anything did. */
function ownLine({ own }: MoneyMoved, query: MoneyQuery): string {
  if (own.movements === 0) {
    return "";
  }
  const subject =
    own.movements === 1 ? "1 movimento entre suas contas fica" : `${own.movements} movimentos entre suas contas ficam`;
  const sides = [
    own.in === 0 ? undefined : `${amount(own.in)} ${agreed(own.in, "entrou", "entraram")}`,
    own.out === 0 ? undefined : `${amount(own.out)} ${agreed(own.out, "saiu", "saíram")}`,
  ].filter((side) => side !== undefined);
  return (
    `<p class="line">${subject} fora dessas somas: ${sides.join(" e ")}. ` +
    `${link(filterAddress(query, "suas-contas"), "Ver", false)}</p>`
  );
}

/** The verb that agrees with an amount: singular for one real or one centavo, plural for any other amount. */
function agreed(value: Centavos, one: string, many: string): string {
  return value === 100 || value === 1 ? one : many;
}

function chips(query: MoneyQuery): string {
  const links = moneyFilters.map((each) => link(filterAddress(query, each), filterLabels[each], each === query.filter));
  return `<div class="chips" role="group" aria-label="Filtrar movimentos">${links.join("")}</div>`;
}

/** A link of the page, to an address it wrote, marked as the current choice when it is. */
function link(address: string, label: string, current: boolean): string {
  return `<a href="${escapeHtml(address)}"${current ? ' aria-current="true"' : ""}>${label}</a>`;
}

/**
 * The rows `filter` lists, in the engine's order, with the foot row; or that there are none. The table says the role of
 * each of its parts, so that it is still read as a table on a phone, where its rows are drawn stacked.
 */
function listing(rows: readonly MoneyRow[], filter: MoneyFilter): string {
  if (rows.length === 0) {
    return '<p class="sheet empty">Nenhum movimento neste período.</p>';
  }
  const listed = rows.filter(listedBy[filter]);
  if (listed.length === 0) {
    return '<p class="sheet empty">Nenhum movimento com este filtro.</p>';
  }
  return (
    '<div class="sheet table"><table class="money" role="table"><thead role="rowgroup"><tr role="row">' +
    '<th role="columnheader">Data</th><th role="columnheader">Quem</th><th role="columnheader">Descrição</th>' +
    '<th class="num" role="columnheader">Entrou</th><th class="num" role="columnheader">Saiu</th>' +
    '<th role="columnheader">O que é</th><th role="columnheader"><span class="sr-only">Origem</span></th></tr></thead>' +
    `<tbody role="rowgroup">${listed.map(row).join("")}</tbody>${foot(listed, filter)}</table></div>`
  );
}

/** A movement: when, who, what it says, its amount in its column with its sign, what it is, and the bank's badge. */
function row(each: MoneyRow): string {
  const { movement, day } = each;
  const { counterparty, description, bankDescription } = movement;
  const who = counterparty === undefined ? '<span class="muted">—</span>' : escapeHtml(counterparty);
  const bankText =
    bankDescription === description ? "" : `<span class="bank-text">${escapeHtml(bankDescription)}</span>`;
  return (
    `<tr role="row"><td class="date" role="cell">${formatDay(day)} <span class="time">${formatTime(movement.date)}` +
    `</span></td><td class="who" role="cell">${who}</td><td class="desc" role="cell">${escapeHtml(description)}` +
    `${bankText}</td>` +
    sides(counts(each), (direction) => (movement.direction === direction ? movement.amount : centavos(0))) +
    `<td class="what" role="cell">${whatItIs(each)}</td><td class="src" role="cell">${bankBadge()}</td></tr>`
  );
}

/** The word that names each side of the money where the columns' heads are not seen, on a phone. */
const sideWords: Readonly<Record<Movement["direction"], string>> = { in: "entrou", out: "saiu" };

/**
 * The cells of the money in and out, each with its amount and sign when it is not zero, and its word before it when
 * `worded`; drawn quietly when the money does not count.
 */
function sides(counted: boolean, amountOf: (direction: Movement["direction"]) => Centavos, worded = false): string {
  const column = counted ? "num" : "num own";
  const cell = (direction: Movement["direction"]) => {
    const value = amountOf(direction);
    const word = worded ? `<span class="word">${sideWords[direction]} </span>` : "";
    return `<td class="${column}" role="cell">${value === 0 ? "" : `${word}${signedAmount(value, direction)}`}</td>`;
  };
  return `${cell("in")}${cell("out")}`;
}

/**
 * What a movement is: between the owner's own accounts, with why, and that its source said so when it was the
 * classification and not the bank's rail; on a card; both for a card's bill on the card's side; or nothing more.
 */
function whatItIs({ movement, own }: MoneyRow): string {
  const said = own?.saidBy === "classification" ? `, segundo o ${sourceNames[movement.source]}` : "";
  const parts = [
    own === undefined
      ? undefined
      : `<span class="tag">Entre suas contas</span> <span class="why">${whyWords[own.why]}${said}</span>`,
    movement.accountKind === "card" ? '<span class="tag">No cartão</span>' : undefined,
  ];
  return parts.filter((part) => part !== undefined).join(" ");
}

/**
 * The foot row of the rows listed: what they add up to that counts, or, under the filter of the owner's own accounts,
 * what moved between them, drawn quietly.
 */
function foot(listed: readonly MoneyRow[], filter: MoneyFilter): string {
  const between = filter === "suas-contas";
  const added = listed.filter((each) => counts(each) !== between);
  const total = (direction: Movement["direction"]) =>
    sum(added.filter((each) => each.movement.direction === direction).map((each) => each.movement.amount));
  const words = between ? "Entre suas contas" : "Total que conta";
  return (
    `<tfoot role="rowgroup"><tr role="row"><td colspan="3" role="cell">${words}, ${movements(added.length)}</td>` +
    `${sides(!between, total, true)}<td colspan="2" role="cell"></td></tr></tfoot>`
  );
}

/** How many movements, in words: `nenhum movimento`, `1 movimento`, `3 movimentos`. */
function movements(count: number): string {
  if (count === 0) {
    return "nenhum movimento";
  }
  return `${count} ${count === 1 ? "movimento" : "movimentos"}`;
}
