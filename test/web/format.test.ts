import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { centavos } from "../../src/core/money.ts";
import {
  formatDay,
  formatDayInWords,
  formatInstant,
  formatPeriod,
  formatReais,
  formatTime,
} from "../../src/web/format.ts";

describe("writing an amount in reais", () => {
  it.each([
    [0, "R$ 0,00"],
    [5, "R$ 0,05"],
    [50, "R$ 0,50"],
    [100, "R$ 1,00"],
    [999_99, "R$ 999,99"],
    [1_000_00, "R$ 1.000,00"],
    [5_800_00, "R$ 5.800,00"],
    [12_345_67, "R$ 12.345,67"],
    [123_456_78, "R$ 123.456,78"],
    [1_234_567_89, "R$ 1.234.567,89"],
    [-50_00, "-R$ 50,00"],
    [-1_234_56, "-R$ 1.234,56"],
  ])("writes %i centavos as %s", (amount, written) => {
    expect(formatReais(centavos(amount))).toBe(written);
  });

  it("groups thousands with dots and keeps every digit of any amount", () => {
    fc.assert(
      fc.property(fc.integer({ min: -9_999_999_999_99, max: 9_999_999_999_99 }), (amount) => {
        const written = formatReais(centavos(amount));

        expect(written).toMatch(/^-?R\$ (0|[1-9]\d{0,2}(\.\d{3})*),\d{2}$/);
        expect(Number(written.replace(/[^\d]/g, ""))).toBe(Math.abs(amount));
        expect(written.startsWith("-")).toBe(amount < 0);
      }),
    );
  });
});

describe("writing a day and an instant", () => {
  it.each([
    ["2026-01-14", "14/01/2026"],
    ["0001-12-31", "31/12/0001"],
  ])("writes the day %s as %s", (day, written) => {
    expect(formatDay(day)).toBe(written);
  });

  it.each([
    ["2026-01-09T15:05:10Z", "09/01/2026 às 12:05"],
    ["2026-01-10T13:30:00.000Z", "10/01/2026 às 10:30"],
    ["2026-01-10T02:59:59Z", "09/01/2026 às 23:59"],
    ["2026-01-10T03:00:00Z", "10/01/2026 às 00:00"],
    ["2018-11-10T02:00:00Z", "10/11/2018 às 00:00"],
  ])("writes the instant %s as its day and time in São Paulo, %s", (instant, written) => {
    expect(formatInstant(instant)).toBe(written);
  });
});

describe("writing a time and a period", () => {
  it.each([
    ["2026-01-09T17:40:01.051Z", "14:40"],
    ["2026-01-10T02:59:59.999Z", "23:59"],
    ["2026-01-10T03:00:00.000Z", "00:00"],
    ["2026-01-10T15:05:00Z", "12:05"],
    ["2018-11-04T02:30:00.000Z", "23:30"],
    ["2018-11-04T03:30:00.000Z", "01:30"],
  ])("writes the time of the instant %s in São Paulo, %s", (instant, written) => {
    expect(formatTime(instant)).toBe(written);
  });

  it.each([
    [{ from: "2026-12-01", to: "2026-12-10" }, "01/12 a 10/12/2026"],
    [{ from: "2025-12-27", to: "2026-01-10" }, "27/12/2025 a 10/01/2026"],
    [{ from: "2026-12-10", to: "2026-12-10" }, "10/12/2026"],
    [{ from: "2026-01-05", to: "2026-01-11" }, "05/01 a 11/01/2026"],
  ])("writes the period %o as %s", (period, written) => {
    expect(formatPeriod(period)).toBe(written);
  });
});

describe("accept-home-is-today: writing a day in words, as Brazilians write it", () => {
  it.each([
    ["2026-12-07", "segunda-feira, 7 de dezembro de 2026"],
    ["2026-12-08", "terça-feira, 8 de dezembro de 2026"],
    ["2026-12-09", "quarta-feira, 9 de dezembro de 2026"],
    ["2026-12-10", "quinta-feira, 10 de dezembro de 2026"],
    ["2026-01-09", "sexta-feira, 9 de janeiro de 2026"],
    ["2026-01-10", "sábado, 10 de janeiro de 2026"],
    ["2026-01-11", "domingo, 11 de janeiro de 2026"],
  ])("writes %s with its weekday, %s", (day, written) => {
    expect(formatDayInWords(day)).toBe(written);
  });

  it.each([
    ["2026-01-01", "quinta-feira, 1º de janeiro de 2026"],
    ["2026-02-28", "sábado, 28 de fevereiro de 2026"],
    ["2026-03-31", "terça-feira, 31 de março de 2026"],
    ["2026-04-21", "terça-feira, 21 de abril de 2026"],
    ["2026-05-01", "sexta-feira, 1º de maio de 2026"],
    ["2026-06-12", "sexta-feira, 12 de junho de 2026"],
    ["2026-07-04", "sábado, 4 de julho de 2026"],
    ["2026-08-15", "sábado, 15 de agosto de 2026"],
    ["2026-09-07", "segunda-feira, 7 de setembro de 2026"],
    ["2026-10-12", "segunda-feira, 12 de outubro de 2026"],
    ["2026-11-02", "segunda-feira, 2 de novembro de 2026"],
    ["2024-02-29", "quinta-feira, 29 de fevereiro de 2024"],
    ["0001-01-01", "segunda-feira, 1º de janeiro de 1"],
  ])("writes %s with its month, the first of a month as 1º, %s", (day, written) => {
    expect(formatDayInWords(day)).toBe(written);
  });

  it("gives every day its weekday and its month as Date and Intl count them, whatever the machine's locale", () => {
    const weekdays = [
      "domingo",
      "segunda-feira",
      "terça-feira",
      "quarta-feira",
      "quinta-feira",
      "sexta-feira",
      "sábado",
    ];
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
    ];

    fc.assert(
      fc.property(
        fc.date({ min: new Date("1900-01-01T00:00:00Z"), max: new Date("2100-12-31T00:00:00Z"), noInvalidDate: true }),
        (date) => {
          const day = date.toISOString().slice(0, 10);
          const ordinal = date.getUTCDate() === 1 ? "1º" : String(date.getUTCDate());

          expect(formatDayInWords(day)).toBe(
            `${weekdays[date.getUTCDay()]}, ${ordinal} de ${months[date.getUTCMonth()]} de ${date.getUTCFullYear()}`,
          );
        },
      ),
    );
  });
});
