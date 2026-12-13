import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isDay, presetPeriod } from "../../src/core/days.ts";
import {
  filterAddress,
  type MoneyFilter,
  type MoneyQuery,
  moneyQueryOf,
  periodAddress,
} from "../../src/web/money-query.ts";
import type { PeriodChoice } from "../../src/web/period-query.ts";

// The address of the money page as the owner, a link of the page or its form writes it. The day given as today is an
// invented Saturday.

const today = "2026-01-10";
const month = { kind: "days", period: { from: "2026-01-01", to: today } } as const;

const read = (search: string) => moneyQueryOf(search, today);

const choices: readonly PeriodChoice[] = ["dia", "semana", "15dias", "mes", "total", "outro"];
const filters: readonly MoneyFilter[] = [
  "tudo",
  "sem-explicacao",
  "sugeridos",
  "entradas",
  "saidas",
  "suas-contas",
  "cartao",
];

/** The query the page reads from `address`, an address the page wrote. */
const readBack = (address: string) => {
  expect(address).toMatch(/^\/dinheiro\?/);
  return read(address.slice("/dinheiro".length));
};

describe("accept-money-period-in-address: the period and the filter are read from the address", () => {
  it("shows the month of today, everything listed, when the address asks for nothing", () => {
    for (const search of ["", "?"]) {
      expect(read(search)).toEqual({ choice: "mes", shown: month, asked: undefined, invalid: false, filter: "tudo" });
    }
  });

  it.each([
    ["dia", { from: today, to: today }],
    ["semana", { from: "2026-01-05", to: today }],
    ["15dias", { from: "2025-12-27", to: today }],
    ["mes", { from: "2026-01-01", to: today }],
  ] as const)("reads the period %s as that preset on today", (choice, period) => {
    expect(read(`?periodo=${choice}`)).toEqual({
      choice,
      shown: { kind: "days", period },
      asked: undefined,
      invalid: false,
      filter: "tudo",
    });
  });

  it("reads each preset as the core's preset on any day given as today", () => {
    const presets = { dia: "day", semana: "week", "15dias": "fortnight", mes: "month" } as const;

    fc.assert(
      fc.property(
        fc.date({ min: new Date("1900-01-01T00:00:00Z"), max: new Date("2100-12-31T00:00:00Z"), noInvalidDate: true }),
        fc.constantFrom("dia", "semana", "15dias", "mes" as const),
        (date, choice) => {
          const day = date.toISOString().slice(0, 10);

          expect(moneyQueryOf(`periodo=${choice}`, day).shown).toEqual({
            kind: "days",
            period: presetPeriod(presets[choice], day),
          });
        },
      ),
    );
  });

  it("reads Total as everything kept, and Outro without days as nothing shown until two are chosen", () => {
    expect(read("?periodo=total")).toEqual({
      choice: "total",
      shown: { kind: "everything" },
      asked: undefined,
      invalid: false,
      filter: "tudo",
    });
    expect(read("?periodo=outro")).toEqual({
      choice: "outro",
      shown: { kind: "nothing" },
      asked: undefined,
      invalid: false,
      filter: "tudo",
    });
  });

  it.each([
    ["two days in order", "?de=2026-01-05&ate=2026-01-11", { from: "2026-01-05", to: "2026-01-11" }],
    ["one day as both", "?de=2025-12-31&ate=2025-12-31", { from: "2025-12-31", to: "2025-12-31" }],
    ["a leap day", "?de=2024-02-29&ate=2024-03-01", { from: "2024-02-29", to: "2024-03-01" }],
    ["two days after today", "?de=2026-02-01&ate=2026-02-28", { from: "2026-02-01", to: "2026-02-28" }],
  ])("reads %s as the period Outro, both days included", (_what, search, period) => {
    expect(read(search)).toEqual({
      choice: "outro",
      shown: { kind: "days", period },
      asked: { from: period.from, to: period.to },
      invalid: false,
      filter: "tudo",
    });
  });

  it("lets two days win over the period named beside them", () => {
    expect(read("?periodo=total&de=2026-01-05&ate=2026-01-11&periodo=dia")).toMatchObject({
      choice: "outro",
      shown: { kind: "days", period: { from: "2026-01-05", to: "2026-01-11" } },
    });
  });

  it.each([
    ["two days out of order", "?de=2026-01-11&ate=2026-01-05", "2026-01-11", "2026-01-05"],
    ["only the first day", "?de=2026-01-05", "2026-01-05", undefined],
    ["only the last day", "?ate=2026-01-05", undefined, "2026-01-05"],
    ["two empty days, as an empty form sends them", "?de=&ate=", "", ""],
    ["a day that does not exist", "?de=2026-02-30&ate=2026-03-01", "2026-02-30", "2026-03-01"],
    ["a day written otherwise", "?de=05/01/2026&ate=2026-01-11", "05/01/2026", "2026-01-11"],
    ["a day with an instant", "?de=2026-01-05T00:00&ate=2026-01-11", "2026-01-05T00:00", "2026-01-11"],
    ["a day with a space around it", "?de=%202026-01-05&ate=2026-01-11", " 2026-01-05", "2026-01-11"],
    ["a month alone", "?de=2026-01&ate=2026-01-11", "2026-01", "2026-01-11"],
  ])("shows the month of today for %s, marked as not valid, keeping what was asked", (_what, search, from, to) => {
    expect(read(search)).toEqual({ choice: "outro", shown: month, asked: { from, to }, invalid: true, filter: "tudo" });
  });

  it.each([
    ["an unknown period", "?periodo=ano"],
    ["a period in capitals", "?periodo=MES"],
    ["a period with a space", "?periodo=dia%20"],
    ["an empty period", "?periodo="],
    ["a period written as its label", "?periodo=15%20dias"],
  ])("shows the month of today, silently, for %s", (_what, search) => {
    expect(read(search)).toEqual({ choice: "mes", shown: month, asked: undefined, invalid: false, filter: "tudo" });
  });

  it.each(filters)("reads the filter %s", (filter) => {
    expect(read(`?filtro=${filter}`)).toEqual({
      choice: "mes",
      shown: month,
      asked: undefined,
      invalid: false,
      filter,
    });
  });

  it.each([
    ["an unknown filter", "?filtro=inexistente"],
    ["a filter in capitals", "?filtro=TUDO"],
    ["an empty filter", "?filtro="],
    ["a filter written as its label", "?filtro=Sa%C3%ADdas"],
  ])("lists everything for %s", (_what, search) => {
    expect(read(`${search}&periodo=total`)).toMatchObject({ choice: "total", filter: "tudo" });
  });

  it("takes the first value of a parameter given twice", () => {
    expect(read("?periodo=semana&periodo=dia&filtro=saidas&filtro=entradas")).toMatchObject({
      choice: "semana",
      filter: "saidas",
    });
    expect(read("?de=2026-01-05&de=2026-01-08&ate=2026-01-06&ate=2026-01-04")).toMatchObject({
      shown: { kind: "days", period: { from: "2026-01-05", to: "2026-01-06" } },
      invalid: false,
    });
  });

  it("reads nothing else in the address", () => {
    expect(read("?periodo=dia&filtro=cartao&business=x&de%20=2026-01-05&Ate=2026-01-06&dia=1")).toEqual(
      read("?periodo=dia&filtro=cartao"),
    );
  });

  it("reads days and choices percent-encoded as a browser may send them", () => {
    expect(read("?de=2026%2D01%2D05&ate=2026-01-11&filtro=suas%2Dcontas")).toMatchObject({
      shown: { kind: "days", period: { from: "2026-01-05", to: "2026-01-11" } },
      filter: "suas-contas",
    });
  });
});

