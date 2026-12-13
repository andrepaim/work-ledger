import type { Bank, Movement } from "../core/bank.ts";
import { jobTimeZone } from "../core/days.ts";
import { type Centavos, centavos, sum } from "../core/money.ts";
import { type BankOwn, currentRows, type MoneyRow, type Own, type OwnerSaid } from "../core/money-moved.ts";
import type { Records } from "../store/rows.ts";
import { moneyTabs } from "./aging-page.ts";
import { formatDay, formatTime } from "./format.ts";
import { amount, bankBadge, escapeHtml, signedAmount, suggestedBadge } from "./markup.ts";
import { counts, type Figure, listedBy, movements, periodMoney } from "./money-period.ts";
import { filterAddress, filterPairs, type MoneyFilter, type MoneyQuery, moneyFilters } from "./money-query.ts";
import { type MovementStatus, movementStatus } from "./movement-status.ts";
import { notValidLine, periodHead } from "./period-control.ts";
import type { Page } from "./shell.ts";

// The money page, Dinheiro, in Portuguese: the bank's movements of the period the owner picked, what counts as money
// in and out, and what only moved between the owner's own accounts, kept apart. Read only, with no script. Every text
// from the bank, a counterparty or a description, goes through `escapeHtml` and is only ever the content of an
// element, never an attribute; the addresses the page writes come from `money-query.ts`, escaped too.

/** The name of each source of the bank's movements, as the page says it. */
const sourceNames: Readonly<Record<Movement["source"], string>> = { saldo: "Saldo" };

const whyWords: Readonly<Record<BankOwn["why"], string>> = {
  redemption: "resgate de aplicação",
  "card-bill": "fatura do cartão",
  transfer: "transferência",
  investment: "aplicação",
};

/** The markup to write under the description of a row of the table of movements: nothing, or a quiet line. */
export type Aside = (row: MoneyRow) => string;

/**
 * The money page for `records`, with what the owner said of it (`ownerSaid`), showing what `query` asks for, each row of
 * its table with its `aside`.
 */
export function moneyPage(records: Records, said: OwnerSaid, query: MoneyQuery, aside: Aside): Page {
  const { bank } = records;
  const head = periodHead("Dinheiro", undefined, query, { path: "/dinheiro", kept: filterPairs(query.filter) });
  const money = periodMoney(bank, said, query, (each) => figures(each, "h2"));
  const listed =
    money.moved === undefined
      ? ""
      : `${chips(query)}${listing(records, money.moved.rows, query.filter, aside, pendingSection(bank, query))}`;
  return {
    title: "Dinheiro",
    screen: "money",
    content: `${head}${moneyTabs(query)}${notValidLine(query)}${money.shown}${listed}`,
  };
}

/**
 * What came in and what went out, counting only what counts, each with how many movements, each labelled by a heading
 * at the level `heading` names, so that it fits under the headings of the page that shows it.
 */
export function figures(each: readonly Figure[], heading: "h2" | "h3"): string {
  const figure = ({ label, value, count }: Figure) =>
    `<section class="sheet"><${heading}>${label}</${heading}><p class="figure">${amount(value)}</p>` +
    `<p class="count">${count}</p></section>`;
  return `<div class="figures two">${each.map(figure).join("")}</div>`;
}

function chips(query: MoneyQuery): string {
  const filterLabels: Readonly<Record<MoneyFilter, string>> = {
    tudo: "Tudo",
    "sem-explicacao": "Sem explicação",
    sugeridos: "Sugeridos",
    entradas: "Entradas",
    saidas: "Saídas",
    "suas-contas": "Entre suas contas",
    cartao: "No cartão",
  };

  const links = moneyFilters.map(
    (each) =>
      `<a href="${escapeHtml(filterAddress(query, each))}"${each === query.filter ? ' aria-current="true"' : ""}>` +
      `${filterLabels[each]}</a>`,
  );
  return `<div class="chips" role="group" aria-label="Filtrar movimentos">${links.join("")}</div>`;
}

/** The rows `filter` lists, in the engine's order, as `movementsTable` draws them; or that there are none. */
function listing(
  records: Records,
  rows: readonly MoneyRow[],
  filter: MoneyFilter,
  aside: Aside,
  pending: string,
): string {
  if (filter === "sem-explicacao" || filter === "sugeridos") {
    const classify = movementStatus(records);
    const listed = rows.flatMap((row) => {
      const status = classify(row);
      return status?.kind === filter ? [{ row, aside: aside(row) + statusLine(status) }] : [];
    });
    if (listed.length !== 0) return `<div class="sheet table">${moneyTable(listed, filter)}</div>`;
  } else {
    const listed = rows.filter(listedBy[filter]);
    if (listed.length !== 0) return movementsTable(listed, filter, aside) + pending;
  }
  return pending || (rows.length === 0 ? noMovement : '<p class="sheet empty">Nenhum movimento com este filtro.</p>');
}

