import { describe, expect, it, onTestFinished } from "vitest";
import { importedCalendar } from "../../src/connectors/calendar.ts";
import type { Appointment, Calendar } from "../../src/core/calendar.ts";
import { ownSide } from "../../src/core/ledger.ts";
import { defaults } from "../../src/core/profile.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { agendaPage } from "../../src/web/agenda.ts";
import { serve } from "../../src/web/server.ts";
import { allocation, ledgerOf, owed, paid } from "../core/support.ts";
import { amountOf, codeOf } from "./support.ts";

const today = "2026-01-10";
const records = (): Records => {
  const partial = owed("order", 150, { creditor: ownSide, job: "Bolo & doce" });
  const deposit = paid("deposit", 35, { receiver: ownSide, job: "Bolo & doce" });
  const settled = owed("other", 50, { creditor: ownSide, job: "Pago" });
  const full = paid("all", 50, { receiver: ownSide, job: "Pago" });
  const other = owed("unsettled", 99, { creditor: ownSide, job: "Aberto" });
  const payable = owed("supplier", 999, { debtor: ownSide, job: "Bolo & doce" });
  const profile = {
    ...emptyRecords.profile,
    settings: { ...defaults, agenda: true },
  };
  return {
    ...emptyRecords,
    profile,
    people: [
      { id: "client", name: "Vera <Lima>", identifiers: [] },
      { id: "supplier", name: "Unrelated", identifiers: [] },
    ],
    ledger: ledgerOf(
      [deposit, full],
      [partial, settled, other, payable],
      [allocation(deposit, partial, 35), allocation(full, settled, 50)],
    ),
  };
};
const appointment = (fields: Partial<Appointment>): Appointment => ({
  title: "Entrega",
  job: "Bolo & doce",
  state: "Marcado",
  day: today,
  time: "14:20",
  ...fields,
});
const sample: Calendar = {
  events: [
    appointment({ day: "2026-01-04", title: "Anterior" }),
    appointment({ day: "2026-01-05", title: "Segunda", state: "Realizado", job: "Pago" }),
    appointment({ day: "2026-01-11", title: "Domingo", job: "Aberto" }),
    appointment({ day: "2026-01-12", title: "Próxima" }),
    appointment({ title: "Tarde <&>" }),
    appointment({ time: "10:00", title: "Manhã" }),
    appointment({ time: undefined, title: "Dia todo", job: "Desconhecida" }),
    appointment({ state: "Cancelado", job: "Aberto", title: "Sem entrega" }),
    appointment({ state: "Faltou", job: "Aberto", title: "Falta" }),
  ],
  omitted: 2,
};