describe("accept-money-period-in-address: the addresses the page writes keep the other choice", () => {
  it("writes a period's address with the filter, leaving out the filter that lists everything", () => {
    expect(periodAddress("semana", "entradas")).toBe("/dinheiro?periodo=semana&filtro=entradas");
    expect(periodAddress("15dias", "suas-contas")).toBe("/dinheiro?periodo=15dias&filtro=suas-contas");
    expect(periodAddress("outro", "tudo")).toBe("/dinheiro?periodo=outro");
  });

  it("writes a filter's address with the period, or with the days asked as they were asked", () => {
    expect(filterAddress(read("?periodo=total"), "cartao")).toBe("/dinheiro?periodo=total&filtro=cartao");
    expect(filterAddress(read(""), "saidas")).toBe("/dinheiro?periodo=mes&filtro=saidas");
    expect(filterAddress(read("?periodo=dia&filtro=saidas"), "tudo")).toBe("/dinheiro?periodo=dia");
    expect(filterAddress(read("?de=2026-01-05&ate=2026-01-11"), "entradas")).toBe(
      "/dinheiro?de=2026-01-05&ate=2026-01-11&filtro=entradas",
    );
    expect(filterAddress(read("?ate=2026-01-11&filtro=saidas"), "tudo")).toBe("/dinheiro?ate=2026-01-11");
    expect(filterAddress(read("?de=x%26y%3Dz"), "tudo")).toBe("/dinheiro?de=x%26y%3Dz");
  });

  const someQuery: fc.Arbitrary<MoneyQuery> = fc
    .record({
      periodo: fc.option(fc.constantFrom(...choices, "ano"), { nil: undefined }),
      de: fc.option(fc.oneof(fc.constantFrom("2026-01-05", "2026-01-11", "2026-02-30", ""), fc.string()), {
        nil: undefined,
      }),
      ate: fc.option(fc.oneof(fc.constantFrom("2026-01-05", "2026-01-11", "2026-13-01"), fc.string()), {
        nil: undefined,
      }),
      filtro: fc.option(fc.constantFrom(...filters, "nada"), { nil: undefined }),
    })
    .map((fields) => {
      const given = Object.entries(fields).filter((entry): entry is [string, string] => entry[1] !== undefined);
      return read(`?${new URLSearchParams(given)}`);
    });

  it("reads back from a filter's address the same period, shown, asked and marked as before, and that filter", () => {
    fc.assert(
      fc.property(someQuery, fc.constantFrom(...filters), (query, filter) => {
        expect(readBack(filterAddress(query, filter))).toEqual({ ...query, filter });
      }),
    );
  });

  it("reads back from a period's address that period and the same filter", () => {
    fc.assert(
      fc.property(someQuery, fc.constantFrom(...choices), (query, choice) => {
        expect(readBack(periodAddress(choice, query.filter))).toEqual({
          ...read(`?periodo=${choice}`),
          filter: query.filter,
        });
      }),
    );
  });

  it("keeps in the query only real days in what it shows", () => {
    fc.assert(
      fc.property(someQuery, (query) => {
        if (query.shown.kind === "days") {
          expect([isDay(query.shown.period.from), isDay(query.shown.period.to)]).toEqual([true, true]);
          expect(query.shown.period.from <= query.shown.period.to).toBe(true);
        }
      }),
    );
  });
});
