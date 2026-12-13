import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { importedCalendar, readCalendar } from "../../src/connectors/calendar.ts";

const file = (...events: string[]) =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    ...events.flatMap((event) => ["BEGIN:VEVENT", event, "END:VEVENT"]),
    "END:VCALENDAR",
    "",
  ].join("\r\n");
const start = "DTSTART:20260110T025959Z";
const event = (fields: string) => "UID:private@local\r\nSUMMARY:Pedido\r\n" + fields;

describe("accept-calendar-import: the local calendar is a read-only snapshot of dated events", () => {
  it("reads an exported calendar as UTF-8, unfolding lines and unescaping titles, keeping only the public fields", () => {
    const path = mkdtempSync(join(tmpdir(), "calendar-test-"));
    onTestFinished(() => rmSync(path, { recursive: true, force: true }));
    const source = join(path, "agenda.ics");
    expect(readCalendar(source)).toBeUndefined();
    writeFileSync(
      source,
      file(
        "UID:a\r\nSUMMARY:Aniver\r\n sário\\, festa\\; três\\\\quatro\\nmais\\Nfim\r\nDTSTART;TZID=America/Sao_Paulo:20260110T091012\r\nX-WORK-LEDGER-JOB:Cozinha\\, Lia\r\nBEGIN:VALARM\r\nSUMMARY:alarme\r\nEND:VALARM\r\nX-WORK-LEDGER-STATE: REALIZADO ",
        event(start + "\r\nDESCRIPTION:private"),
        "UID:b\r\nSUMMARY:Dia\r\nDTSTART;VALUE=DATE:20260111\r\nSTATUS:CANCELLED\r\nX-WORK-LEDGER-STATE:REALIZADO",
        "UID:c\r\nSUMMARY:Fal\r\n\ttou\r\nDTSTART:20260111T181200\r\nX-WORK-LEDGER-STATE:FALTOU",
      ),
    );
    expect(readCalendar(source)).toEqual({
      omitted: 0,
      events: [
        {
          title: "Aniversário, festa; três\\quatro\nmais\nfim",
          job: "Cozinha, Lia",
          day: "2026-01-10",
          time: "09:10",
          state: "Realizado",
        },
        { title: "Pedido", job: "Pedido", day: "2026-01-09", time: "23:59", state: "Marcado" },
        { title: "Dia", job: "Dia", day: "2026-01-11", time: undefined, state: "Cancelado" },
        { title: "Faltou", job: "Faltou", day: "2026-01-11", time: "18:12", state: "Faltou" },
      ],
    });
  });
  it("drops unsupported zones, recurring series, invalid clocks and calendar days, missing and duplicate ids", () => {
    const normal = event(start);
    for (const bad of [
      "SUMMARY:Item\n" + start,
      "UID:1\n" + start,
      event(""),
      normal + "\ninvalid",
      normal + "\n:empty",
      normal + "\nRECURRENCE-ID;VALUE=DATE:20260110",
      normal + "\nRDATE;TZID=America/Sao_Paulo:20260110T090000",
      event("DTSTART:20260110X121212Z"),
      event("DTSTART;VALUE=DATE:2026011012"),
      event("DTSTART:20260229T011200Z"),
      event("DTSTART;VALUE=DATE:20260229"),
      event("DTSTART:20260110T240000Z"),
      event("DTSTART:20260110T111200+0100"),
      event("DTSTART;TZID=Europe/Paris:20260110T111200"),
      normal + "\nRRULE:FREQ=WEEKLY",
      normal + "\nRECURRENCE-ID:20260110T021212Z",
      normal + "\nRDATE:20260110T021212Z",
    ]) {
      expect(importedCalendar(file(bad)), bad).toEqual({ events: [], omitted: 1 });
    }
    expect(importedCalendar(file(normal, normal))).toEqual({ events: [], omitted: 2 });
  });
  it("distinguishes an empty export from an invalid file", () => {
    expect(importedCalendar(file())).toEqual({ events: [], omitted: 0 });
    for (const content of [
      "",
      "BEGIN:VCALENDAR",
      "END:VCALENDAR",
      "not a calendar",
      "BEGIN:VCALENDAR\nBEGIN:VEVENT\nEND:VCALENDAR",
    ])
      expect(importedCalendar(content)).toBeUndefined();
  });
});
