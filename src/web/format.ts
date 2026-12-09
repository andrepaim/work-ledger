import { dayIn, jobTimeZone } from "../core/days.ts";
import type { Centavos } from "../core/money.ts";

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

/**
 * An instant as a source or the clock writes it, `2026-01-09T15:05:10Z` or `2026-01-10T13:30:00.000Z`, as its day and
 * time in the job's time zone: `09/01/2026 às 12:05`.
 */
export function formatInstant(instant: string): string {
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: jobTimeZone, hour: "2-digit", minute: "2-digit" });
  return `${formatDay(dayIn(instant, jobTimeZone))} às ${time.format(new Date(instant))}`;
}
