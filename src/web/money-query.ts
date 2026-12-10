import { isDay, type Period, type Preset, presetPeriod } from "../core/days.ts";

// The address of the money page, read and written: the period the owner picked and the movements they list. It reads
// `periodo`, `de`, `ate` and `filtro`, each by its first value, and nothing else; today is given, never read here.

/** The choices of the period control, as the address names them, in the order the control shows them. */
export const periodChoices = ["dia", "semana", "15dias", "mes", "total", "outro"] as const;
export type PeriodChoice = (typeof periodChoices)[number];

/** The filters of the movements, as the address names them, in the order the page shows them. */
export const moneyFilters = ["tudo", "entradas", "saidas", "suas-contas", "cartao"] as const;
export type MoneyFilter = (typeof moneyFilters)[number];

/** The days the page shows: a period, both days included; everything kept; or nothing until two days are chosen. */
export type Shown =
  | { readonly kind: "days"; readonly period: Period }
  | { readonly kind: "everything" }
  | { readonly kind: "nothing" };

/** What the address asks of the money page. */
export type MoneyQuery = {
  /** The choice the period control marks as current. */
  readonly choice: PeriodChoice;
  readonly shown: Shown;
  /** The days `de` and `ate` as the address gave them, each when it gave it; none when it gave neither. */
  readonly asked: { readonly from: string | undefined; readonly to: string | undefined } | undefined;
  /** Whether the days asked are not two real days in order, so that the month is shown in their place. */
  readonly invalid: boolean;
  readonly filter: MoneyFilter;
};

const presets: Readonly<Record<Exclude<PeriodChoice, "total" | "outro">, Preset>> = {
  dia: "day",
  semana: "week",
  "15dias": "fortnight",
  mes: "month",
};

/**
 * What `search`, the query of the page's address, asks for, `today` being the day the owner is in. `de` or `ate` make
 * the period Outro, which wins over `periodo`: two real days in order are the period, both included; anything else
 * shows the month, marked as not valid. Otherwise `periodo` names a preset of today, Total or Outro, by default and
 * when it is no choice the month. A `filtro` that is no filter lists everything.
 */
export function moneyQueryOf(search: string, today: string): MoneyQuery {
  const parameters = new URLSearchParams(search);
  const filter = oneOf(moneyFilters, parameters.get("filtro")) ?? "tudo";
  const from = parameters.get("de") ?? undefined;
  const to = parameters.get("ate") ?? undefined;
  if (from !== undefined || to !== undefined) {
    const period = from !== undefined && to !== undefined && isDay(from) && isDay(to) && from <= to;
    return {
      choice: "outro",
      shown: period ? { kind: "days", period: { from, to } } : presetShown("mes", today),
      asked: { from, to },
      invalid: !period,
      filter,
    };
  }
  const choice = oneOf(periodChoices, parameters.get("periodo")) ?? "mes";
  return { choice, shown: shownBy(choice, today), asked: undefined, invalid: false, filter };
}

/** The address of the period `choice`, keeping `filter`. */
export function periodAddress(choice: PeriodChoice, filter: MoneyFilter): string {
  return address([["periodo", choice]], filter);
}

/** The address of the filter `filter`, keeping the period of `query`: its choice, or the days asked as they were. */
export function filterAddress(query: MoneyQuery, filter: MoneyFilter): string {
  const { asked } = query;
  if (asked === undefined) {
    return address([["periodo", query.choice]], filter);
  }
  const days = [
    ["de", asked.from],
    ["ate", asked.to],
  ] as const;
  return address(
    days.flatMap(([name, day]) => (day === undefined ? [] : [[name, day] as const])),
    filter,
  );
}

/** The page's address with `pairs` and the filter, which is left out when it lists everything. */
function address(pairs: readonly (readonly [string, string])[], filter: MoneyFilter): string {
  const all = filter === "tudo" ? pairs : [...pairs, ["filtro", filter] as const];
  return `/dinheiro?${new URLSearchParams(all.map(([name, value]) => [name, value]))}`;
}

function shownBy(choice: PeriodChoice, today: string): Shown {
  switch (choice) {
    case "total":
      return { kind: "everything" };
    case "outro":
      return { kind: "nothing" };
    default:
      return presetShown(choice, today);
  }
}

function presetShown(choice: keyof typeof presets, today: string): Shown {
  return { kind: "days", period: presetPeriod(presets[choice], today) };
}

/** `value` when it is one of `known`. */
function oneOf<Known extends string>(known: readonly Known[], value: string | null): Known | undefined {
  return known.find((each) => each === value);
}
