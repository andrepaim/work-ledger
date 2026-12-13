import type { Appointment, Calendar } from "../core/calendar.ts";
import { dayAfter, dayOfWeek, isDay } from "../core/days.ts";
import { openBalance, ownSide } from "../core/ledger.ts";
import { sum } from "../core/money.ts";
import type { Profile } from "../core/profile.ts";
import { jobs } from "../core/totals.ts";
import type { Records } from "../store/rows.ts";
import { formatDayInWords, formatPeriod } from "./format.ts";
import { amount, escapeHtml } from "./markup.ts";
import { link } from "./money-period.ts";
import { jobPath } from "./pages.ts";
import { personPath } from "./people-query.ts";
import type { Page } from "./shell.ts";

export type AgendaReader = () => Calendar | undefined;

export function agendaEnabled(profile: Profile): boolean {
  return profile.settings?.agenda === true;
}

/** Read the operator's chosen export only on this screen. A failed import is never an empty week. */
export function agendaPage(records: Records, today: string, query: string, reader: AgendaReader | undefined): Page {
  const show = (body: string): Page => ({
    title: "Agenda",
    screen: "agenda",
    content: `<div class="agenda"><h1>Agenda</h1>${body}</div>`,
  });
  if (reader === undefined)
    return show(
      '<p class="sheet empty">Exporte a agenda em iCalendar e abra o aplicativo com <code>npm run serve -- --agenda arquivo.ics</code>.</p>',
    );
  const calendar = reader();
  if (calendar === undefined) return show('<p class="sheet empty">Não foi possível ler o arquivo da agenda.</p>');
  const asked = new URLSearchParams(query).get("dia") ?? today;
  const day = isDay(asked) ? asked : today;
  const from = dayAfter(day, -dayOfWeek(day));
  const to = dayAfter(from, 6);
  const days = Array.from({ length: 7 }, (_, i) => dayAfter(from, i));
  const warning =
    calendar.omitted === 0 ? "" : `<p class="line warn">Eventos omitidos do arquivo: ${calendar.omitted}.</p>`;
  const known = new Set(jobs(records.ledger));
  const week = days.map((day) => ({
    day,
    events: calendar.events
      .filter((event) => event.day === day)
      .map((event) => ({ event, work: known.has(event.job) ? workOf(records, event.job) : undefined }))
      .sort((a, b) => clock(a).localeCompare(clock(b))),
  }));
  const current = week.find((each) => each.day === today);
  const summary = current === undefined ? "" : todayOf(records, current.events);
  const list = week.map(({ day, events }) => {
    const rows = events.map(row);
    const title =
      day === today
        ? `<h2 aria-current="date">Hoje · ${formatDayInWords(day)}</h2>`
        : `<h2>${formatDayInWords(day)}</h2>`;
    const body = rows.length === 0 ? '<p class="note">Sem compromissos.</p>' : `<ul>${rows.join("")}</ul>`;
    return `<section class="sheet">${title}${body}</section>`;
  });
  const nav = `<nav class="chips" aria-label="Semanas">${link("/agenda?dia=" + dayAfter(from, -7), "Semana anterior")}${link("/agenda", "Hoje")}${link("/agenda?dia=" + dayAfter(from, 7), "Próxima semana")}</nav>`;
  return show(`<p>${formatPeriod({ from, to })} · Arquivo iCalendar</p>${nav}${summary}${warning}${list.join("")}`);
}

/** Only a named job in the books can have a balance here. Calendar text never supplies a price or a payment. */
function workOf(records: Records, job: string) {
  const obligations = records.ledger.obligations.filter((each) => each.job === job && each.creditor === ownSide);
  const people = records.people.filter((person) => obligations.some((each) => each.debtor === person.id));
  const links = people.map((person) => link(personPath(person), escapeHtml(person.name)));
  const total = sum(obligations.map((each) => each.amount));
  const open = sum(obligations.map((each) => openBalance(records.ledger, each)));
  const status = open === 0 ? "Pago" : open === total ? "Em aberto" : "Sinal pago";
  const paid = obligations.length === 0 ? undefined : `${amount(total)} · <span class="tag">${status}</span>`;
  return {
    open: paid === undefined ? undefined : open,
    paid,
    detail: [link(jobPath(job), escapeHtml(job)), ...links].join(" · "),
  };
}

type Listed = { readonly event: Appointment; readonly work: ReturnType<typeof workOf> | undefined };

function clock({ event }: Listed): string {
  return event.time ?? "";
}

function row({ event, work }: Listed): string {
  const about = work === undefined ? "" : `<p>${work.detail}</p>`;
  return `<li><div><strong>${event.time ?? "O dia todo"}</strong> · ${escapeHtml(event.title)}${about}</div><span class="tag">${event.state}</span><div>${work?.paid ?? "Sem valor registrado"}</div></li>`;
}

function todayOf(records: Records, events: readonly Listed[]) {
  const booked = events.filter(({ event }) => event.state !== "Cancelado" && event.state !== "Faltou");
  const open = new Map(
    booked.flatMap(({ event, work }) => (work?.open === undefined ? [] : [[event.job, work.open] as const])),
  );
  const count = booked.length === 1 ? "1 compromisso" : `${booked.length} compromissos`;
  const work = records.profile.work;
  const unpaid =
    open.size === 0
      ? ""
      : ` · ${amount(sum([...open.values()]))} em aberto ${work.gender === "f" ? "nas" : "nos"} ${escapeHtml(work.plural)} de hoje`;
  return `<p>${count} hoje${unpaid}</p>`;
}
