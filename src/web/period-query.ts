import { isDay, type Period, type Preset, presetPeriod } from "../core/days.ts";

// The period of a page in its address, read and written the same way by every page that has one: Hoje and the money
// page. It reads `periodo`, `de` and `ate`, each by its first value, and nothing else; today is given, never read here.

/** The choices of the period control, as the address names them, in the order the control shows them. */
export const periodChoices = ["dia", "semana", "15dias", "mes", "total", "outro"] as const;
export type PeriodChoice = (typeof periodChoices)[number];

/** The days a page shows: a period, both days included; everything kept; or nothing until two days are chosen. */
export type Shown =
  | { readonly kind: "days"; readonly period: Period }
  | { readonly kind: "everything" }
  | { readonly kind: "nothing" };

/** What the address asks of the period. */
export type PeriodQuery = {
  /** The choice the period control marks as current. */
  readonly choice: PeriodChoice;
  readonly shown: Shown;
  /** The days `de` and `ate` as the address gave them, each when it gave it; none when it gave neither. */
  readonly asked: { readonly from: string | undefined; readonly to: string | undefined } | undefined;
  /** Whether the days asked are not two real days in order, so that the month is shown in their place. */
  readonly invalid: boolean;
};

/** A name and its value in the query of an address. */
export type Pair = readonly [name: string, value: string];

const presets: Readonly<Record<Exclude<PeriodChoice, "total" | "outro">, Preset>> = {
  dia: "day",
  semana: "week",
  "15dias": "fortnight",
  mes: "month",
};

/** What a page shows when its address names no period, or one that is not valid: the month, or everything kept. */
export type PeriodFallback = "mes" | "total";

/**
 * The period `search`, the query of a page's address, asks for, `today` being the day the owner is in. `de` or `ate`
 * make the period Outro, which wins over `periodo`: two real days in order are the period, both included; anything else
 * shows the page's `fallback`, by default the month, marked as not valid. Otherwise `periodo` names a preset of today,
 * Total or Outro, by default and when it is no choice the page's `fallback`.
 */
export function periodQueryOf(search: string, today: string, fallback: PeriodFallback = "mes"): PeriodQuery {
  const parameters = new URLSearchParams(search);
  const from = parameters.get("de") ?? undefined;
  const to = parameters.get("ate") ?? undefined;
  if (from !== undefined || to !== undefined) {
    const period = from !== undefined && to !== undefined && isDay(from) && isDay(to) && from <= to;
    return {
      choice: "outro",
      shown: period ? { kind: "days", period: { from, to } } : shownBy(fallback, today),
      asked: { from, to },
      invalid: !period,
    };
  }
  const choice = oneOf(periodChoices, parameters.get("periodo")) ?? fallback;
  return { choice, shown: shownBy(choice, today), asked: undefined, invalid: false };
}

/** The pairs that write the period of `query` in an address: its choice, or the days asked, as they were asked. */
export function periodPairs({ choice, asked }: PeriodQuery): readonly Pair[] {
  if (asked === undefined) {
    return [["periodo", choice]];
  }
  const days = [
    ["de", asked.from],
    ["ate", asked.to],
  ] as const;
  return days.flatMap(([name, day]) => (day === undefined ? [] : [[name, day] as const]));
}

/** The address of the page at `path` with `pairs` as its query. */
export function addressOf(path: string, pairs: readonly Pair[]): string {
  return `${path}?${new URLSearchParams(pairs.map(([name, value]) => [name, value]))}`;
}

/** `value` when it is one of `known`. */
export function oneOf<Known extends string>(known: readonly Known[], value: string | null): Known | undefined {
  return known.find((each) => each === value);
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
