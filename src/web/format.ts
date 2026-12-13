import { dayIn, dayOfWeek, isDay, jobTimeZone, type Period, timeOf } from "../core/days.ts";
import type { Centavos } from "../core/money.ts";
import type { Plan } from "../core/plan.ts";
import { shapes } from "../core/profile.ts";

/** A package is one charge for several units. Only a divided plan has an installment number. */
export function formatPlan(plan: Plan): string {
  const count =
    plan.shape === "pack" ? ` · ${plan.count} unidades` : plan.count === 1 ? "" : ` · ${plan.part}/${plan.count}`;
  return shapes[plan.shape] + count;
}

/** An amount as it is written in Brazil: `R$ 5.800,00`. */
export function formatReais(amount: Centavos): string {
  const digits = Math.abs(amount).toString().padStart(3, "0");
  const reais = digits.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ".");
  return `${amount < 0 ? "-" : ""}R$ ${reais},${digits.slice(-2)}`;
}

/** A day `YYYY-MM-DD` as it is written in Brazil: `14/01/2026`. */
export function formatDay(day: string): string {
  return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
}

/** The weekdays, from Monday, and the months, as Brazilians write them; the core counts which. */
const weekdays = [
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
  "domingo",
] as const;
const months = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

/**
 * A real day `YYYY-MM-DD` in words, as Brazilians write it: `quinta-feira, 10 de dezembro de 2026`, the first of a
 * month as `1º`. The words come from the tables above, never from the machine's locale data.
 */
export function formatDayInWords(day: string): string {
  const date = Number(day.slice(8, 10));
  const month = months[Number(day.slice(5, 7)) - 1];
  return `${weekdays[dayOfWeek(day)]}, ${date === 1 ? "1º" : date} de ${month} de ${Number(day.slice(0, 4))}`;
}

/**
 * An instant as a source or the clock writes it, `2026-01-09T15:05:10Z` or `2026-01-10T13:30:00.000Z`, as its day and
 * time in the job's time zone: `09/01/2026 às 12:05`.
 */
export function formatInstant(instant: string): string {
  return `${formatDay(dayIn(instant, jobTimeZone))} às ${formatTime(instant)}`;
}

/**
 * The instant `instant` names, written at UTC as `2026-01-10T11:58:41.000Z`, when `timeOf` reads it and both that form
 * and its day in São Paulo fall within the years 0000 to 9999; else `undefined`, since a page can write no other day.
 */
export function writtenAtUtc(instant: string): string | undefined {
  const time = timeOf(instant);
  if (time === undefined) {
    return undefined;
  }
  // Out of those years `toISOString` writes the year with a sign and six digits, and the form is no longer 24 long.
  const written = new Date(time.seconds * 1000).toISOString();
  return written.length === 24 && isDay(dayIn(written, jobTimeZone)) ? written : undefined;
}

// Building a format costs far more than using one, and a page writes many times: each zone's is built once.
const timeFormats = new Map<string, Intl.DateTimeFormat>();

/** The format that writes the time of day in `zone`, as `12:05`. */
function timeFormatOf(zone: string): Intl.DateTimeFormat {
  return (
    timeFormats.get(zone) ??
    (timeFormats
      .set(zone, new Intl.DateTimeFormat("pt-BR", { timeZone: zone, hour: "2-digit", minute: "2-digit" }))
      .get(zone) as Intl.DateTimeFormat)
  );
}

/** The time of an instant as a source or the clock writes it, in the job's time zone: `12:05`. */
export function formatTime(instant: string): string {
  return timeFormatOf(jobTimeZone).format(new Date(instant));
}

/**
 * A period of real days as it is written in Brazil: `01/12 a 10/12/2026`, with the first day's year too when the two
 * years differ, and a period of one day as that day alone.
 */
export function formatPeriod({ from, to }: Period): string {
  if (from === to) {
    return formatDay(to);
  }
  const first = from.slice(0, 4) === to.slice(0, 4) ? formatDay(from).slice(0, 5) : formatDay(from);
  return `${first} a ${formatDay(to)}`;
}