describe("accept-agenda-week: Agenda is a week of events with the payment state of known work", () => {
  it("lists a whole week in order, marks today, and keeps appointments separate from collection", () => {
    const page = agendaPage(records(), today, "", () => sample);
    expect([page.title, page.screen]).toEqual(["Agenda", "agenda"]);
    expect(page.content).toContain("<h1>Agenda</h1>");
    expect(page.content).toContain("05/01 a 11/01/2026");
    expect(page.content).toContain('href="/agenda?dia=2025-12-29">Semana anterior</a>');
    expect(page.content).toContain('href="/agenda?dia=2026-01-12">Próxima semana</a>');
    expect(page.content).toContain('href="/agenda">Hoje</a>');
    expect(page.content).toContain(`3 compromissos hoje · ${amountOf("R$ 115,00")} em aberto nas obras de hoje`);
    expect(page.content).toContain("Eventos omitidos do arquivo: 2.");
    expect(page.content).toMatch(
      /Segunda.*Realizado.*>Pago<.*aria-current="date".*Hoje.*O dia todo.*Dia todo.*10:00.*Manhã.*14:20.*Tarde &lt;&amp;&gt;.*Marcado.*Sinal pago.*Cancelado.*Faltou.*Domingo.*Em aberto/,
    );
    expect(page.content).toContain(`href="/obras/${codeOf("Bolo & doce")}">Bolo &amp; doce</a>`);
    expect(page.content).toContain(`href="/pessoas/${codeOf("p:client")}">Vera &lt;Lima&gt;</a>`);
    expect(page.content).toContain(amountOf("R$ 150,00"));
    expect(page.content).toContain("Sem valor registrado");
    expect(page.content).toContain(
      'O dia todo</strong> · Dia todo</div><span class="tag">Marcado</span><div>Sem valor registrado</div></li><li><div><strong>10:00',
    );
    expect(page.content).toContain('</section><section class="sheet"><h2>terça-feira, 6 de janeiro de 2026</h2>');
    expect(page.content).toContain("Arquivo iCalendar");
    expect(page.content).toContain("<h2>segunda-feira, 5 de janeiro de 2026</h2>");
    expect(page.content).toContain('<h2 aria-current="date">Hoje · sábado, 10 de janeiro de 2026</h2>');
    expect(page.content.match(/<h2/g)).toHaveLength(7);
    expect(page.content).not.toMatch(/Anterior|Próxima<|Unrelated|Desconhecida|999,00|undefined|<form/);
  });
  it("opens another week by any day in it, rejects invalid dates and handles empty days", () => {
    const page = agendaPage(records(), today, "?dia=2026-01-15", () => sample).content;
    expect(page).toContain("12/01 a 18/01/2026");
    expect(page).toContain('</nav><p class="line warn">Eventos omitidos do arquivo: 2.</p>');
    expect(page).toContain("Próxima");
    expect(page).toContain("Sem compromissos.");
    expect(page).not.toMatch(/aria-current="date"|Tarde|compromissos hoje/);
    expect(agendaPage(records(), today, "?dia=2026-02-30", () => sample).content).toContain("05/01 a 11/01/2026");
    const lone = { events: [appointment({})], omitted: 0 };
    const single = agendaPage(records(), today, "", () => lone).content;
    expect(single).toContain("1 compromisso hoje");
    expect(single).not.toContain("Eventos omitidos");
    const service = records();
    const profile = { ...service.profile, work: { singular: "serviço", plural: "serviços", gender: "m" as const } };
    const masculine = agendaPage({ ...service, profile }, today, "", () => lone).content;
    expect(masculine).toContain("em aberto nos serviços de hoje");
    const none = agendaPage(
      { ...service, ledger: ledgerOf([paid("p", 5, { job: "Bolo & doce" })], []) },
      today,
      "",
      () => lone,
    ).content;
    expect(none).toContain("Sem valor registrado");
    expect(none).not.toContain("em aberto nas");
    const unknown = agendaPage(records(), today, "", () => ({
      events: [appointment({ job: "Bolo" })],
      omitted: 0,
    })).content;
    expect(unknown).toContain('</nav><p>1 compromisso hoje</p><section class="sheet">');
    expect(unknown).not.toMatch(/href="\/obras|em aberto nas|R\$/);
  });
  it("links every customer on a shared job without repeating anyone or counting unrelated people", () => {
    const shared = {
      ...records(),
      ledger: ledgerOf(
        [],
        [
          owed("a", 10, { creditor: ownSide, job: "Bolo & doce" }),
          owed("b", 50, { creditor: ownSide, job: "Bolo & doce", debtor: "supplier" }),
          owed("c", 10, { creditor: ownSide, job: "Bolo & doce" }),
        ],
      ),
    };
    const page = agendaPage(shared, today, "", () => ({ events: [appointment({})], omitted: 0 })).content;
    expect(page).toContain(
      `Bolo &amp; doce</a> · <a href="/pessoas/${codeOf("p:client")}">Vera &lt;Lima&gt;</a> · <a href="/pessoas/${codeOf("p:supplier")}">Unrelated</a></p>`,
    );
    expect(page).toContain(amountOf("R$ 70,00"));
  });
  it("distinguishes unconfigured, unavailable and empty calendars", () => {
    expect(agendaPage(records(), today, "", undefined).content).toContain("npm run serve -- --agenda arquivo.ics");
    expect(agendaPage(records(), today, "", () => undefined).content).toContain(
      "Não foi possível ler o arquivo da agenda.",
    );
    expect(agendaPage(records(), today, "", () => ({ events: [], omitted: 0 })).content).toContain(
      "0 compromissos hoje",
    );
  });
});

describe("accept-agenda-on: only a business with Agenda enabled sees the calendar", () => {
  it("reads only the configured calendar, only when opening Agenda, with job links and no writes or private source identifiers", async () => {
    let enabled = false;
    let reads = 0;
    const running = await serve(
      {
        read: () => (enabled ? records() : emptyRecords),
        change: () => {
          throw new Error("write");
        },
        close: () => undefined,
      },
      {
        port: 0,
        now: () => new Date("2026-01-10T12:00:00.000Z"),
        agenda: () => {
          reads++;
          return importedCalendar(
            "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:private-id\nDTSTART:20260110T120000Z\nSUMMARY:Bolo & doce\nEND:VEVENT\nEND:VCALENDAR",
          );
        },
      },
    );
    onTestFinished(() => running.close());
    const url = new URL("agenda", running.url);
    expect((await fetch(url)).status).toBe(404);
    expect(await (await fetch(running.url)).text()).not.toContain('href="/agenda"');
    enabled = true;
    expect(await (await fetch(running.url)).text()).toContain('href="/agenda"');
    expect((await fetch(url, { method: "POST" })).status).toBe(405);
    expect(reads).toBe(0);
    const page = await (await fetch(url)).text();
    expect(page).toContain('href="/agenda" aria-current="page"');
    expect(page).toContain(
      '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4M8 14h2m3 0h3"/>',
    );
    expect(page).toContain("09:00");
    expect(page).toContain("Sinal pago");
    expect(page).not.toContain("private-id");
    expect(reads).toBe(1);
  });
});
