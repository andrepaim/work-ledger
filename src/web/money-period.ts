import type { Bank } from "../core/bank.ts";
import { jobTimeZone } from "../core/days.ts";
import type { Centavos } from "../core/money.ts";
import { bankReach, type MoneyMoved, type MoneyRow, moneyMoved, type OwnerSaid } from "../core/money-moved.ts";
import { formatDay } from "./format.ts";
import { amount, escapeHtml, icon } from "./markup.ts";
import { filterAddress, type MoneyFilter, type MoneyQuery, periodAddress } from "./money-query.ts";

// What the pages with a period say of the bank's money in it, the same on each: Dinheiro and Hoje. Every address these
// parts write is one `money-query.ts` writes, to the money page, escaped.

/** Whether a row counts as money in or out: it is not between the owner's own accounts. */
export const counts = (row: MoneyRow) => row.own === undefined;

/** Filters that can be decided from a single row of the bank statement. */
export const listedBy: Readonly<
  Record<Exclude<MoneyFilter, "sem-explicacao" | "sugeridos">, (row: MoneyRow) => boolean>
> = {
  tudo: () => true,
  entradas: (row) => counts(row) && row.movement.direction === "in",
  saidas: (row) => counts(row) && row.movement.direction === "out",
  "suas-contas": (row) => !counts(row),
  cartao: (row) => row.movement.accountKind === "card",
};

/** One of the two figures: its label, what it adds up to, how many movements, and the filter that lists them. */
export type Figure = {
  readonly label: "Entrou" | "Saiu";
  readonly value: Centavos;
  readonly count: string;
  readonly filter: "entradas" | "saidas";
};

/** The money of a period as a page shows it: its markup, and what moved, when the page shows what moved. */
export type PeriodMoney = { readonly shown: string; readonly moved: MoneyMoved | undefined };

/**
 * What `bank` moved in the period of `query`, with what the owner said of it (`ownerSaid`), as a page shows it: the two
 * figures as `figures` writes them, the line of the owner's own accounts and the line of how far the bank was imported,
 * each when it applies; or, with nothing ever imported, that no statement was and how to import one; or, for Outro with
 * no days yet, how to choose them.
 */
export function periodMoney(
  bank: Bank,
  said: OwnerSaid,
  query: MoneyQuery,
  figures: (each: readonly [Figure, Figure], rows: readonly MoneyRow[]) => string,
): PeriodMoney {
  const { importedTo } = bankReach(bank);
  if (importedTo === undefined) {
    return {
      shown:
        '<div class="sheet empty"><p class="title">Nenhum extrato importado ainda.</p>' +
        "<p>Importe o período do banco com <code>npm run import:bank</code>.</p></div>",
      moved: undefined,
    };
  }
  const { shown } = query;
  if (shown.kind === "nothing") {
    return { shown: chooseDays, moved: undefined };
  }
  const period = shown.kind === "days" ? shown.period : undefined;
  const moved = moneyMoved(bank, period, jobTimeZone, said);
  const beyond =
    period !== undefined && period.to > importedTo
      ? `<p class="line warn">${icon("clock")}O banco foi importado até ${formatDay(importedTo)}; depois disso nada ` +
        `aparece aqui. ${link(periodAddress("total", query.filter), "Ver tudo o que foi importado")}</p>`
      : "";
  return { shown: `${figures(figuresOf(moved), moved.rows)}${ownLine(moved, query)}${beyond}`, moved };
}

/** What a page with a period says, in the place of its money, for Outro with no days yet. */
export const chooseDays = '<p class="sheet empty">Escolha o primeiro e o último dia do período e clique em Ver.</p>';

/** How many movements, in words: `nenhum movimento`, `1 movimento`, `3 movimentos`. */
export function movements(count: number): string {
  if (count === 0) {
    return "nenhum movimento";
  }
  return `${count} ${count === 1 ? "movimento" : "movimentos"}`;
}

/** A link to an address the page wrote. */
export function link(address: string, label: string): string {
  return `<a href="${escapeHtml(address)}">${label}</a>`;
}

/** What came in and what went out, counting only what counts, each with how many movements. */
export function figuresOf({ rows, counted }: MoneyMoved): readonly [Figure, Figure] {
  const countOf = (filter: Figure["filter"]) => movements(rows.filter(listedBy[filter]).length);
  return [
    { label: "Entrou", value: counted.in, count: countOf("entradas"), filter: "entradas" },
    { label: "Saiu", value: counted.out, count: countOf("saidas"), filter: "saidas" },
  ];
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
  return `<p class="line">${subject} fora dessas somas: ${sides.join(" e ")}. ${link(filterAddress(query, "suas-contas"), "Ver")}</p>`;
}

/** The verb that agrees with an amount: singular for one real or one centavo, plural for any other amount. */
function agreed(value: Centavos, one: string, many: string): string {
  return value === 100 || value === 1 ? one : many;
}
