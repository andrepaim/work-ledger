import { type Balance, balanceWith, standingOf } from "../core/balances.ts";
import { isOwnEntry } from "../core/entries.ts";
import type { Someone } from "../core/everyone.ts";
import type { Ledger } from "../core/ledger.ts";
import type { Centavos } from "../core/money.ts";
import { amount } from "./markup.ts";

// What the business and a person owe each other, in Portuguese, as their page and the list of Pessoas say it: what is
// open of what was agreed with them, to receive and to pay, side by side and never netted into one number; only for a
// person recorded who is not the business's own record. A figure the engine cannot tell is absent, never a zero.

/**
 * The balance with the business of `entry` on `ledger` (`balanceWith`), for a person recorded who is not the business's
 * own record; none for any other entry, which has nothing agreed with the business.
 */
export function entryBalance(ledger: Ledger, entry: Someone): Balance | undefined {
  return entry.as === "person" && !isOwnEntry(entry) ? balanceWith(ledger, entry.person.id) : undefined;
}

/** Whether `balance` has something open on either side: a standing of `owes-me`, `i-owe` or `both`. */
export function hasOpen(balance: Balance | undefined): boolean {
  const standing = balance === undefined ? "none" : standingOf(balance);
  return standing !== "none" && standing !== "settled";
}

/** How many agreements, with the word that agrees with it. */
function agreementsCounted(count: number): string {
  return `${count} ${count === 1 ? "combinado" : "combinados"}`;
}

/** One side of a person's figure: its tag, `due` or `owe`, its label, its amount and the line under it. */
function figureSide(way: "due" | "owe", label: string, value: Centavos, under: string): string {
  return (
    `<div class="balance ${way}"><span class="label">${label}</span><span class="figure">${amount(value)}</span>` +
    `<span class="count">${under}</span></div>`
  );
}

/**
 * The figure of a person's page, right of their name: for something open, `A receber` and what the person owes, `de N
 * combinados em aberto`, and `A pagar` and what the business owes them, `em N combinados em aberto`, each only when it
 * has something, side by side and never added together; for everything paid, `Em dia` and `tudo o que foi combinado
 * está quitado`; nothing with no balance or nothing agreed.
 */
export function balanceFigure(balance: Balance | undefined): string {
  if (balance === undefined || standingOf(balance) === "none") {
    return "";
  }
  const { toReceive, receiving, toPay, paying } = balance;
  const sides = [
    receiving === 0 ? "" : figureSide("due", "A receber", toReceive, `de ${agreementsCounted(receiving)} em aberto`),
    paying === 0 ? "" : figureSide("owe", "A pagar", toPay, `em ${agreementsCounted(paying)} em aberto`),
  ].join("");
  const shown =
    sides === ""
      ? '<div class="balance settled"><span class="figure">Em dia</span>' +
        '<span class="count">tudo o que foi combinado está quitado</span></div>'
      : sides;
  return `<div class="person-balance">${shown}</div>`;
}

/**
 * The cell of the column Saldo of the list of Pessoas: `a receber` and what the person owes, `a pagar` and what the
 * business owes them, each on its line and only when it has something, the words kept together so that, where the list
 * is narrow, they go over the amount and not apart; `em dia` in the secondary look when everything
 * agreed is paid; else `empty`, with nothing agreed or no balance at all.
 */
export function balanceCell(balance: Balance | undefined, empty: string): string {
  const cell = (inside: string) => `<td class="num standing" role="cell">${inside}</td>`;
  if (balance === undefined || standingOf(balance) === "none") {
    return cell(empty);
  }
  const { toReceive, receiving, toPay, paying } = balance;
  const line = (way: "due" | "owe", word: string, value: Centavos) =>
    `<span class="side ${way}"><span class="side-word">${word} </span>${amount(value)}</span>`;
  const sides = [
    receiving === 0 ? "" : line("due", "a\u00a0receber", toReceive),
    paying === 0 ? "" : line("owe", "a\u00a0pagar", toPay),
  ].join("");
  return cell(sides === "" ? '<span class="settled">em dia</span>' : sides);
}
