import {
  addressOf,
  oneOf,
  type Pair,
  type PeriodChoice,
  type PeriodQuery,
  periodPairs,
  periodQueryOf,
} from "./period-query.ts";

// The address of the money page, read and written: the period the owner picked, as every page with a period has it,
// and the movements they list. It reads `filtro`, by its first value, beside the period.

/** The filters of the movements, as the address names them, in the order the page shows them. */
export const moneyFilters = [
  "tudo",
  "sem-explicacao",
  "sugeridos",
  "entradas",
  "saidas",
  "suas-contas",
  "cartao",
] as const;
export type MoneyFilter = (typeof moneyFilters)[number];

/** What the address asks of the money page: the period, and the movements listed. */
export type MoneyQuery = PeriodQuery & { readonly filter: MoneyFilter };

/**
 * What `search`, the query of the page's address, asks for, `today` being the day the owner is in: the period, as
 * `periodQueryOf` reads it, and the filter. A `filtro` that is no filter lists everything.
 */
export function moneyQueryOf(search: string, today: string): MoneyQuery {
  const filter = oneOf(moneyFilters, new URLSearchParams(search).get("filtro")) ?? "tudo";
  return { ...periodQueryOf(search, today), filter };
}

/** The address of the money page on the period `choice`, keeping `filter`. */
export function periodAddress(choice: PeriodChoice, filter: MoneyFilter): string {
  return addressOf("/dinheiro", [["periodo", choice], ...filterPairs(filter)]);
}

/**
 * The address of the money page under `filter`, on the period of `period`: its choice, or the days asked as they were.
 * `period` may be the money page's own query or that of another page with a period.
 */
export function filterAddress(period: PeriodQuery, filter: MoneyFilter): string {
  return addressOf("/dinheiro", [...periodPairs(period), ...filterPairs(filter)]);
}

/** The pairs that write `filter` in an address: none for the filter that lists everything. */
export function filterPairs(filter: MoneyFilter): readonly Pair[] {
  return filter === "tudo" ? [] : [["filtro", filter]];
}
