import { readFileSync } from "node:fs";
import type { Appointment, Calendar } from "../core/calendar.ts";
import { dayIn, isDay, jobTimeZone, timeIn, timeOf } from "../core/days.ts";

/** Read only the export the operator selected. A missing or invalid file differs from an empty calendar. */
export function readCalendar(path: string): Calendar | undefined {
  try {
    return importedCalendar(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

/** Unfold content lines before reading any fields. Repeated UIDs are ambiguous, so omit every version. */
export function importedCalendar(source: string): Calendar | undefined {
  const lines = source.trim().replaceAll("\r\n", "\n").replaceAll("\n ", "").replaceAll("\n\t", "").split("\n");
  if (lines.shift() !== "BEGIN:VCALENDAR" || lines.pop() !== "END:VCALENDAR") return undefined;
  const blocks: string[][] = [];
  let current: string[] | undefined;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") current = [];
    else if (line === "END:VEVENT" && current !== undefined) {
      blocks.push(current);
      current = undefined;
    } else current?.push(line);
  }
  if (current !== undefined) return undefined;
  return calendarOf(blocks);
}

function calendarOf(blocks: string[][]): Calendar {
  const ids = new Set<string>();
  const repeated = new Set<string>();
  const data = blocks.map(fieldsOf);
  for (const fields of data) {
    const id = fields.get("UID");
    if (id) {
      if (ids.has(id)) repeated.add(id);
      ids.add(id);
    }
  }
  const events = data.flatMap((fields) => appointment(fields, repeated) ?? []);
  return { events, omitted: data.length - events.length };
}

function fieldsOf(lines: readonly string[]): ReadonlyMap<string, string> {
  const fields = new Map<string, string>();
  let alarm = false;
  for (const line of lines) {
    if (line === "BEGIN:VALARM") alarm = true;
    if (!alarm) {
      const colon = line.indexOf(":");
      if (colon <= 0) return new Map();
      const raw = line.slice(0, colon);
      const key = raw.startsWith("DTSTART;") ? raw : String(raw.split(";")[0]);
      fields.set(key, line.slice(colon + 1).trim());
    }
    if (line === "END:VALARM") alarm = false;
  }
  return fields;
}

function appointment(fields: ReadonlyMap<string, string>, repeated: ReadonlySet<string>): Appointment | undefined {
  const id = fields.get("UID");
  const title = fields.get("SUMMARY");
  const start = startOf(fields);
  if (!id || repeated.has(id) || !title || !start) return undefined;
  if (["RRULE", "RDATE", "RECURRENCE-ID"].some((key) => fields.has(key))) return undefined;
  return {
    ...start,
    title: unescapeText(title),
    job: unescapeText(fields.get("X-WORK-LEDGER-JOB") ?? title),
    state: stateOf(fields),
  };
}

function stateOf(fields: ReadonlyMap<string, string>): Appointment["state"] {
  if (fields.get("STATUS") === "CANCELLED") return "Cancelado";
  switch (fields.get("X-WORK-LEDGER-STATE")) {
    case "FALTOU":
      return "Faltou";
    case "REALIZADO":
      return "Realizado";
    default:
      return "Marcado";
  }
}

function unescapeText(value: string) {
  return value.replace(/\\([\\,;nN])/g, (_, char: string) => (char.toLowerCase() === "n" ? "\n" : char));
}

function dayOf(value: string) {
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
}

/** A floating time belongs to the business's zone. Convert UTC, leave other zones unsupported. */
function startOf(fields: ReadonlyMap<string, string>) {
  const date = fields.get("DTSTART;VALUE=DATE");
  if (date !== undefined) {
    const day = dayOf(date);
    return date.length === 8 && isDay(day) ? { day, time: undefined } : undefined;
  }
  const value = fields.get("DTSTART") ?? fields.get(`DTSTART;TZID=${jobTimeZone}`);
  if (value === undefined || value[8] !== "T") return undefined;
  const day = dayOf(value);
  const time = `${value.slice(9, 11)}:${value.slice(11, 13)}`;
  const utc = value.endsWith("Z");
  const seconds = value.slice(13, utc ? -1 : undefined);
  const instant = `${day}T${time}:${seconds}Z`;
  if (timeOf(instant) === undefined) return undefined;
  return utc ? { day: dayIn(instant, jobTimeZone), time: timeIn(instant, jobTimeZone) } : { day, time };
}