function statusLine(status: MovementStatus): string {
  if (status.kind === "sem-explicacao")
    return '<span class="near"><span class="badge ask">Sem explicação</span></span>';
  const links = status.links.map((address, index) => {
    const label = status.links.length === 1 ? "Conferir" : `Conferir ${index + 1}`;
    return `<a href="${escapeHtml(address)}">${label}</a>`;
  });
  return `<span class="near">${suggestedBadge()} ${links.join(" · ")}</span>`;
}

/** A provisional purchase has no posted proof, matching links or share in either figure. */
function pendingSection(bank: Bank, { filter, shown }: MoneyQuery): string {
  if (filter !== "tudo" && filter !== "cartao") {
    return "";
  }
  const rows = currentRows(bank.pendingCards, shown.kind === "days" ? shown.period : undefined, jobTimeZone);
  if (rows.length === 0) {
    return "";
  }
  const purchases = rows.map(
    ({ movement, day }) =>
      `<li><span class="who">${escapeHtml(movement.description)}</span><span class="amount">${amount(movement.amount)}</span>` +
      `<span class="date">${formatDay(day)}</span><span class="badge-cell"><span class="badge ask">Pendente</span></span></li>`,
  );
  return (
    '<section class="sheet panel pending-cards"><div class="sheet-head"><h2>Compras pendentes no cartão</h2></div>' +
    '<p class="lead-line">Estas compras ficam fora dos totais até a confirmação do banco.</p>' +
    `<ul class="latest">${purchases.join("")}</ul></section>`
  );
}

/** What a page says in the place of the table when the period holds no movement. */
export const noMovement = '<p class="sheet empty">Nenhum movimento neste período.</p>';

/**
 * Some rows, at least one, as the ruled table of movements, each with its `aside` under its description, with the foot
 * row of what `filter` adds up. The table says the role of each of its parts, so that it is still read as a table on a
 * phone, where its rows are drawn stacked.
 */
export function movementsTable(listed: readonly MoneyRow[], filter: MoneyFilter, aside: Aside): string {
  return `<div class="sheet table">${moneyTable(
    listed.map((row) => ({ row, aside: aside(row) })),
    filter,
  )}</div>`;
}

/** A row of the table of movements, with the markup to write under its description. */
export type TableRow = { readonly row: MoneyRow; readonly aside: string };

/**
 * The table of `movementsTable` alone, for a sheet of another page to hold, each row with its `aside` under its
 * description: with the foot row of what `filter` adds up, or none when there is no filter, where what is listed is not
 * money to add up.
 */
export function moneyTable(listed: readonly TableRow[], filter: MoneyFilter | undefined): string {
  return (
    '<table class="money" role="table"><thead role="rowgroup"><tr role="row">' +
    '<th role="columnheader">Data</th><th role="columnheader">Quem</th><th role="columnheader">Descrição</th>' +
    '<th class="num" role="columnheader">Entrou</th><th class="num" role="columnheader">Saiu</th>' +
    '<th role="columnheader">O que é</th><th role="columnheader"><span class="sr-only">Origem</span></th></tr></thead>' +
    `<tbody role="rowgroup">${listed.map(({ row: each, aside }) => row(each, aside)).join("")}</tbody>` +
    `${
      filter === undefined
        ? ""
        : foot(
            listed.map(({ row: each }) => each),
            filter,
          )
    }</table>`
  );
}

/**
 * A movement: when, who, what it says with `aside` under it, its amount in its column with its sign, what it is, and
 * the bank's badge.
 */
function row(each: MoneyRow, aside: string): string {
  const { movement, day } = each;
  const { counterparty, description, bankDescription } = movement;
  const who = counterparty === undefined ? '<span class="muted">—</span>' : escapeHtml(counterparty);
  const bankText =
    bankDescription === description ? "" : `<span class="bank-text">${escapeHtml(bankDescription)}</span>`;
  return (
    `<tr role="row"><td class="date" role="cell">${formatDay(day)} <span class="time">${formatTime(movement.date)}` +
    `</span></td><td class="who" role="cell">${who}</td><td class="desc" role="cell">${escapeHtml(description)}` +
    `${bankText}${aside}</td>` +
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
 * What a movement is: between the owner's own accounts, with why (`whyOf`); on a card; both for a card's bill on the
 * card's side; or nothing more.
 */
function whatItIs({ movement, own }: MoneyRow): string {
  const parts = [
    own === undefined
      ? undefined
      : `<span class="tag">Entre suas contas</span> <span class="why">${whyOf(own, movement)}</span>`,
    movement.accountKind === "card" ? '<span class="tag">No cartão</span>' : undefined,
  ];
  return parts.filter((part) => part !== undefined).join(" ");
}

/**
 * Why a movement is between the owner's own accounts, in words: what the bank's facts say it is for, and that its
 * source said so when it was the classification and not the bank's rail; or, when the owner said its other side is the
 * business itself, that it went to or came from an account of theirs by their word.
 */
function whyOf(own: Own, movement: Movement): string {
  if (own.saidBy === "owner") {
    const way = movement.direction === "out" ? "Para uma conta sua" : "De uma conta sua";
    return `${way}: você disse que este nome é seu.`;
  }
  return `${whyWords[own.why]}${own.saidBy === "classification" ? `, segundo o ${sourceNames[movement.source]}` : ""}`;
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
