import { type Profile, type Rhythm, rhythms } from "../core/profile.ts";
import { oneOf, type PeriodChoice, type PeriodQuery, periodChoices, periodQueryOf } from "./period-query.ts";

/** Each rhythm has a preset on the bank period control. A job can span the whole imported history. */
const byRhythm: Readonly<Record<Rhythm, PeriodChoice>> = {
  day: "dia",
  week: "semana",
  fortnight: "15dias",
  month: "mes",
  job: "total",
};

/** Manual dates and explicit presets win, including an explicit Total. Invalid dates retain the usual Total fallback. */
export function statementPeriod({ settings }: Profile, search: string, today: string): PeriodQuery {
  const parameters = new URLSearchParams(search);
  if (settings !== undefined && oneOf(periodChoices, parameters.get("periodo")) === undefined) {
    parameters.set("periodo", byRhythm[settings.rhythm]);
  }
  return periodQueryOf(parameters.toString(), today, "total");
}

/** The configured default, even when the owner chose a different period for this visit. */
export function rhythmLine({ settings }: Profile): string {
  if (!settings) return "";
  const { rhythm } = settings;
  const label = rhythms[rhythm] + (rhythm === "job" ? " (todo o período)" : "");
  return `<p class="muted">Ritmo de fechamento · ${label}</p>`;
}
